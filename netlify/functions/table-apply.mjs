// Build Your Own Table: a member applies for production support, and sees where her applications stand.
// GET  /api/table/apply                      her applications
// POST /api/table/apply { ...application }   apply (see cleanApplication in _table.mjs)
// POST /api/table/apply { withdraw: id }     withdraw one that the panel hasn't decided yet
import { json, sameSite, readBody } from "./_members.mjs";
import { q, who, isUuid, teamAlert } from "./_community.mjs";
import { notSetUp } from "./_team.mjs";
import { cleanApplication, SETUP_NOTE, CRITERIA, MIN_WEEKS_OUT } from "./_table.mjs";

const OPEN_PER_MEMBER = 3;

const mineShape = (a) => ({
  id: a.id, title: a.title, starts_on: a.starts_on, venue: a.venue, city: a.city, created_at: a.created_at,
  // She sees "with the panel" until the decision; the panel's names and scores stay private.
  status: a.status, capstone: !!a.capstone,
});

export default async (req) => {
  if (req.method !== "GET" && !sameSite(req)) return json({ error: "Bad request" }, 400);
  let cookies = [];
  try {
    const s = await who(req);
    if (!s) return json({ error: "Please sign in again." }, 401);
    const { me } = s;
    cookies = s.cookies;
    try {
      if (req.method === "GET") {
        const rows = await q(`/rest/v1/table_applications?member_id=eq.${me.id}&select=*&order=created_at.desc&limit=50`);
        return json({ items: rows.map(mineShape), criteria: CRITERIA, minWeeks: MIN_WEEKS_OUT }, 200, cookies);
      }
      if (req.method !== "POST") return json({ error: "Use GET or POST" }, 405, cookies);
      const f = await readBody(req);

      if (f.withdraw) {
        if (!isUuid(f.withdraw)) return json({ error: "Bad request" }, 400, cookies);
        const out = await q(`/rest/v1/table_applications?id=eq.${f.withdraw}&member_id=eq.${me.id}&status=in.(submitted,in_review)`, {
          method: "PATCH", body: { status: "withdrawn", updated_at: new Date().toISOString() }, headers: { Prefer: "return=representation" },
        });
        if (!out?.length) return json({ error: "That application can't be withdrawn now." }, 409, cookies);
        return json({ ok: true, item: mineShape(out[0]) }, 200, cookies);
      }

      const [row, problem] = cleanApplication(f);
      if (!row) return json({ error: problem }, 400, cookies);
      const open = await q(`/rest/v1/table_applications?member_id=eq.${me.id}&status=in.(submitted,in_review)&select=id`);
      if (open.length >= OPEN_PER_MEMBER) return json({ error: `You have ${OPEN_PER_MEMBER} applications with the team already. Once one is decided you can apply again.` }, 400, cookies);
      const out = await q(`/rest/v1/table_applications`, { method: "POST", body: { ...row, member_id: me.id }, headers: { Prefer: "return=representation" } });
      await teamAlert(`New Build Your Own Table application: ${row.title.slice(0, 80)}`, "/members/table-review");
      return json({ ok: true, item: mineShape(out[0]) }, 200, cookies);
    } catch (err) {
      if (notSetUp(err)) return json({ error: SETUP_NOTE, setup: false }, 503, cookies);
      throw err;
    }
  } catch (err) {
    console.error(err);
    return json({ error: "Applications aren't available right now. Please try again in a minute." }, 503, cookies);
  }
};

export const config = { path: "/api/table/apply" };
