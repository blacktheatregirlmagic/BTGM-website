// POST /api/member/invite  { name, email }
// A signed-in member brings someone in. Each member has three invites.
// The person invited is approved right away and gets a sign-in link by email.
import {
  json, configured, sameSite, readBody, cleanEmail, oneLine, isEmail, signedIn, findMember, addMember,
  updateMember, listMembers, sendSignInLink, inviteLimit,
} from "./_members.mjs";

export default async (req) => {
  if (req.method !== "POST") return json({ error: "Use POST" }, 405);
  if (!sameSite(req)) return json({ error: "Bad request" }, 400);
  if (!configured()) return json({ error: "Invites aren't switched on yet." }, 503);
  try {
    const s = await signedIn(req);
    if (!s) return json({ error: "Please sign in again." }, 401);
    const { member, cookies } = s;
    const f = await readBody(req);
    const name = oneLine(f.name).slice(0, 120);
    const email = cleanEmail(f.email);
    if (!name || !isEmail(email)) return json({ error: "Please add her name and a valid email." }, 400, cookies);

    const used = await listMembers(`invited_by=eq.${member.id}&select=id`);
    const limit = inviteLimit(member);
    if (used.length >= limit) return json({ error: `You've used all ${limit} of your invites.` }, 400, cookies);

    const now = new Date().toISOString();
    let invited = await findMember(email);
    if (invited && invited.status === "approved") {
      return json({ error: "She's already a member, so this didn't use an invite." }, 400, cookies);
    }
    if (invited && (invited.status === "declined" || invited.status === "removed")) {
      return json({ error: "That email can't be invited. Contact the BTGM team if you think this is a mistake." }, 400, cookies);
    }
    if (invited) {
      // She had already asked to join: the invite approves her
      invited = await updateMember(invited.id, {
        status: "approved", source: "invite", invited_by: member.id, decided_at: now, decided_by: member.id,
        name: invited.name || name,
      });
    } else {
      invited = await addMember({
        email, name, status: "approved", source: "invite", invited_by: member.id, decided_at: now, decided_by: member.id,
      });
    }
    let emailed = true;
    try {
      await sendSignInLink(
        req, invited, `${member.name || "A BTGM member"} invited you to the BTGM member space`,
        `${member.name || "A BTGM member"} invited you to Black Theatre Girl Magic: auditions, jobs, resources and community. She is vouching for you, so you're approved already. Here is your link to sign in:`
      );
    } catch (err) {
      console.error(err);
      emailed = false;
    }
    return json({ ok: true, emailed }, 200, cookies);
  } catch (err) {
    console.error(err);
    return json({ error: "We couldn't send that invite just now. Please try again in a minute." }, 503);
  }
};

export const config = { path: "/api/member/invite" };
