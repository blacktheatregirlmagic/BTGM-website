// Every 20 minutes: each new post on BTGM's Instagram shows up in the member Feed, in Announcements, as BTGM.
// Mandi Jo's request in the Feed and Team Tools brief (Dec 7, 2026).
//
// OFF until the Meta connection is set up. It does nothing at all while IG_ACCESS_TOKEN is empty.
//   IG_ACCESS_TOKEN  token from the Meta app dashboard. Netlify env only, never in code. Works with any of Meta's three setups:
//                    Unified login (what Meta gives new apps, Dec 2026), Instagram login (token starts with "IG"), or Facebook login.
//   IG_USER_ID       optional: the Instagram account id. Left out, a Unified login token is asked which accounts it can see,
//                    and the one named IG_USERNAME is used.
//   IG_USERNAME      optional (default blacktheatregirlmagic)
//   IG_POST_AS       optional: the team account the posts come from (default admin@blacktheatregirlmagic.com)
// Needs supabase/team-tools.sql (source_ref stops duplicates, app_jobs keeps its status). Without it, it stays off.
//
// What it does:
//  - The first run after switching on also brings in what went up since FIRST_DAY, the day this shipped. Those catch-up
//    posts keep their Instagram date in the Feed and send no alerts. Nothing older than FIRST_DAY is ever imported.
//  - Photos: copies the picture (up to 6 for a carousel) into the Feed. Reels and videos: the cover picture,
//    plus a play button that opens the Reel. Every post links to the original on Instagram. Caption as written.
//  - Each Instagram post can only ever appear once (source_ref ig:<id>), so a retry never posts twice or alerts twice.
//  - A post whose caption has the member sign-in link (blacktheatregirlmagic.com/members) is left out: it invites people
//    into the app, and Feed readers are already here.
//  - Collab posts: when an artist posts on their own Instagram, invites BTGM as a collaborator and BTGM accepts, their post
//    comes in too, with their @handle on it. Accepting the invite is what puts it in the Feed, so accept only from artists
//    who agreed to that. Collabs accepted before this was switched on are never brought in. If Meta won't give the list,
//    BTGM's own posts carry on and the Team tab says why.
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
const FIRST_DAY = "2026-12-08T15:04:00.000Z"; // when the Feed part of this went live
const GRAPH = "v26.0";
const FIELDS = "id,caption,media_type,media_url,thumbnail_url,permalink,timestamp,children{media_type,media_url,thumbnail_url}";

// Meta doesn't give the pictures inside a collab carousel, only the post itself.
const COLLAB_FIELDS = "id,caption,media_type,media_url,thumbnail_url,permalink,timestamp,username";

export const syncOn = () => !!String(process.env.IG_ACCESS_TOKEN || "").trim();

async function graph(url, token) {
  const res = await fetch(`${url}${url.includes("?") ? "&" : "?"}access_token=${encodeURIComponent(token)}`);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = data?.error || {};
    throw new Error(e.code === 190 ? "The Instagram connection has expired. It needs to be connected again." : `Instagram said: ${e.message || res.status}`);
  }
  return data.data || [];
}

// Where this token reads BTGM's Instagram account.
async function accountUrl() {
  const token = String(process.env.IG_ACCESS_TOKEN || "").trim();
  let user = String(process.env.IG_USER_ID || "").trim();
  if (!user && /^IG/.test(token)) return `https://graph.instagram.com/${GRAPH}/me`;
  if (!user) {
    const name = String(process.env.IG_USERNAME || "blacktheatregirlmagic").trim().replace(/^@/, "").toLowerCase();
    const accounts = await graph(`https://graph.facebook.com/${GRAPH}/me/assigned_instagram_accounts?fields=id,username`, token);
    user = accounts.find((x) => String(x.username || "").toLowerCase() === name)?.id;
    if (!user) throw new Error(`The connection works, but @${name} isn't shared with it.`);
  }
  return `https://graph.facebook.com/${GRAPH}/${encodeURIComponent(user)}`;
}

const mediaList = (account, edge, fields, limit) =>
  graph(`${account}/${edge}?fields=${encodeURIComponent(fields)}&limit=${limit}`, String(process.env.IG_ACCESS_TOKEN || "").trim());

// Posts other people own, where BTGM accepted the invite to be a collaborator. Each must say whose it is.
async function acceptedCollabs(account) {
  const items = await mediaList(account, "collaborative_media", COLLAB_FIELDS, 50);
  const named = items.filter((m) => /^[\w.]{1,30}$/.test(m.username || ""));
  return { all: items, items: named.map((m) => ({ ...m, by: m.username })), error: named.length < items.length ? "Instagram didn't say whose post a collab is, so it was left out." : "" };
}

