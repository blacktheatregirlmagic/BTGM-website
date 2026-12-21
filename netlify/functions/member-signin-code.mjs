// POST /api/member/signin-code  { email, code }
// Trades the code from a sign-in email for a signed-in session (same cookies as the link).
// This is for the home-screen app: the emailed link opens in the phone's browser,
// not in the installed app, so the member types the code into the app instead.
// Supabase limits how often codes can be checked, and a code expires with its link.
import { json, configured, sameSite, readBody, cleanEmail, isEmail, findMember, updateMember, redeemSignInCode, sessionCookies, underLimit, visitorKey, TOO_MANY } from "./_members.mjs";
import { deliver } from "./_notify.mjs";

export default async (req, context) => {
  if (req.method !== "POST") return json({ error: "Use POST" }, 405);
  if (!sameSite(req)) return json({ error: "Bad request" }, 400);
  if (!configured()) return json({ error: "Member sign-in isn't switched on yet." }, 503);
  const f = await readBody(req);
  if (f.website) return json({ error: "Bad request" }, 400); // spam trap
  // At most 60 tries an hour from one connection (supabase/rate-limits.sql)
  if (!(await underLimit(`signin-code:${visitorKey(req, context)}`, 60))) return json({ error: TOO_MANY }, 429);
  const email = cleanEmail(f.email);
  const code = String(f.code || "").replace(/\D/g, "").slice(0, 10);
  const wrong = "That code didn't work. Check the newest email from BTGM, or ask for a new code.";
  if (!isEmail(email) || code.length < 6) return json({ error: wrong }, 400);
  try {
    const member = await findMember(email);
    if (!member || member.status !== "approved") return json({ error: wrong }, 400);
    const session = await redeemSignInCode(email, code);
    if (!session) return json({ error: wrong }, 400);
    await updateMember(member.id, { last_seen_at: new Date().toISOString() });
    // Account notice: the first time someone she invited signs in, the inviter hears about it
    if (!member.last_seen_at && member.invited_by) {
      await deliver([{ memberId: member.invited_by, category: "account", text: `${(member.name || "Someone you invited").trim()} joined BTGM with your invite.`, url: "/members/home#profile" }], member.id);
    }
    return json({ ok: true }, 200, sessionCookies(session));
  } catch (err) {
    console.error(err);
    return json({ error: "We couldn't sign you in just now. Please try again in a minute." }, 503);
  }
};

export const config = { path: "/api/member/signin-code" };
