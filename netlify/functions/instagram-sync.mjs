// Every 20 minutes: each new post on BTGM's Instagram shows up in the member Feed, in Announcements, as BTGM.
// Mandi Jo's request in the Feed and Team Tools brief (Dec 7, 2026).
//
// OFF until the Meta connection is set up. It does nothing at all while IG_ACCESS_TOKEN is empty.
//   IG_ACCESS_TOKEN  long-lived token for the BTGM Instagram professional account (Instagram API with Instagram login),
//                    or a Page token when IG_USER_ID is set (Instagram API with Facebook login). Netlify env only, never in code.
//   IG_USER_ID       optional: the Instagram account id, for the Facebook-login route
//   IG_POST_AS       optional: the team account the posts come from (default admin@blacktheatregirlmagic.com)
// Needs supabase/team-tools.sql (source_ref stops duplicates, app_jobs keeps its status). Without it, it stays off.
//
// What it does:
//  - The first run after switching on only notes the time. It posts nothing older (no archive import).
//  - Photos: copies the picture (up to 6 for a carousel) into the Feed. Reels and videos: the cover picture,
//    plus a play button that opens the Reel. Every post links to the original on Instagram. Caption as written.
//  - Each Instagram post can only ever appear once (source_ref ig:<id>), so a retry never posts twice or alerts twice.
//  - Alerts follow each member's own Announcements setting, the same as any BTGM post there.
//  - Stories are not included (they use a separate API and expire after a day).
//  - When it fails (expired token, Meta down), the Team tab shows it, and the team gets one alert when it first breaks.
import { configured, listMembers } from "./_members.mjs";
import { q, insert, BUCKET, MAX_FILE, FILE_TYPES, newPath, videoOf, clean, teamAlert } from "./_community.mjs";
import { channelAlert } from "./community-feed.mjs";
import { jobReport, jobStatus, notSetUp } from "./_team.mjs";

export const JOB = "instagram";
const CHANNEL = "announcements";
const PER_RUN = 5;
const FIELDS = "id,caption,media_type,media_url,thumbnail_url,permalink,timestamp,children{media_type,media_url,thumbnail_url}";

export const syncOn = () => !!String(process.env.IG_ACCESS_TOKEN || "").trim();

async function recentMedia() {
  const token = String(process.env.IG_ACCESS_TOKEN || "").trim();
  const user = String(process.env.IG_USER_ID || "").trim();
  const base = user ? `https://graph.facebook.com/v21.0/${encodeURIComponent(user)}/media` : "https://graph.instagram.com/v21.0/me/media";
  const res = await fetch(`${base}?fields=${encodeURIComponent(FIELDS)}&limit=10&access_token=${encodeURIComponent(token)}`);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = data?.error || {};
    const expired = e.code === 190;
    throw new Error(expired ? "The Instagram connection has expired. It needs to be connected again." : `Instagram said: ${e.message || res.status}`);
  }
  return data.data || [];
}

// Copy one picture into the Feed's own storage, so it keeps showing after Instagram's link expires.
async function copyImage(url, memberId) {
  if (!/^https:\/\//.test(url || "")) return null;
  const r = await fetch(url);
  const type = (r.headers.get("content-type") || "").split(";")[0].trim();
  if (!r.ok || !FILE_TYPES[type] || type === "application/pdf") return null;
  const buf = Buffer.from(await r.arrayBuffer());
  if (!buf.length || buf.length > MAX_FILE) return null;
  const path = newPath(memberId, type);
  const key = process.env.SUPABASE_SECRET_KEY;
  const up = await fetch(`${process.env.SUPABASE_URL.replace(/\/+$/, "")}/storage/v1/object/${BUCKET}/${path}`, {
    method: "POST", body: buf, headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": type, "x-upsert": "false" },
  });
  return up.ok ? { path, type, name: "Instagram post", w: 0, h: 0 } : null;
}

export function picturesOf(m) {
  if (m.media_type === "CAROUSEL_ALBUM") {
    return (m.children?.data || []).map((c) => (c.media_type === "VIDEO" ? c.thumbnail_url : c.media_url)).filter(Boolean).slice(0, 6);
  }
  return [m.media_type === "VIDEO" ? m.thumbnail_url : m.media_url].filter(Boolean);
}

export function postFor(m) {
  const video = m.media_type === "VIDEO";
  return {
    body: clean(m.caption, 3000),
    link_url: m.permalink,
    link_preview: { url: m.permalink, site: "Instagram", title: video ? "Watch the Reel on Instagram" : "See it on Instagram", image: "", ...(video && videoOf(m.permalink) ? { video: videoOf(m.permalink) } : {}) },
    source_ref: `ig:${m.id}`,
  };
}

export async function runSync() {
  if (!configured() || !syncOn()) return { skipped: "off" };
  const before = await jobStatus(JOB);
  try {
    const asEmail = String(process.env.IG_POST_AS || "admin@blacktheatregirlmagic.com").trim().toLowerCase();
    const [team] = await listMembers(`email=eq.${encodeURIComponent(asEmail)}&is_team=eq.true&select=id,name,is_team`);
    if (!team) throw new Error(`No BTGM team account for ${asEmail} on the member list.`);
    const media = await recentMedia();

    // The first run only notes where to start: nothing already on Instagram is imported.
    const since = before?.detail?.since;
    if (!since) {
      await jobReport(JOB, { ok: true, detail: { since: new Date().toISOString(), posted: 0 } });
      return { started: true };
    }
    const fresh = media.filter((m) => m.timestamp && Date.parse(m.timestamp) > Date.parse(since) && m.permalink)
      .sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp)).slice(0, PER_RUN);
    let posted = 0;
    for (const m of fresh) {
      const ref = `ig:${m.id}`;
      const have = await q(`/rest/v1/community_posts?source_ref=eq.${encodeURIComponent(ref)}&select=id`);
      if (have.length) continue;
      const pics = [];
      for (const url of picturesOf(m)) {
        const got = await copyImage(url, team.id).catch((err) => { console.error("ig image", err.message); return null; });
        if (got) pics.push(got);
      }
      let row;
      try {
        row = await insert("community_posts", { channel_id: CHANNEL, member_id: team.id, media: pics, ...postFor(m) });
      } catch (err) {
        if (/23505|duplicate/i.test(err.message)) continue; // another run got there first
        throw err;
      }
      posted++;
      await channelAlert(row, team, false);
    }
    await jobReport(JOB, { ok: true, detail: { since, posted: (before?.detail?.posted || 0) + posted } });
    return { posted };
  } catch (err) {
    if (notSetUp(err)) return { skipped: "database update not run yet" };
    console.error("instagram sync", err);
    await jobReport(JOB, { ok: false, error: err.message, detail: before?.detail || {} });
    if (!before?.last_error) await teamAlert(`The Instagram sync to the Feed stopped working: ${String(err.message).slice(0, 120)}`, "/members/home#team").catch(() => {});
    return { error: err.message };
  }
}

export default async () => {
  await runSync();
};

export const config = { schedule: "*/20 * * * *" };
