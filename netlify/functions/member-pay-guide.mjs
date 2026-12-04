// GET /api/member/pay-guide
// The Orlando Entertainment Pay Guide for /members/pay-guide. Members only (signed in, or the shared
// member code while it is still on). The data lives in _pay-guide.mjs.
import { json, readBody, memberAccess } from "./_members.mjs";
import { UPDATED, BENCHMARKS, ROLES, COMPARE, WAITING, NOT_LISTED, LEVELS, THIRD_PARTY } from "./_pay-guide.mjs";

export default async (req) => {
  if (req.method !== "GET" && req.method !== "POST") return json({ error: "Use GET or POST" }, 405);
  const body = req.method === "POST" ? await readBody(req) : {};
  const access = await memberAccess(req, body.code);
  if (!access.ok) return json({ error: access.error }, 401);
  return json({ updated: UPDATED, benchmarks: BENCHMARKS, roles: ROLES, compare: COMPARE, waiting: WAITING, notListed: NOT_LISTED, levels: LEVELS, thirdParty: THIRD_PARTY }, 200, access.cookies);
};

export const config = { path: "/api/member/pay-guide" };
