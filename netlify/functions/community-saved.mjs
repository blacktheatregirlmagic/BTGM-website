// Save for later: a member's private list of Feed posts and resources. Nobody else sees it.
// Separate from "Interested" on Opportunity Board postings.
// GET  /api/community/saved                       her saved posts (as she can see them now) and resources
// POST /api/community/saved { kind: post|resource, ref, on }
import { json, sameSite, readBody } from "./_members.mjs";
import { q, who, isUuid } from "./_community.mjs";
import { notSetUp } from "./_team.mjs";
import { rowsOrNone, blocksFor, notIn, SETUP_NOTE } from "./_extras.mjs";
import { enrichPosts } from "./community-feed.mjs";
import { INDEXES, MORE } from "./member-resources.mjs";

const RESOURCES = [...INDEXES, ...MORE];

const MAX = 500;

export default async (req) => {
  if (req.method !== "GET" && !sameSite(req)) return json({ error: "Bad request" }, 400);
  let cookies = [];
  try {
    const s = await who(req);
    if (!s) return json({ error: "Please sign in again." }, 401);
    const { me } = s;
    cookies = s.cookies;

    if (req.method === "GET") {
      const saves = await rowsOrNone(`/rest/v1/community_saves?member_id=eq.${me.id}&select=kind,ref,created_at&order=created_at.desc&limit=${MAX}`);
      const postIds = saves.filter((x) => x.kind === "post" && isUuid(x.ref)).map((x) => x.ref);
      const { hide } = await blocksFor(me);
      const rows = postIds.length
        ? await q(`/rest/v1/community_posts?id=in.(${postIds.join(",")})${me.is_team ? "" : "&hidden=eq.false"}${notIn("member_id", hide)}&select=*`)
        : [];
      const byId = new Map((await enrichPosts(rows, me)).map((p) => [p.id, p]));
      const resources = new Map(RESOURCES.map((ix) => [ix.id, ix]));
      const items = saves.map((x) => {
        if (x.kind === "post") return byId.get(x.ref) ? { kind: "post", savedAt: x.created_at, post: byId.get(x.ref) } : { kind: "post", savedAt: x.created_at, ref: x.ref, gone: true };
        const ix = resources.get(x.ref);
        return ix ? { kind: "resource", savedAt: x.created_at, ref: x.ref, title: ix.title, blurb: ix.blurb || "" } : { kind: "resource", savedAt: x.created_at, ref: x.ref, gone: true };
      });
      return json({ items }, 200, cookies);
    }

    if (req.method !== "POST") return json({ error: "Use GET or POST" }, 405, cookies);
    const f = await readBody(req);
    const kind = f.kind === "resource" ? "resource" : f.kind === "post" ? "post" : "";
    const ref = String(f.ref || "");
    if (!kind || (kind === "post" ? !isUuid(ref) : !/^[a-z0-9-]{2,80}$/.test(ref))) return json({ error: "Bad request" }, 400, cookies);
    try {
      if (f.on === false) {
        await q(`/rest/v1/community_saves?member_id=eq.${me.id}&kind=eq.${kind}&ref=eq.${encodeURIComponent(ref)}`, { method: "DELETE" });
        return json({ ok: true, saved: false }, 200, cookies);
      }
      const have = await q(`/rest/v1/community_saves?member_id=eq.${me.id}&select=ref&limit=${MAX}`);
      if (have.length >= MAX) return json({ error: `You can keep up to ${MAX} saved items. Remove a few first.` }, 400, cookies);
      if (kind === "post") {
        const [p] = await q(`/rest/v1/community_posts?id=eq.${ref}&select=id`);
        if (!p) return json({ error: "That post isn't here anymore." }, 404, cookies);
      } else if (!RESOURCES.some((ix) => ix.id === ref)) return json({ error: "That resource isn't here anymore." }, 404, cookies);
      await q(`/rest/v1/community_saves?on_conflict=member_id,kind,ref`, { method: "POST", body: { member_id: me.id, kind, ref }, headers: { Prefer: "resolution=ignore-duplicates,return=minimal" } });
      return json({ ok: true, saved: true }, 200, cookies);
    } catch (err) {
      if (notSetUp(err)) return json({ error: SETUP_NOTE }, 503, cookies);
      throw err;
    }
  } catch (err) {
    console.error(err);
    return json({ error: "Saved items aren't available right now. Please try again in a minute." }, 503, cookies);
  }
};

export const config = { path: "/api/community/saved" };
