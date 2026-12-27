// POST /api/member/signin  { email }
// Emails a one-time sign-in link, but only to an approved member.
// The answer is the same either way, so nobody can test who is on the list.
import { json, configured, sameSite, readBody, cleanEmail, isEmail, findMember, sendSignInLink, linkTooSoon, underLimit, visitorKey, TOO_MANY } from "./_members.mjs";

export default async (req, context) => {
  if (req.method !== "POST") return json({ error: "Use POST" }, 405);
  if (!sameSite(req)) return json({ error: "Bad request" }, 400);
  if (!configured()) return json({ error: "Member sign-in isn't switched on yet." }, 503);
  const f = await readBody(req);
  if (f.website) return json({ ok: true }); // spam trap
  // At most 30 tries an hour from one connection (supabase/rate-limits.sql)
  if (!(await underLimit(`signin:${visitorKey(req, context)}`, 30))) return json({ error: TOO_MANY }, 429);
  const email = cleanEmail(f.email);
  if (!isEmail(email)) return json({ error: "Please enter a valid email address." }, 400);
  try {
    const member = await findMember(email);
    if (member && member.status === "approved" && !linkTooSoon(member)) {
      await sendSignInLink(req, member, "Your BTGM sign-in link and code", "Here is your link to sign in to the BTGM member space:");
    }
  } catch (err) {
    console.error(err);
    return json({ error: "We couldn't send the link just now. Please try again in a minute." }, 503);
  }
  return json({ ok: true });
};

export const config = { path: "/api/member/signin" };
