// GET  /api/member/signin-text                 { on } whether sign-in by text is switched on
// POST /api/member/signin-text { phone }         texts a sign-in code, but only to a member's checked number
// POST /api/member/signin-text { phone, code }   trades the code for a signed-in session (same cookies as the email link)
// The first answer is the same either way, so nobody can test which numbers belong to members.
// Twilio Verify limits tries on each code, and a member can ask for a new code once a minute.
import { json, configured, sameSite, readBody, listMembers, updateMember, makeSignInToken, redeemSignInToken, sessionCookies, linkTooSoon, underLimit, visitorKey, TOO_MANY } from "./_members.mjs";
import { verifyOn, cleanPhone, cleanCode, sendCode, codeMatches } from "./_texts.mjs";

const SENT = { ok: true };

async function memberFor(phone) {
  const [m] = await listMembers(`phone=eq.${encodeURIComponent(phone)}&phone_verified_at=not.is.null&status=eq.approved&select=*&limit=1`);
  return m || null;
}

export default async (req, context) => {
  // GET tells the sign-in page whether to offer "Text me a code"
  if (req.method === "GET") return json({ on: configured() && verifyOn() });
  if (req.method !== "POST") return json({ error: "Use POST" }, 405);
  if (!sameSite(req)) return json({ error: "Bad request" }, 400);
  if (!configured() || !verifyOn()) return json({ error: "Sign-in by text isn't switched on yet. Use your email instead." }, 503);
  const f = await readBody(req);
  if (f.website) return json(SENT); // spam trap
  // At most 20 tries an hour from one connection (supabase/rate-limits.sql)
  if (!(await underLimit(`signin-text:${visitorKey(req, context)}`, 20))) return json({ error: TOO_MANY }, 429);
  const phone = cleanPhone(f.phone);
  if (!phone) return json({ error: "Please enter a US mobile number, like 407 555 0123." }, 400);
  try {
    const m = await memberFor(phone);
    if (f.code === undefined) {
      if (m && !linkTooSoon(m)) {
        await sendCode(phone);
        await updateMember(m.id, { last_link_at: new Date().toISOString() });
      }
      return json(SENT);
    }
    const wrong = "That code didn't work. Check the text, or ask for a new code.";
    if (!m) return json({ error: wrong }, 400);
    if (!(await codeMatches(phone, cleanCode(f.code)))) return json({ error: wrong }, 400);
    // Same session as an email sign-in: a one-time token for her email, redeemed here on the server
    const { token, type } = await makeSignInToken(m.email);
    const session = await redeemSignInToken(token, type);
    if (!session) throw new Error("text sign-in: session not issued");
    await updateMember(m.id, { last_seen_at: new Date().toISOString() });
    return json({ ok: true }, 200, sessionCookies(session));
  } catch (err) {
    console.error(err);
    return json({ error: "We couldn't sign you in just now. Please try again in a minute." }, 503);
  }
};

export const config = { path: "/api/member/signin-text" };