// Copy one picture into the Feed's own storage, so it keeps showing after Instagram's link expires.
async function copyImage(url, memberId) {
  if (!/^https:\/\//.test(url || "")) return null;
  const r = await fetch(url);
  const type = (r.headers.get("content-type") || "").split(";")[0].trim();
  if (!r.ok || !FILE_TYPES[type] || !/^image\//.test(type)) return null;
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
    if (!m.children) return [m.media_url || m.thumbnail_url].filter(Boolean); // a collab: the cover, when Meta gives it
    return (m.children?.data || []).map((c) => (c.media_type === "VIDEO" ? c.thumbnail_url : c.media_url)).filter(Boolean).slice(0, 6);
  }
  return [m.media_type === "VIDEO" ? m.thumbnail_url : m.media_url].filter(Boolean);
}

// "Come to the app" posts carry the sign-in link. /membership, the page for joining, doesn't count.
export const invitesToApp = (m) => /blacktheatregirlmagic\.com\/members(?![\w-])/i.test(m.caption || "");

export function postFor(m) {
  const video = m.media_type === "VIDEO";
  return {
    body: clean(m.caption, 3000),
    link_url: m.permalink,
    link_preview: { url: m.permalink, site: "Instagram", title: m.by ? `${video ? "Watch" : "See"} @${m.by}'s ${video ? "Reel" : "post"} on Instagram` : video ? "Watch the Reel on Instagram" : "See it on Instagram", image: "", ...(m.by ? { by: m.by } : {}), ...(video && videoOf(m.permalink) ? { video: videoOf(m.permalink) } : {}) },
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
    const account = await accountUrl();
    const own = await mediaList(account, "media", FIELDS, 25);
    const collabs = await acceptedCollabs(account).catch((err) => { console.error("ig collabs", err.message); return { all: null, items: [], error: err.message }; });
    // The first time the list loads, everything on it is only noted, not posted: those artists never agreed to the app.
    const oldCollabs = before?.detail?.oldCollabs || collabs.all?.map((m) => m.id) || null;
    const theirs = collabs.items.filter((m) => !oldCollabs.includes(m.id));
    const media = [...own.filter((m) => !(collabs.all || []).some((c) => c.id === m.id || c.permalink === m.permalink)), ...theirs];

    // Kept from the first run: where to start, and when the connection was made. Anything older than that is catch-up.
    const since = before?.detail?.since || FIRST_DAY;
    const connected = before?.detail?.connected || before?.detail?.since || new Date().toISOString();
    const recent = media.filter((m) => m.timestamp && Date.parse(m.timestamp) > Date.parse(since) && m.permalink && !invitesToApp(m))
      .sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));
    // Leave out what's already in the Feed before taking PER_RUN, or the older posts would crowd out the new ones.
    // "seen" also remembers posts brought in earlier, so one the team deletes from the Feed doesn't come back.
    const have = recent.length
      ? new Set((await q(`/rest/v1/community_posts?source_ref=in.(${recent.map((m) => encodeURIComponent(`"ig:${m.id}"`)).join(",")})&select=source_ref`)).map((r) => r.source_ref))
      : new Set();
    const seen = new Set([...(before?.detail?.seen || []), ...have]);
    const fresh = recent.filter((m) => !seen.has(`ig:${m.id}`)).slice(0, PER_RUN);
    let posted = 0;
    for (const m of fresh) {
      const catchUp = !m.by && Date.parse(m.timestamp) < Date.parse(connected);
      const pics = [];
      for (const url of picturesOf(m)) {
        const got = await copyImage(url, team.id).catch((err) => { console.error("ig image", err.message); return null; });
        if (got) pics.push(got);
      }
      let row;
      try {
        row = await insert("community_posts", { channel_id: CHANNEL, member_id: team.id, media: pics, ...postFor(m), ...(catchUp ? { created_at: new Date(m.timestamp).toISOString() } : {}) });
      } catch (err) {
        if (/23505|duplicate/i.test(err.message)) continue; // another run got there first
        throw err;
      }
      posted++;
      seen.add(`ig:${m.id}`);
      if (!catchUp) await channelAlert(row, team, false);
    }
    await jobReport(JOB, { ok: true, detail: { since, connected, posted: (before?.detail?.posted || 0) + posted, seen: [...seen].slice(-100), collabError: collabs.error, ...(oldCollabs ? { oldCollabs } : {}) } });
    return { posted };
  } catch (err) {
    if (notSetUp(err)) return { skipped: "database update not run yet" };
    console.error("instagram sync", err);
    await jobReport(JOB, { ok: false, error: err.message, detail: before?.detail || {} }); // keeps its place
    if (!before?.last_error) await teamAlert(`The Instagram sync to the Feed stopped working: ${String(err.message).slice(0, 120)}`, "/members/home#team").catch(() => {});
    return { error: err.message };
  }
}

export default async () => {
  await runSync();
};

export const config = { schedule: "*/20 * * * *" };
