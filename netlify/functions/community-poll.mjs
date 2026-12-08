// Vote in a Feed poll. One vote per member, which she can change until the poll closes.
// Anonymous: nobody, the BTGM team included, can see who voted for what. Only counts are shown.
// POST /api/community/poll { post, choice }      choice: the answer's number, or null to take her vote back
import { json, sameSite, readBody } from "./_members.mjs";
import { q, who, isUuid, isMuted } from "./_community.mjs";
import { notSetUp } from "./_team.mjs";
import { blocksFor, SETUP_NOTE } from "./_extras.mjs";
import { enrichPosts } from "./community-feed.mjs";

export default async (req) => {
  if (req.method !== "POST" || !sameSite(req)) return json({ error: "Bad request" }, 400);
  let cookies = [];
  try {
    const s = await who(req);
    if (!s) return json({ error: "Please sign in again." }, 401);
    const { me } = s;
    cookies = s.cookies;
    if (isMuted(me)) return json({ error: "Posting is paused on your account for now, and that includes voting." }, 403, cookies);
    const f = await readBody(req);
    if (!isUuid(f.post)) return json({ error: "Bad request" }, 400, cookies);
    const [post] = await q(`/rest/v1/community_posts?id=eq.${f.post}&hidden=eq.false&select=*`);
    if (!post || !post.poll) return json({ error: "That poll isn't available." }, 404, cookies);
    if ((await blocksFor(me)).hide.has(post.member_id)) return json({ error: "That poll isn't available." }, 404, cookies);
    if (post.poll.closes_at && Date.parse(post.poll.closes_at) <= Date.now()) return json({ error: "This poll has closed." }, 400, cookies);
    try {
      if (f.choice === null) {
        await q(`/rest/v1/community_poll_votes?post_id=eq.${post.id}&member_id=eq.${me.id}`, { method: "DELETE" });
      } else {
        const choice = Number(f.choice);
        if (!Number.isInteger(choice) || choice < 0 || choice >= post.poll.options.length) return json({ error: "Bad request" }, 400, cookies);
        await q(`/rest/v1/community_poll_votes?on_conflict=post_id,member_id`, { method: "POST", body: { post_id: post.id, member_id: me.id, choice }, headers: { Prefer: "resolution=merge-duplicates,return=minimal" } });
      }
    } catch (err) {
      if (notSetUp(err)) return json({ error: SETUP_NOTE }, 503, cookies);
      throw err;
    }
    const [item] = await enrichPosts([post], me);
    return json({ ok: true, item }, 200, cookies);
  } catch (err) {
    console.error(err);
    return json({ error: "Your vote didn't save. Please try again." }, 503, cookies);
  }
};

export const config = { path: "/api/community/poll" };
