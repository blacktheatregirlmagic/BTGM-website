// Texts through Twilio (plan OK'd by Mandi Jo, Dec 15, 2026).
// Settings come from Netlify environment variables, which she pastes in herself:
//   TWILIO_ACCOUNT_SID                       the account (starts AC)
//   TWILIO_API_KEY_SID, TWILIO_API_KEY_SECRET  an API key made for this site (starts SK)
//   TWILIO_VERIFY_SID                        the Verify service for codes (starts VA)
//   TWILIO_MESSAGING_SID                     the Messaging Service with the BTGM number (starts MG),
//                                            added once US carrier registration is approved
// Codes (adding a phone, signing in by text) need only the first four. Reminders and event texts
// also need the last one. Until a part is set, its screens stay hidden and nothing is sent.
//
// Who gets texts: only a member who added her own mobile number, typed back the code we texted it,
// ticked the consent box, and left the kind of text switched on. Texts follow her quiet hours and
// pause, nobody gets more than TEXTS_PER_DAY in a day, and a STOP reply ends them (Twilio stops
// delivery and we mark her opted out the next time a send is refused).
import { sb, updateMember } from "./_members.mjs";
import { prefsOf, inQuiet, localParts } from "./_notify.mjs";

export const TEXTS_PER_DAY = 3;
// New paid postings and Big Auditions stop at 2 of the 3, so a busy day on the board never uses up
// the room for a reminder she asked for.
export const POSTING_TEXTS_PER_DAY = 2;
// Posting texts go out between 9 AM and 9 PM in her time zone, on top of her own quiet hours.
const postingHours = (p) => { const h = localParts(p.tz).hour; return h >= 9 && h < 21; };
export const TEXT_KINDS = ["postings", "deadline", "rsvp", "event"];
export const MAX_EVENT_TEXT = 280;
// What she agrees to when she turns texts on. Kept with her record (consentText) as the proof of opt-in.
export const CONSENT_TEXT =
  "I agree to get texts from Black Theatre Girl Magic at this number: alerts for new paid postings and Big Auditions, " +
  "deadline reminders for postings I'm interested in, reminders for events I RSVP to, and BTGM event news, up to 3 a day. " +
  "Message and data rates may apply. Reply STOP to stop or HELP for help. Consent is not required to be a member.";
// Members who agreed before Dec 21, 2026 saw wording without postings. They get no posting texts
// until they tick the box with the wording above.
export const agreedToPostings = (sms) => !!sms?.consentAt && String(sms.consentText || "").includes("new paid postings");
const FOOTER = " Reply STOP to stop.";

const env = (k) => (process.env[k] || "").trim();
export const verifyOn = () => !!(env("TWILIO_ACCOUNT_SID") && env("TWILIO_API_KEY_SID") && env("TWILIO_API_KEY_SECRET") && env("TWILIO_VERIFY_SID"));
export const textsOn = () => verifyOn() && !!env("TWILIO_MESSAGING_SID");

// US mobile numbers only: +1 and 10 digits. Returns "" when it isn't one.
export function cleanPhone(s) {
  let d = String(s || "").replace(/\D/g, "");
  if (d.length === 11 && d[0] === "1") d = d.slice(1);
  if (d.length !== 10 || /^[01]/.test(d) || /^\d{3}[01]/.test(d)) return "";
  return `+1${d}`;
}
export const maskPhone = (p) => (p ? `(***) ***-${p.slice(-4)}` : "");
export const cleanCode = (s) => String(s || "").replace(/\D/g, "").slice(0, 10);

