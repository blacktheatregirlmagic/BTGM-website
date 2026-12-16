// Scheduled Feed posts (BTGM team only). Table: supabase/scheduled-posts.sql.
// The team writes a post ahead of time and picks a day and time (Eastern). community-scheduled-run checks
// every 5 minutes and puts each post that's due on the Feed, from the team account that wrote it, exactly as
// if it had been posted then: @mentions are checked again, the poll opens, and the usual channel alerts go out.
// A post that can't go up is marked "Didn't post" with the reason, and the team gets an alert.
import { listMembers } from "./_members.mjs";
import { q, insert, resolveMentions, plainMentions, firstUrl, linkPreview, BGS, deliver, teamAlert } from "./_community.mjs";
import { channelAlert, cleanPoll } from "./community-feed.mjs";

export const TABLE = "community_scheduled_posts";
export const TZ = "America/New_York";
export const MAX_QUEUED = 200;
export const MAX_DAYS_AHEAD = 180;
const REGIONAL_CHANNELS = ["come-see-me", "classes"]; // same list as community-feed.mjs
const STUCK_MINUTES = 15;

// How far Eastern time is behind UTC at a moment, in ms (4 or 5 hours).
function easternOffset(ms) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", {
    timeZone: TZ, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  return Math.round((ms - asUtc) / 60000) * 60000;
}

// "2026-12-18T10:00" read as Eastern time -> ISO string in UTC. "" if it isn't a real date and time.
export function easternToIso(local) {
  const m = String(local || "").match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  if (!m) return "";
  const wall = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  if (Number.isNaN(wall)) return "";
  let ms = wall + easternOffset(wall);
  ms = wall + easternOffset(ms); // settle on the right side of a clock change
  return new Date(ms).toISOString();
}

// ISO -> "2026-12-18T10:00" in Eastern time, for the form.
export function isoToEastern(iso) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", {
    timeZone: TZ, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
  }).formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

async function fail(row, message) {
  await q(`/rest/v1/${TABLE}?id=eq.${row.id}`, { method: "PATCH", body: { status: "failed", error: String(message).slice(0, 300), updated_at: new Date().toISOString() } })
    .catch((err) => console.error("scheduled fail mark", err));
  const words = plainMentions(row.body || "").slice(0, 60);
  await teamAlert(`A scheduled post didn't go up${words ? ` ("${words}${(row.body || "").length > 60 ? "..." : ""}")` : ""}: ${String(message).slice(0, 100)}`, "/members/home#feed").catch(() => {});
}

// Puts one scheduled post on the Feed. Claims the row first, so two runs (or a run and a "Post now" tap)
// can never post it twice. `from` lists the states it may be claimed from.
export async function publishOne(id, { from = ["scheduled"], dueOnly = true } = {}) {
  const now = new Date().toISOString();
  const due = dueOnly ? `&publish_at=lte.${now}` : "";
  const [row] = await q(`/rest/v1/${TABLE}?id=eq.${id}&status=in.(${from.join(",")})${due}`, {
    method: "PATCH", body: { status: "posting", error: null, updated_at: now }, headers: { Prefer: "return=representation" },
  });
  if (!row) return { skipped: true };
  try {
    const [author] = await listMembers(`id=eq.${row.member_id}&select=*`);
    if (!author || author.status !== "approved" || !author.is_team) {
      await fail(row, "The account it was scheduled from isn't on the BTGM team anymore.");
      return { error: "not team" };
    }
    const [ch] = await q(`/rest/v1/community_channels?id=eq.${encodeURIComponent(row.channel_id)}&select=*`);
    if (!ch) {
      await fail(row, "Its channel doesn't exist anymore. Pick another channel and schedule it again.");
      return { error: "no channel" };
    }
    const tagged = await resolveMentions(row.body, author);
    const body = tagged.body;
    const media = Array.isArray(row.media) ? row.media : [];
    const link = firstUrl(body);
    const preview = link ? await linkPreview(link) : null;
    const poll = row.poll ? cleanPoll(row.poll) : null;
    if (row.poll && !poll) {
      await fail(row, "Its poll needs 2 to 4 different answers.");
      return { error: "poll" };
    }
    const bg = !poll && BGS.includes(row.bg) && plainMentions(body).length <= 130 && !media.length && !link ? row.bg : null;
    let region = null;
    if (ch.kind === "city") region = ch.region;
    else if (REGIONAL_CHANNELS.includes(ch.id)) region = author.profile?.home_region?.v || null;
    const fields = { channel_id: ch.id, member_id: author.id, body, bg, media, region, link_url: preview ? preview.url : null, link_preview: preview };
    const post = await insert("community_posts", poll ? { ...fields, poll } : fields);
    await q(`/rest/v1/${TABLE}?id=eq.${row.id}`, { method: "PATCH", body: { status: "posted", post_id: post.id, posted_at: new Date().toISOString(), error: null, updated_at: new Date().toISOString() } });
    // Alerts, same as posting by hand. A failed alert never undoes the post.
    try {
      if (tagged.ids.length) {
        const plain = plainMentions(body);
        const said = plain.length > 70 ? `${plain.slice(0, 67)}...` : plain;
        const who1 = (author.name || "A member").split(" ")[0];
        await deliver(tagged.ids.map((t) => ({ memberId: t, category: "mention", text: `${who1} mentioned you in a post: "${said}"`, url: `/members/home#post-${post.id}`, key: `mention:post:${post.id}` })), author.id);
      }
      await channelAlert(post, author, false, tagged.ids);
    } catch (err) {
      console.error("scheduled post alerts", err);
    }
    return { posted: post.id };
  } catch (err) {
    console.error("scheduled post", row.id, err);
    await fail(row, "Something went wrong while posting. Check the Feed, then tap Post now to try again.");
    return { error: err.message };
  }
}

// Every post that's due. Also frees any post stuck "posting" (a run that died part way) by marking it failed,
// so the team checks the Feed before trying again rather than risking a double post.
export async function publishDue() {
  const stuckBefore = new Date(Date.now() - STUCK_MINUTES * 60000).toISOString();
  const stuck = await q(`/rest/v1/${TABLE}?status=eq.posting&updated_at=lt.${stuckBefore}&select=*`);
  for (const r of stuck) await fail(r, "It may not have finished posting. Check the Feed, then tap Post now if it isn't there.");
  const due = await q(`/rest/v1/${TABLE}?status=eq.scheduled&publish_at=lte.${new Date().toISOString()}&select=id&order=publish_at.asc&limit=20`);
  const out = { posted: 0, failed: 0 };
  for (const r of due) {
    const res = await publishOne(r.id);
    if (res.posted) out.posted++;
    else if (res.error) out.failed++;
  }
  return out;
}
