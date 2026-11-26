// POST /api/member/verify  { t, k }
// Trades the one-time token from a sign-in email for a signed-in session.
// The session lives in two cookies the page's scripts cannot read.
import { json, configured, sameSite, readBody, cleanEmail, findMember, updateMember, redeemSignInToken, sessionCookies } from "./_members.mjs";

export default async (req) => {
  if (req.method !== "POST") return json({ error: "Use POST" }, 405);
  if (!sameSite(req)) return json({ error: "Bad request" }, 400);
  if (!configured()) return json({ error: "Member sign-in isn't switched on yet." }, 503);
  const f = await readBody(req);
  const token = String(f.t || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 200);
  const type = ["magiclink", "signup", "invite", "email"].includes(f.k) ? f.k : "magiclink";
  const expired = "That link has expired or was already used. Ask for a new one.";
  if (!token) return json({ error: expired }, 400);
  try {
    const session = await redeemSignInToken(token, type);
    if (!session) return json({ error: expired }, 400);
    const member = await findMember(cleanEmail(session.user?.email));
    if (!member || member.status !== "approved") return json({ error: "This email isn't on the member list." }, 403);
    await updateMember(member.id, { last_seen_at: new Date().toISOString() });
    return json({ ok: true }, 200, sessionCookies(session));
  } catch (err) {
    console.error(err);
    return json({ error: "We couldn't sign you in just now. Please try again in a minute." }, 503);
  }
};

export const config = { path: "/api/member/verify" };
