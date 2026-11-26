// POST /api/member/signout
import { json, sameSite, configured, accessTokenOf, endSession, clearCookies } from "./_members.mjs";

export default async (req) => {
  if (req.method !== "POST") return json({ error: "Use POST" }, 405);
  if (!sameSite(req)) return json({ error: "Bad request" }, 400);
  if (configured()) await endSession(accessTokenOf(req));
  return json({ ok: true }, 200, clearCookies());
};

export const config = { path: "/api/member/signout" };
