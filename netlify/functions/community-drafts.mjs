// Post drafts: private to the member who wrote them. Kept 90 days after she last touched one.
// GET  /api/community/drafts                                 her drafts, newest first
// POST /api/community/drafts { id?, channel, body, bg, media, poll }   save (new or update)
// POST /api/community/drafts { delete: id }
// Posting from a draft goes through /api/community/feed with { draft: id }, which removes the draft.
import { json, sameSite, readBody } from "./_members.mjs";
import { q, who, clean, isUuid, cleanMedia, signedUrls, mediaPaths, removeFiles, BGS } from "./_community.mjs";
import { notSetUp } from "./_team.mjs";
import { rowsOrNone, SETUP_NOTE } from "./_extras.mjs";

export const MAX_DRAFTS = 20;
export const DRAFT_DAYS = 90;

function cleanDraftPoll(p) {
  if (!p || !Array.isArray(p.options)) return null;
  const options = p.options.map((o) => clean(o, 80)).slice(0, 4);
  const days = [1, 3, 7].includes(+p.days) ? +p.days : 3;
  return { options, days };
}

export default async (req) => {
  if (req.method !== "GET" && !sameSite(req)) return json({ error: "Bad request" }, 400);
  let cookies = [];
  try {
    const s = await who(req);
    if (!s) return json({ error: "Please sign in again." }, 401);
    const { me } = s;
    cookies = s.cookies;

    if (req.method === "GET") {
      const rows = await rowsOrNone(`/rest/v1/community_drafts?member_id=eq.${me.id}&select=*&order=updated_at.desc&limit=${MAX_DRAFTS}`);
      const urls = await signedUrls(mediaPaths(rows));
      const items = rows.map((r) => ({ ...r, media: (r.media || []).map((m) => ({ ...m, url: urls[m.path] || "" })) }));
      return json({ items, keepDays: DRAFT_DAYS }, 200, cookies);
    }

    if (req.method !== "POST") return json({ error: "Use GET or POST" }, 405, cookies);
    const f = await readBody(req);
    try {
      if (f.delete) {
        if (!isUuid(f.delete)) return json({ error: "Bad request" }, 400, cookies);
        const [row] = await q(`/rest/v1/community_drafts?id=eq.${f.delete}&member_id=eq.${me.id}&select=*`);
        if (row) {
          // Files only this draft used go with it
          const paths = mediaPaths([row]);
          if (paths.length) {
            const used = await q(`/rest/v1/community_posts?member_id=eq.${me.id}&select=media&order=created_at.desc&limit=500`).catch(() => []);
            const keep = new Set(mediaPaths(used));
            await removeFiles(paths.filter((p) => !keep.has(p))).catch((err) => console.error(err));
          }
          await q(`/rest/v1/community_drafts?id=eq.${row.id}`, { method: "DELETE" });
        }
        return json({ ok: true }, 200, cookies);
      }

      const body = clean(f.body, 3000);
      const media = cleanMedia(f.media, me.id);
      const poll = cleanDraftPoll(f.poll);
      if (!body && !media.length && !(poll && poll.options.some(Boolean))) return json({ error: "There's nothing to save yet." }, 400, cookies);
      const row = {
        member_id: me.id,
        channel_id: f.channel ? String(f.channel).slice(0, 60) : null,
        body,
        bg: BGS.includes(f.bg) ? f.bg : null,
        media,
        poll,
        updated_at: new Date().toISOString(),
      };
      if (isUuid(f.id)) {
        const out = await q(`/rest/v1/community_drafts?id=eq.${f.id}&member_id=eq.${me.id}`, { method: "PATCH", body: row, headers: { Prefer: "return=representation" } });
        if (out?.[0]) return json({ ok: true, item: out[0] }, 200, cookies);
      }
      const have = await q(`/rest/v1/community_drafts?member_id=eq.${me.id}&select=id`);
      if (have.length >= MAX_DRAFTS) return json({ error: `You can keep up to ${MAX_DRAFTS} drafts. Post or delete one first.` }, 400, cookies);
      const out = await q(`/rest/v1/community_drafts`, { method: "POST", body: row, headers: { Prefer: "return=representation" } });
      return json({ ok: true, item: out?.[0] }, 200, cookies);
    } catch (err) {
      if (notSetUp(err)) return json({ error: SETUP_NOTE }, 503, cookies);
      throw err;
    }
  } catch (err) {
    console.error(err);
    return json({ error: "Your draft didn't save. Please try again in a minute." }, 503, cookies);
  }
};

export const config = { path: "/api/community/drafts" };
