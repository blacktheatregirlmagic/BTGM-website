// POST /api/community/react { post, kind, on }   applause, crown or heart on a Feed post
import { json, sameSite, readBody } from "./_members.mjs";
import { q, who, isUuid, REACTIONS, deliver } from "./_community.mjs";

export default async (req) => {
  if (req.method !== "POST" || !sameSite(req)) return json({ error: "Bad request" }, 400);
  let cookies = [];
  try {
    const s = await who(req);
    if (!s) return json({ error: "Please sign in again." }, 401);
    const { me } = s;
    cookies = s.cookies;
    const f = await readBody(req);
    if (!isUuid(f.post) || !REACTIONS.includes(f.kind)) return json({ error: "Bad request" }, 400, cookies);
    if (f.on) {
      await q(`/rest/v1/community_reactions?on_conflict=post_id,member_id,kind`, {
        method: "POST", body: { post_id: f.post, member_id: me.id, kind: f.kind },
        headers: { Prefer: "resolution=ignore-duplicates,return=minimal" },
      });
    } else {
      await q(`/rest/v1/community_reactions?post_id=eq.${f.post}&member_id=eq.${me.id}&kind=eq.${f.kind}`, { method: "DELETE" });
    }
    if (f.on) {
      const [post] = await q(`/rest/v1/community_posts?id=eq.${f.post}&select=member_id`);
      const sym = { applause: "\u{1F44F}", crown: "\u{1F451}", heart: "\u2764\uFE0F" }[f.kind];
      const who1 = (me.name || "A member").split(" ")[0];
      if (post) await deliver([{ memberId: post.member_id, category: "reaction", text: `${who1} reacted ${sym} to your post`, url: `/members/home#post-${f.post}`, key: `react:${f.post}`, rollup: (n) => `${n} new reactions on your post` }], me.id);
    }
    const rows = await q(`/rest/v1/community_reactions?post_id=eq.${f.post}&select=kind,member_id`);
    const counts = Object.fromEntries(REACTIONS.map((k) => [k, rows.filter((r) => r.kind === k).length]));
    return json({ ok: true, reactions: counts, myReactions: rows.filter((r) => r.member_id === me.id).map((r) => r.kind) }, 200, cookies);
  } catch (err) {
    console.error(err);
    return json({ error: "That didn't save. Please try again." }, 503, cookies);
  }
};

export const config = { path: "/api/community/react" };