async function twilio(url, form) {
  const auth = Buffer.from(`${env("TWILIO_API_KEY_SID")}:${env("TWILIO_API_KEY_SECRET")}`).toString("base64");
  const res = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(form).toString(),
    signal: AbortSignal.timeout(8000),
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

// ---- codes (Twilio Verify) --------------------------------------------------
export async function sendCode(phone) {
  const r = await twilio(`https://verify.twilio.com/v2/Services/${env("TWILIO_VERIFY_SID")}/Verifications`, { To: phone, Channel: "sms" });
  if (!r.ok) throw new Error(`verify start ${r.status}: ${r.data?.code || ""} ${r.data?.message || ""}`);
}
// true only when Twilio says the code matches
export async function codeMatches(phone, code) {
  if (!code) return false;
  const r = await twilio(`https://verify.twilio.com/v2/Services/${env("TWILIO_VERIFY_SID")}/VerificationCheck`, { To: phone, Code: code });
  if (r.status === 404) return false; // no code waiting (expired, used, or too many tries)
  if (!r.ok) throw new Error(`verify check ${r.status}: ${r.data?.code || ""} ${r.data?.message || ""}`);
  return r.data?.status === "approved";
}

// ---- her text settings ------------------------------------------------------
export function textPrefsOf(m) {
  const s = m?.sms || {};
  return {
    on: !!s.on && !!m.phone && !!m.phone_verified_at && !s.optedOutAt,
    postings: agreedToPostings(s) && s.postings !== false, postingsAgreed: agreedToPostings(s),
    rsvp: s.rsvp !== false, deadline: s.deadline !== false, event: s.event !== false,
    consentAt: s.consentAt || null, optedOutAt: s.optedOutAt || null,
  };
}
export const wantsText = (m, kind) => { const p = textPrefsOf(m); return p.on && p[kind]; };

// ---- sending ----------------------------------------------------------------
async function q(path, opts = {}) {
  const r = await sb(path, opts);
  if (!r.ok) throw new Error(`${opts.method || "GET"} ${path.split("?")[0]} ${r.status}: ${r.data?.message || ""}`);
  return r.data;
}
const oneLine = (s) => String(s || "").replace(/\s+/g, " ").trim();
export const textBody = (s) => `BTGM: ${oneLine(s)}${FOOTER}`;

// Puts texts in the queue. items: [{ member, kind, body, blastId? }]. Members who don't want this kind are left out.
export async function queueTexts(items) {
  if (!textsOn()) return 0;
  const rows = items.filter((it) => it.member && TEXT_KINDS.includes(it.kind) && wantsText(it.member, it.kind))
    .map((it) => ({ member_id: it.member.id, kind: it.kind, body: textBody(it.body).slice(0, 480), blast_id: it.blastId || null }));
  if (!rows.length) return 0;
  await q(`/rest/v1/member_texts`, { method: "POST", body: rows, headers: { Prefer: "return=minimal" } });
  return rows.length;
}

// Sends one text through the Messaging Service. Also used by the Midnight Static playtest texts (_ms.mjs).
// mediaUrl (optional) sends a picture with the text (MMS), such as a rendered telegram.
export async function sendText(to, body, mediaUrl) { return sendOne(to, body, mediaUrl); }
async function sendOne(to, body, mediaUrl) {
  const form = { To: to, MessagingServiceSid: env("TWILIO_MESSAGING_SID"), Body: body };
  if (mediaUrl) form.MediaUrl = mediaUrl;
  const r = await twilio(`https://api.twilio.com/2010-04-01/Accounts/${env("TWILIO_ACCOUNT_SID")}/Messages.json`, form);
  if (r.ok) return { ok: true };
  return { ok: false, optedOut: r.data?.code === 21610, error: `${r.status} ${r.data?.code || ""} ${r.data?.message || ""}`.slice(0, 300) };
}

// Sends waiting texts whose member is outside quiet hours and not paused. Stops at `budgetMs`
// so a web request never runs long; whatever is left goes out on the next run of the alert job.
export async function flushTexts({ budgetMs = 20000, blastId } = {}) {
  if (!textsOn()) return { sent: 0, left: 0 };
  const start = Date.now();
  const waiting = await q(`/rest/v1/member_texts?status=eq.waiting${blastId ? `&blast_id=eq.${blastId}` : ""}&select=id,member_id,kind,body,created_at&order=created_at.asc&limit=1000`);
  if (!waiting.length) return { sent: 0, left: 0 };
  const ids = [...new Set(waiting.map((w) => w.member_id))];
  const members = await q(`/rest/v1/members?id=in.(${ids.join(",")})&select=id,status,phone,phone_verified_at,sms,notify_prefs`);
  const byId = new Map(members.map((m) => [m.id, m]));
  const sentToday = new Map(), postingsToday = new Map();
  let sent = 0, left = 0;
  const mark = (id, body) => q(`/rest/v1/member_texts?id=eq.${id}`, { method: "PATCH", body });
  for (const t of waiting) {
    if (Date.now() - start > budgetMs) { left++; continue; }
    const m = byId.get(t.member_id);
    if (!m || m.status !== "approved" || !wantsText(m, t.kind)) { await mark(t.id, { status: "skipped", error: "texts off" }); continue; }
    // Waited more than two days (a long pause): too stale to send
    if (Date.now() - Date.parse(t.created_at) > 2 * 86400000) { await mark(t.id, { status: "skipped", error: "too old" }); continue; }
    const p = prefsOf(m);
    if ((p.pausedUntil && Date.parse(p.pausedUntil) > Date.now()) || inQuiet(p) || (t.kind === "postings" && !postingHours(p))) { left++; continue; }
    if (!sentToday.has(m.id)) {
      const day = localParts(p.tz).date;
      const recent = await q(`/rest/v1/member_texts?member_id=eq.${m.id}&status=eq.sent&sent_at=gte.${new Date(Date.now() - 86400000).toISOString()}&select=kind,sent_at`);
      const today = recent.filter((r) => localParts(p.tz, new Date(r.sent_at)).date === day);
      sentToday.set(m.id, today.length);
      postingsToday.set(m.id, today.filter((r) => r.kind === "postings").length);
    }
    if (sentToday.get(m.id) >= TEXTS_PER_DAY || (t.kind === "postings" && postingsToday.get(m.id) >= POSTING_TEXTS_PER_DAY)) { await mark(t.id, { status: "skipped", error: "daily limit" }); continue; }
    let r;
    try { r = await sendOne(m.phone, t.body); } catch (err) { r = { ok: false, error: String(err.message).slice(0, 300) }; }
    if (r.ok) {
      sent++; sentToday.set(m.id, sentToday.get(m.id) + 1);
      if (t.kind === "postings") postingsToday.set(m.id, postingsToday.get(m.id) + 1);
      await mark(t.id, { status: "sent", sent_at: new Date().toISOString() });
    } else {
      await mark(t.id, { status: "failed", error: r.error });
      if (r.optedOut) {
        const sms = { ...(m.sms || {}), on: false, optedOutAt: new Date().toISOString() };
        await updateMember(m.id, { sms }).catch((err) => console.error(err));
        m.sms = sms;
      }
    }
  }
  return { sent, left };
}
