// GET /api/member/agencies
// The talent agency index for /members/agencies. Members only (signed in, or the shared member code while it
// is still on). The data lives in _agencies.mjs.
import { json, readBody, memberAccess } from "./_members.mjs";
import { CHECKED, MARKETS, AGENCIES } from "./_agencies.mjs";

export default async (req) => {
  if (req.method !== "GET" && req.method !== "POST") return json({ error: "Use GET or POST" }, 405);
  const body = req.method === "POST" ? await readBody(req) : {};
  const access = await memberAccess(req, body.code);
  if (!access.ok) return json({ error: access.error }, 401);
  return json({ checked: CHECKED, markets: MARKETS, agencies: AGENCIES }, 200, access.cookies);
};

export const config = { path: "/api/member/agencies" };
