// The BTGM team's view of the Midnight Static playtests.
// GET /api/team/midnight-static            { nights: [{ date, label, cap, going: [guest] }], survey, texts }
// GET /api/team/midnight-static?csv=guests     guest list as CSV (name, email, night, keep posted)
// GET /api/team/midnight-static?csv=feedback   survey answers as CSV
// Phone numbers are shown as the last four digits only.
import { json, signedIn } from "./_members.mjs";
import { textsOn, maskPhone } from "./_texts.mjs";
import { NIGHTS, capPerNight, q, SURVEY, signupOpen } from "./_ms.mjs";

const csvCell = (v) => { const s = Array.isArray(v) ? v.join("; ") : v == null ? "" : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const csv = (rows) => rows.map((r) => r.map(csvCell).join(",")).join("\n");

export default async (req) => {
  let cookies = [];
  try {
    const s = await signedIn(req);
    if (!s) return json({ error: "Please sign in again." }, 401);
    cookies = s.cookies;
    if (!s.member.is_team) return json({ error: "Only the BTGM team can see this." }, 403, cookies);
    const [guests, feedback, texts] = await Promise.all([
      q(`/rest/v1/ms_guests?status=eq.going&select=id,night,name,email,phone,phone_verified_at,consent,created_at&order=created_at.asc`),
      q(`/rest/v1/ms_feedback?select=guest_id,answers,created_at`),
      q(`/rest/v1/ms_texts?select=guest_id,step,status,send_at,sent_at,error&order=send_at.asc&limit=2000`),
    ]);
    const byGuest = new Map(guests.map((g) => [g.id, g]));
    const want = new URL(req.url).searchParams.get("csv");
    if (want === "guests") {
      const rows = [["Name", "Email", "Night", "Phone checked", "Keep posted by email", "Opted out of texts", "Signed up"]]
        .concat(guests.map((g) => [g.name, g.email, g.night, g.phone_verified_at ? "yes" : "no", g.consent?.keepPosted ? "yes" : "no", g.consent?.optedOutAt ? "yes" : "no", g.created_at]));
      return new Response(csv(rows), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": "attachment; filename=midnight-static-guests.csv", "Cache-Control": "no-store" } });
    }
    if (want === "feedback") {
      const cols = SURVEY.flatMap((it) => (it.follow ? [it.id, `${it.id}_more`] : [it.id])).concat("else");
      const head = ["Night", "Name"].concat(SURVEY.flatMap((it) => (it.follow ? [it.q, it.follow] : [it.q]))).concat("Anything else");
      const rows = [head].concat(feedback.map((f) => { const g = byGuest.get(f.guest_id) || {}; return [g.night, g.name].concat(cols.map((c) => f.answers?.[c])); }));
      return new Response(csv(rows), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": "attachment; filename=midnight-static-feedback.csv", "Cache-Control": "no-store" } });
    }
    const answered = new Set(feedback.map((f) => f.guest_id));
    const textsOf = (id) => texts.filter((t) => t.guest_id === id).map(({ step, status, send_at, sent_at }) => ({ step, status, send_at, sent_at }));
    const nights = NIGHTS.map((n) => ({
      date: n.date, label: n.label, cap: capPerNight(),
      going: guests.filter((g) => g.night === n.date).map((g) => ({
        name: g.name, email: g.email, phone: maskPhone(g.phone), checked: !!g.phone_verified_at,
        keepPosted: !!g.consent?.keepPosted, optedOut: !!g.consent?.optedOutAt, surveyed: answered.has(g.id), texts: textsOf(g.id),
      })),
    }));
    return json({ signupOpen: signupOpen(), textsOn: textsOn(), nights, survey: SURVEY.map(({ id, q: question, tests }) => ({ id, q: question, tests })), answers: feedback.length }, 200, cookies);
  } catch (err) {
    console.error(err);
    return json({ error: "That didn't load just now. Please try again in a minute." }, 503, cookies);
  }
};

export const config = { path: "/api/team/midnight-static" };
