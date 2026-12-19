// Scheduled Feed posts: BTGM team only. Members can't see, make or use them.
// GET  /api/community/scheduled                       the queue: waiting, didn't post, and posted in the last 14 days
// POST /api/community/scheduled { id?, channel, body, bg, media, poll, when, draft? }   schedule (new or change)
//        when = "YYYY-MM-DDTHH:MM" in Eastern time. A changed post that hadn't gone up is scheduled again.
// POST /api/community/scheduled { delete: id }        take a waiting post off the schedule
// POST /api/community/scheduled { post_now: id }      put a waiting (or didn't-post) post on the Feed now
// The post goes up from the team account that scheduled it. See _scheduled.mjs for how it's published.
import { json, sameSite, readBody, listMembers } from "./_members.mjs";
import { q, who, clean, isUuid, cleanMedia, signedUrls, mediaPaths, removeFiles, resolveMentions, BGS, MAX_MEDIA } from "./_community.mjs";
import { notSetUp } from "./_team.mjs";
import { SETUP_NOTE } from "./_extras.mjs";
import { TABLE, MAX_QUEUED, MAX_DAYS_AHEAD, easternToIso, isoToEastern, publishOne } from "./_scheduled.mjs";

const POSTED_DAYS = 14;
const OPEN = ["scheduled", "failed"];

function cleanSchedPoll(p) {
  if (!p || !Array.isArray(p.options)) return null;
  const seen = new Set();
  const options = p.options.map((o) => clean(o, 80).replace(/\n/g, " ")).filter((x) => x && !seen.has(x.toLowerCase()) && seen.add(x.toLowerCase())).slice(0, 4);
  return { options, days: [1, 3, 7].includes(+p.days) ? +p.days : 3 };
}

// Files only this scheduled post used go with it.
async function dropFiles(row) {
  const paths = mediaPaths([row]);
  if (!paths.length) return;
  const owners = [...new Set(paths.map((p) => p.split("/")[1]).filter(isUuid))];
  const keep = new Set();
  for (const id of owners) {
    const [posts, drafts] = await Promise.all([
      q(`/rest/v1/community_posts?member_id=eq.${id}&select=media&order=created_at.desc&limit=500`).catch(() => []),
      q(`/rest/v1/community_drafts?member_id=eq.${id}&select=media`).catch(() => []),
    ]);
    mediaPaths([...posts, ...drafts]).forEach((p) => keep.add(p));
  }
  const others = await q(`/rest/v1/${TABLE}?id=neq.${row.id}&select=media`).catch(() => []);
  mediaPaths(others).forEach((p) => keep.add(p));
  await removeFiles(paths.filter((p) => !keep.has(p))).catch((err) => console.error(err));
}

async function list() {
  const since = new Date(Date.now() - POSTED_DAYS * 86400000).toISOString();
  const rows = await q(`/rest/v1/${TABLE}?or=(status.in.(scheduled,posting,failed),posted_at.gte.${since})&select=*&order=publish_at.asc&limit=300`);
  const ids = [...new Set(rows.flatMap((r) => [r.member_id, r.updated_by]).filter(isUuid))];
  const people = ids.length ? await listMembers(`id=in.(${ids.join(",")})&select=id,name,email`) : [];
  const name = (id) => { const m = people.find((p) => p.id === id); return m ? m.name || m.email : ""; };
  const urls = await signedUrls(mediaPaths(rows));
  return rows.map((r) => ({
    id: r.id, channel_id: r.channel_id, body: r.body, bg: r.bg, poll: r.poll, status: r.status, error: r.error || "",
    publish_at: r.publish_at, when: isoToEastern(r.publish_at), post_id: r.post_id, posted_at: r.posted_at,
    author: name(r.member_id), changed_by: r.updated_by && r.updated_by !== r.member_id ? name(r.updated_by) : "",
    media: (r.media || []).map((m) => ({ ...m, url: urls[m.path] || "" })),
  }));
}

