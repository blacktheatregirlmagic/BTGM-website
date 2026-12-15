// The Midnight Static playtest survey. Each guest's link carries her private token (texted the morning after).
// GET  /api/midnight-static/feedback?t=TOKEN   { first, night, done, survey, anythingElse }
// POST { t, answers }                          saves her answers once
import { json, sameSite, readBody } from "./_members.mjs";
import { nightOf, q, SURVEY, ANYTHING_ELSE, cleanAnswers } from "./_ms.mjs";

const guestFor = async (t) => {
  const tok = String(t || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 64);
  if (tok.length < 20) return null;
  const [g] = await q(`/rest/v1/ms_guests?token=eq.${tok}&status=eq.going&select=id,name,night`);
  return g || null;
};

export default async (req) => {
  if (req.method !== "GET" && !sameSite(req)) return json({ error: "Bad request" }, 400);
  try {
    if (req.method === "GET") {
      const g = await guestFor(new URL(req.url).searchParams.get("t"));
      if (!g) return json({ error: "This survey link isn't working. Please use the link from your text." }, 404);
      const done = (await q(`/rest/v1/ms_feedback?guest_id=eq.${g.id}&select=id`)).length > 0;
      const survey = SURVEY.map(({ tests, ...rest }) => rest);
      return json({ first: g.name.split(/\s+/)[0], night: nightOf(g.night)?.label || g.night, done, survey, anythingElse: ANYTHING_ELSE });
    }
    const f = await readBody(req);
    const g = await guestFor(f.t);
    if (!g) return json({ error: "This survey link isn't working. Please use the link from your text." }, 404);
    const answers = cleanAnswers(f.answers);
    const r = await q(`/rest/v1/ms_feedback?on_conflict=guest_id`, { method: "POST", body: { guest_id: g.id, answers }, headers: { Prefer: "resolution=ignore-duplicates,return=representation" } });
    return json({ done: true, already: !r.length });
  } catch (err) {
    console.error(err);
    return json({ error: "That didn't go through just now. Please try again in a minute." }, 503);
  }
};

export const config = { path: "/api/midnight-static/feedback" };
