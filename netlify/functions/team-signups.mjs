// Team tab: volunteer sign-ups and vendor interest. Superadmins only (Mandi Jo and the team members she
// names), because these lists hold people's contact details.
// GET  /api/team/signups   { open, volunteers: [...], vendors: [...] }  newest first
// POST /api/team/signups   { kind: "volunteer" | "vendor", id, status?, note? }   update one row
//                          { kind: "vendor", emailed: [ids] }                    mark vendors as emailed
import { json, sameSite, readBody, signedIn } from "./_members.mjs";
import { canRemove, notSetUp } from "./_team.mjs";
import { q, prettyPhone, VOLUNTEER_STATUSES, VENDOR_STATUSES, long } from "./_signups.mjs";

const TABLE = { volunteer: "volunteers", vendor: "vendor_interest" };
const STATUSES = { volunteer: VOLUNTEER_STATUSES, vendor: VENDOR_STATUSES };
const isId = (s) => /^[0-9a-f-]{36}$/i.test(String(s || ""));

const vol = (v) => ({
  id: v.id, name: v.name, email: v.email, phone: prettyPhone(v.phone), source: v.source, isMember: !!v.member_id,
  region: v.region || "", availability: v.availability || "", experience: v.experience || "", accommodations: v.accommodations || "",
  eventRoles: v.event_roles || [], eventShifts: v.event_shifts || [], yearRound: v.year_round || [], otherHelp: v.other_help || "",
  texts: !!v.texts?.on, status: v.status, note: v.team_note || "", inNotion: !!v.notion_page_id, createdAt: v.created_at, updatedAt: v.updated_at,
});
const ven = (v) => ({
  id: v.id, name: v.name, business: v.business, section: v.section || "", email: v.email, phone: prettyPhone(v.phone), category: v.category || "",
  link: v.link || "", question: v.question || "", notify: v.notify, emailedAt: v.emailed_at, status: v.status,
  note: v.team_note || "", inNotion: !!v.notion_page_id, createdAt: v.created_at, updatedAt: v.updated_at,
});

export default async (req) => {
  if (req.method !== "GET" && !sameSite(req)) return json({ error: "Bad request" }, 400);
  let cookies = [];
  try {
    const s = await signedIn(req);
    if (!s) return json({ error: "Please sign in again." }, 401);
    cookies = s.cookies;
    if (!canRemove(s.member)) return json({ error: "Only superadmins can see sign-ups." }, 403, cookies);

    if (req.method === "GET") {
      try {
        const [v, w] = await Promise.all([
          q(`/rest/v1/volunteers?select=*&order=updated_at.desc&limit=2000`),
          q(`/rest/v1/vendor_interest?select=*&order=updated_at.desc&limit=2000`),
        ]);
        return json({ open: true, volunteers: v.map(vol), vendors: w.map(ven), statuses: STATUSES }, 200, cookies);
      } catch (err) {
        if (notSetUp(err)) return json({ open: false, volunteers: [], vendors: [], statuses: STATUSES }, 200, cookies);
        throw err;
      }
    }
    if (req.method !== "POST") return json({ error: "Use GET or POST" }, 405, cookies);

    const f = await readBody(req);
    const kind = f.kind === "vendor" ? "vendor" : f.kind === "volunteer" ? "volunteer" : "";
    if (!kind) return json({ error: "Bad request" }, 400, cookies);
    const now = new Date().toISOString();

    if (kind === "vendor" && Array.isArray(f.emailed)) {
      const ids = f.emailed.filter(isId).slice(0, 2000);
      if (!ids.length) return json({ error: "Nothing to mark." }, 400, cookies);
      await q(`/rest/v1/vendor_interest?id=in.(${ids.join(",")})`, { method: "PATCH", body: { emailed_at: now }, headers: { Prefer: "return=minimal" } });
      return json({ ok: true, marked: ids.length }, 200, cookies);
    }

    if (!isId(f.id)) return json({ error: "Bad request" }, 400, cookies);
    const patch = {};
    if (f.status != null) {
      if (!STATUSES[kind].includes(f.status)) return json({ error: "Unknown status." }, 400, cookies);
      patch.status = f.status;
    }
    if (f.note != null) patch.team_note = long(f.note, 1000) || null;
    if (!Object.keys(patch).length) return json({ error: "Nothing to change." }, 400, cookies);
    const out = await q(`/rest/v1/${TABLE[kind]}?id=eq.${f.id}`, { method: "PATCH", body: patch, headers: { Prefer: "return=representation" } });
    if (!out?.length) return json({ error: "That sign-up isn't there anymore." }, 404, cookies);
    return json({ ok: true, row: kind === "vendor" ? ven(out[0]) : vol(out[0]) }, 200, cookies);
  } catch (err) {
    console.error(err);
    return json({ error: "That didn't go through just now. Please try again in a minute." }, 503, cookies);
  }
};

export const config = { path: "/api/team/signups" };
