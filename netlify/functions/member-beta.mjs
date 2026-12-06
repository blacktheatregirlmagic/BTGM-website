// The beta tester program (see _beta.mjs).
// GET  /api/member/beta              her progress (the 1-2-3 bar on Profile)
// GET  /api/member/beta?team=1       BTGM team only: completions in finish order
// POST /api/member/beta { installed: true }   sent by the app itself when it runs from the home screen
// POST /api/member/beta { feedback: true }    sent by /beta-feedback after the form goes through
// POST /api/member/beta { shoutout: bool }    her yes or no to a thank-you in the Feb 1 launch post
import { json, configured, sameSite, readBody, signedIn } from "./_members.mjs";
import { checkBeta, progressFor, teamList, betaExcluded } from "./_beta.mjs";

export default async (req) => {
  if (req.method !== "GET" && !sameSite(req)) return json({ error: "Bad request" }, 400);
  if (!configured()) return json({ error: "Member sign-in isn't switched on yet." }, 503);
  let cookies = [];
  try {
    const s = await signedIn(req);
    if (!s) return json({ error: "Please sign in." }, 401);
    const m = s.member;
    cookies = s.cookies;

    if (req.method === "GET") {
      if (new URL(req.url).searchParams.get("team")) {
        if (!m.is_team) return json({ error: "Team only" }, 403, cookies);
        return json(await teamList(), 200, cookies);
      }
      await checkBeta(m);
      return json(await progressFor(m), 200, cookies);
    }
    if (req.method !== "POST") return json({ error: "Use GET or POST" }, 405, cookies);
    if (betaExcluded(m)) return json({ ok: true, excluded: true }, 200, cookies);
    const f = await readBody(req);
    const now = new Date().toISOString();
    const extra = {};
    if (f.installed === true) extra.installed_at = now;
    if (f.feedback === true) extra.feedback_at = now;
    if (typeof f.shoutout === "boolean") extra.shoutout = f.shoutout;
    if (!Object.keys(extra).length) return json({ error: "Bad request" }, 400, cookies);
    await checkBeta(m, extra);
    return json({ ok: true, ...(await progressFor(m)) }, 200, cookies);
  } catch (err) {
    console.error(err);
    return json({ error: "The beta tracker isn't available right now. Please try again in a minute." }, 503, cookies);
  }
};

export const config = { path: "/api/member/beta" };
