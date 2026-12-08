// Block or mute another member. Private: nobody is told, and nobody else (the team included) sees the list.
//   mute:  she stops seeing that member's posts and comments and gets no alerts from her.
//          The other member notices nothing.
//   block: everything mute does, plus neither can see the other's posts, comments or profile,
//          tag the other, comment on the other's posts or reply to the other's comments.
//          The other member isn't told, but she may notice she can't open the profile or comment.
// The BTGM team can't be blocked or muted, so announcements and moderation always reach members.
// GET  /api/community/blocks                   her list (names only)
// POST /api/community/blocks { member, mode: mute|block|none }
import { json, sameSite, readBody, listMembers } from "./_members.mjs";
import { q, who, isUuid } from "./_community.mjs";
import { notSetUp } from "./_team.mjs";
import { rowsOrNone, SETUP_NOTE } from "./_extras.mjs";

const MAX = 300;

export default async (req) => {
  if (req.method !== "GET" && !sameSite(req)) return json({ error: "Bad request" }, 400);
  let cookies = [];
  try {
    const s = await who(req);
    if (!s) return json({ error: "Please sign in again." }, 401);
    const { me } = s;
    cookies = s.cookies;

    if (req.method === "GET") {
      const rows = await rowsOrNone(`/rest/v1/community_blocks?member_id=eq.${me.id}&select=other_id,mode,created_at&order=created_at.desc&limit=${MAX}`);
      const people = rows.length ? await listMembers(`id=in.(${rows.map((r) => r.other_id).join(",")})&select=id,name`) : [];
      const name = (id) => people.find((p) => p.id === id)?.name || "Former member";
      return json({ items: rows.map((r) => ({ id: r.other_id, name: name(r.other_id), mode: r.mode, at: r.created_at })) }, 200, cookies);
    }

    if (req.method !== "POST") return json({ error: "Use GET or POST" }, 405, cookies);
    const f = await readBody(req);
    const mode = ["mute", "block", "none"].includes(f.mode) ? f.mode : "";
    if (!isUuid(f.member) || !mode) return json({ error: "Bad request" }, 400, cookies);
    if (f.member === me.id) return json({ error: "That's you." }, 400, cookies);
    try {
      if (mode === "none") {
        await q(`/rest/v1/community_blocks?member_id=eq.${me.id}&other_id=eq.${f.member}`, { method: "DELETE" });
        return json({ ok: true, mode: null }, 200, cookies);
      }
      const [other] = await listMembers(`id=eq.${f.member}&select=id,is_team`);
      if (!other) return json({ error: "This member isn't in the network right now." }, 404, cookies);
      if (other.is_team) return json({ error: "You can't block or mute the BTGM team. If something a team member did worried you, email admin@blacktheatregirlmagic.com." }, 400, cookies);
      const have = await q(`/rest/v1/community_blocks?member_id=eq.${me.id}&select=other_id&limit=${MAX + 1}`);
      if (have.length >= MAX && !have.some((h) => h.other_id === f.member)) return json({ error: "Your list is full. Take someone off it first." }, 400, cookies);
      await q(`/rest/v1/community_blocks?on_conflict=member_id,other_id`, { method: "POST", body: { member_id: me.id, other_id: f.member, mode }, headers: { Prefer: "resolution=merge-duplicates,return=minimal" } });
      return json({ ok: true, mode }, 200, cookies);
    } catch (err) {
      if (notSetUp(err)) return json({ error: SETUP_NOTE }, 503, cookies);
      throw err;
    }
  } catch (err) {
    console.error(err);
    return json({ error: "That didn't save. Please try again in a minute." }, 503, cookies);
  }
};

export const config = { path: "/api/community/blocks" };
