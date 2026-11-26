// GET /api/member/me
// The signed-in member, her invites, and for the BTGM team the requests waiting for review.
import { json, configured, signedIn, listMembers, publicMember, INVITES_PER_MEMBER } from "./_members.mjs";

export default async (req) => {
  if (!configured()) return json({ error: "Member sign-in isn't switched on yet." }, 503);
  try {
    const s = await signedIn(req);
    if (!s) return json({ error: "Not signed in" }, 401);
    const { member, cookies } = s;
    const invited = await listMembers(
      `invited_by=eq.${member.id}&select=name,email,created_at,last_seen_at&order=created_at.asc`
    );
    const out = {
      member: publicMember(member),
      invites: {
        allowed: INVITES_PER_MEMBER,
        left: Math.max(0, INVITES_PER_MEMBER - invited.length),
        sent: invited.map((i) => ({ name: i.name, email: i.email, joined: !!i.last_seen_at })),
      },
    };
    if (member.is_team) {
      const pending = await listMembers(`status=eq.pending&select=id,name,email,note,created_at&order=created_at.asc&limit=200`);
      const count = await listMembers(`status=eq.approved&select=id`);
      out.team = { pending, memberCount: count.length };
    }
    return json(out, 200, cookies);
  } catch (err) {
    console.error(err);
    return json({ error: "We couldn't load your member space. Please try again in a minute." }, 503);
  }
};

export const config = { path: "/api/member/me" };