export default async (req) => {
  if (req.method !== "GET" && !sameSite(req)) return json({ error: "Bad request" }, 400);
  let cookies = [];
  try {
    const s = await who(req);
    if (!s) return json({ error: "Please sign in again." }, 401);
    const { me } = s;
    cookies = s.cookies;
    if (!me.is_team) return json({ error: "Only the BTGM team can schedule posts." }, 403, cookies);

    try {
      if (req.method === "GET") return json({ items: await list() }, 200, cookies);
      if (req.method !== "POST") return json({ error: "Use GET or POST" }, 405, cookies);
      const f = await readBody(req);

      if (f.delete) {
        if (!isUuid(f.delete)) return json({ error: "Bad request" }, 400, cookies);
        const [row] = await q(`/rest/v1/${TABLE}?id=eq.${f.delete}&select=*`);
        if (!row) return json({ ok: true }, 200, cookies);
        if (!OPEN.includes(row.status)) return json({ error: row.status === "posted" ? "That one is already on the Feed. Remove it from the Feed instead." : "That one is going up right now." }, 409, cookies);
        await q(`/rest/v1/${TABLE}?id=eq.${row.id}&status=in.(${OPEN.join(",")})`, { method: "DELETE" });
        await dropFiles(row);
        return json({ ok: true }, 200, cookies);
      }

      if (f.post_now) {
        if (!isUuid(f.post_now)) return json({ error: "Bad request" }, 400, cookies);
        const res = await publishOne(f.post_now, { from: OPEN, dueOnly: false });
        if (res.skipped) return json({ error: "That one has already gone up or is going up now." }, 409, cookies);
        if (res.error) {
          const [row] = await q(`/rest/v1/${TABLE}?id=eq.${f.post_now}&select=error`);
          return json({ error: row?.error || "That didn't post." }, 400, cookies);
        }
        return json({ ok: true, post_id: res.posted }, 200, cookies);
      }

      // Schedule a new post, or change one that hasn't gone up
      const [ch] = await q(`/rest/v1/community_channels?id=eq.${encodeURIComponent(String(f.channel || ""))}&select=id`);
      if (!ch) return json({ error: "Pick a channel for the post." }, 400, cookies);
      const at = easternToIso(f.when);
      if (!at) return json({ error: "Pick the day and time it should go up." }, 400, cookies);
      if (Date.parse(at) < Date.now() + 60000) return json({ error: "Pick a time at least a minute from now, or use Post." }, 400, cookies);
      if (Date.parse(at) > Date.now() + MAX_DAYS_AHEAD * 86400000) return json({ error: `Posts can be scheduled up to ${MAX_DAYS_AHEAD} days ahead.` }, 400, cookies);
      const body = (await resolveMentions(clean(f.body, 3000), me)).body;
      const poll = f.poll ? cleanSchedPoll(f.poll) : null;
      if (poll && poll.options.length < 2) return json({ error: "A poll needs 2 to 4 different answers." }, 400, cookies);
      if (poll && !body) return json({ error: "Write the question for your poll." }, 400, cookies);

      let row = null;
      if (f.id) {
        if (!isUuid(f.id)) return json({ error: "Bad request" }, 400, cookies);
        [row] = await q(`/rest/v1/${TABLE}?id=eq.${f.id}&select=*`);
        if (!row) return json({ error: "That scheduled post isn't here anymore." }, 404, cookies);
        if (!OPEN.includes(row.status)) return json({ error: "That one has already gone up, so it can't be changed here. Edit it on the Feed." }, 409, cookies);
      }
      // Photos: the ones already on it, plus any she just uploaded herself
      const author = row ? row.member_id : me.id;
      const seen = new Set();
      const media = [...cleanMedia(f.media, author), ...(author === me.id ? [] : cleanMedia(f.media, me.id))]
        .filter((m) => !seen.has(m.path) && seen.add(m.path)).slice(0, MAX_MEDIA);
      if (!body && !media.length) return json({ error: "Write something, or add a photo or link." }, 400, cookies);
      const now = new Date().toISOString();
      const fields = { channel_id: ch.id, body, bg: BGS.includes(f.bg) ? f.bg : null, media, poll, publish_at: at, status: "scheduled", error: null, updated_by: me.id, updated_at: now };

      let saved;
      if (row) {
        [saved] = await q(`/rest/v1/${TABLE}?id=eq.${row.id}&status=in.(${OPEN.join(",")})`, { method: "PATCH", body: fields, headers: { Prefer: "return=representation" } });
        if (!saved) return json({ error: "That one has already gone up, so it can't be changed here." }, 409, cookies);
        const keep = new Set(media.map((m) => m.path));
        const gone = (row.media || []).filter((m) => !keep.has(m.path));
        if (gone.length) await dropFiles({ id: row.id, media: gone });
      } else {
        const queued = await q(`/rest/v1/${TABLE}?status=in.(${OPEN.join(",")})&select=id`);
        if (queued.length >= MAX_QUEUED) return json({ error: `Up to ${MAX_QUEUED} posts can wait on the schedule. Delete some first.` }, 400, cookies);
        [saved] = await q(`/rest/v1/${TABLE}`, { method: "POST", body: { ...fields, member_id: me.id, created_by: me.id, created_at: now }, headers: { Prefer: "return=representation" } });
      }
      // Scheduled from a draft: the draft goes (its photos now belong to the scheduled post)
      if (isUuid(f.draft)) await q(`/rest/v1/community_drafts?id=eq.${f.draft}&member_id=eq.${me.id}`, { method: "DELETE" }).catch((err) => { if (!notSetUp(err)) console.error(err); });
      return json({ ok: true, item: { id: saved.id, publish_at: saved.publish_at, when: isoToEastern(saved.publish_at) } }, 200, cookies);
    } catch (err) {
      if (notSetUp(err)) return json({ error: SETUP_NOTE }, 503, cookies);
      throw err;
    }
  } catch (err) {
    console.error(err);
    return json({ error: "Scheduling isn't available right now. Please try again in a minute." }, 503, cookies);
  }
};

export const config = { path: "/api/community/scheduled" };
