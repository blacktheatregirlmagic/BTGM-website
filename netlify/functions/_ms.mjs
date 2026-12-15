// Midnight Static playtests, co-produced by BTGM. Added Dec 15, 2026 at Mandi Jo's "Build drafts".
// Guests come by personal invitation only, sign up on /midnight-static/playtest with the invite code,
// confirm their phone with a texted code (Twilio Verify) and tick the consent box. Then the show
// starts on their phone, as the script's 0.1 has it: one number, two voices. The house writes plainly
// and out of character. Marcel, who owns the bar, writes in telegrams and never asks for a reply.
// The morning after, the house texts a link to the six-question survey.
//
// Netlify environment variables:
//   MS_PLAYTEST_CODE   the invite code in her invite links (/midnight-static/playtest?invite=CODE).
//                      Not set = sign-up is closed.
//   MS_PLAYTEST_CAP    guests per night (default 12)
//   plus the Twilio ones in _texts.mjs. Preshow texts need TWILIO_MESSAGING_SID, which waits on
//   US carrier registration. Until then guests can still sign up and nothing is texted.
//
// Copy rules: plain letters only (no ç, curly quotes or emoji), so each text goes as standard SMS
// and costs a third as much. Marcel never writes the word STOP. A guest who replies STOP is opted out by the carrier,
// and a telegram full of STOPs would invite exactly that.
import { sb } from "./_members.mjs";
import { textsOn, sendText } from "./_texts.mjs";
import { randomBytes } from "node:crypto";

export const NIGHTS = [
  { date: "2027-02-22", label: "Monday, February 22", short: "Mon Feb 22" },
  { date: "2027-03-01", label: "Monday, March 1", short: "Mon Mar 1" },
];
export const START = { h: 19, m: 0, label: "7 PM" };
export const VENUE = "New Gen";
// Street address for the night-before text. DRAFT: Mandi Jo to confirm with Michael Knight.
export const VENUE_ADDRESS = "";

const env = (k) => (process.env[k] || "").trim();
export const signupOpen = () => !!env("MS_PLAYTEST_CODE");
export const capPerNight = () => Math.max(1, parseInt(env("MS_PLAYTEST_CAP") || "12", 10) || 12);
export const codeOk = (c) => signupOpen() && String(c || "").trim().toLowerCase() === env("MS_PLAYTEST_CODE").toLowerCase();
export const nightOf = (date) => NIGHTS.find((n) => n.date === date) || null;
export const newToken = () => randomBytes(18).toString("base64url");
export const siteBase = () => (env("URL") || "https://blacktheatregirlmagic.com").replace(/\/+$/, "");

export const CONSENT_TEXT =
  "I agree to get texts from Black Theatre Girl Magic about the Midnight Static playtest I signed up for: " +
  "my confirmation, a few in-story messages from the bar before the night, and a link to a short survey after. " +
  "About 6 texts in all. Message and data rates may apply. Reply STOP to stop or HELP for help.";
export const KEEP_POSTED_TEXT = "Keep me posted by email about Midnight Static and Black Theatre Girl Magic.";

// ---- time in Orlando ---------------------------------------------------------
// The instant when it is `h:m` on `ymd` in America/New_York (handles daylight saving).
export function etTime(ymd, h, m = 0) {
  const [y, mo, d] = ymd.split("-").map(Number);
  let t = Date.UTC(y, mo - 1, d, h + 5, m);
  for (let i = 0; i < 2; i++) {
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hourCycle: "h23",
      year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
      .formatToParts(new Date(t)).map((x) => [x.type, x.value]));
    const shown = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute);
    t += Date.UTC(y, mo - 1, d, h, m) - shown;
  }
  return new Date(t);
}
export function addDays(ymd, n) {
  const d = new Date(`${ymd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
// Texts go out between 9 AM and 9 PM Orlando time only.
export function inSendingHours(at = new Date()) {
  const h = +new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hourCycle: "h23", hour: "2-digit" }).format(at);
  return h >= 9 && h < 21;
}

// ---- the copy (DRAFT for Mandi Jo's review) -----------------------------------
// From the Stage Narrative, 0.1. Placeholders in {braces} are filled per guest.
export const SCRIPT = {
  welcome: { voice: "house", text:
    "Black Theatre Girl Magic: {first}, you're in for the Midnight Static playtest, {night}, {time} at {venue}. " +
    "Before the night, a man named Marcel will text you here. He owns the bar. He isn't real. " +
    "Reply STOP to opt out, HELP for help." },
  marcel_held: { voice: "marcel", text:
    "TELEGRAM. La Grande Facade. Your table is held. The house is informal. Come thirsty. Come early. M." },
  drink_card: { voice: "marcel", text:
    "TELEGRAM. From the bar. The card for {weekday}, so nothing surprises you. " +
    "The house recommends the Parramore. Traditional pour is neat. Tradition's for funerals, isn't it? " +
    "Or the Division Streetcar, if you know where you want the line. M." },
  night_before: { voice: "house", text:
    "Black Theatre Girl Magic: Midnight Static is tomorrow, {time} at {venue}{address}. " +
    "It's a closed work in progress, so please take no photos. 1930s evening dress is welcome, comfortable shoes either way. " +
    "The story deals with racist laws of the 1930s, police violence and a death in custody. " +
    "Every ask in the room is optional, and anyone in a lanyard will walk you out in under a minute. " +
    "There's no bar at this playtest. Reply STOP to opt out." },
  day_of: { voice: "marcel", text:
    "TELEGRAM. Short-staffed tonight. Pouring alone. If you hear the speaker on the street outside, pay it no mind. M." },
  survey: { voice: "house", text:
    "Black Theatre Girl Magic: Thank you for playing Midnight Static last night, {first}. " +
    "Six quick questions help shape the next draft: {link} Reply STOP to opt out." },
};

const fill = (s, v) => s.replace(/\{(\w+)\}/g, (_, k) => (v[k] ?? ""));
export function bodyFor(step, guest) {
  const n = nightOf(guest.night);
  const weekday = new Date(`${guest.night}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" });
  return fill(SCRIPT[step].text, {
    first: String(guest.name || "").trim().split(/\s+/)[0] || "friend",
    night: n ? n.label : guest.night, time: START.label, venue: VENUE, weekday,
    address: VENUE_ADDRESS ? `, ${VENUE_ADDRESS}` : "",
    link: `${siteBase()}/midnight-static/feedback?t=${guest.token}`,
  }).replace(/\s+/g, " ").trim();
}

// When each text goes out, for a guest who signed up at `now`. Steps whose moment has passed are
// left out, except the drink card, which comes with the welcome if she signed up late.
export function scheduleFor(guest, now = new Date()) {
  const n = guest.night;
  const showStart = etTime(n, START.h, START.m);
  const soon = (min) => new Date(now.getTime() + min * 60000);
  const plan = [
    ["welcome", now],
    // The show begins a week before: his first telegram comes then, or right away for a late sign-up
    ["marcel_held", new Date(Math.max(soon(10).getTime(), etTime(addDays(n, -7), 12).getTime()))],
    ["drink_card", etTime(addDays(n, -4), 12)],
    ["night_before", etTime(addDays(n, -1), 18)],
    ["day_of", etTime(n, 14)],
    ["survey", etTime(addDays(n, 1), 10)],
  ];
  const out = [];
  for (const [step, at] of plan) {
    let when = at;
    if (when < now) {
      if (step === "drink_card" && soon(20) < showStart) when = soon(20);
      else if (step === "day_of" && soon(30) < etTime(n, 18, 30)) when = soon(30);
      else if (step !== "welcome" && step !== "marcel_held") continue;
    }
    if (now >= showStart && step !== "survey") continue; // signed up after the show started
    out.push({ step, voice: SCRIPT[step].voice, send_at: when.toISOString(), body: bodyFor(step, guest) });
  }
  return out;
}

// ---- data --------------------------------------------------------------------
export async function q(path, opts = {}) {
  const r = await sb(path, opts);
  if (!r.ok) throw new Error(`${opts.method || "GET"} ${path.split("?")[0]} ${r.status}: ${r.data?.message || ""}`);
  return r.data;
}
export async function seatsTaken() {
  const rows = await q(`/rest/v1/ms_guests?status=eq.going&select=night`);
  const c = Object.fromEntries(NIGHTS.map((n) => [n.date, 0]));
  for (const r of rows) if (r.night in c) c[r.night]++;
  return c;
}
export async function queueFor(guest) {
  if (!textsOn() || guest.consent?.optedOutAt) return 0;
  const rows = scheduleFor(guest).map((t) => ({ guest_id: guest.id, ...t }));
  if (!rows.length) return 0;
  await q(`/rest/v1/ms_texts?on_conflict=guest_id,step`, { method: "POST", body: rows, headers: { Prefer: "resolution=ignore-duplicates,return=minimal" } });
  return rows.length;
}

// Sends texts that are due. Runs every 15 minutes (ms-texts-run) and right after a sign-up.
export async function flushMsTexts({ budgetMs = 20000, guestId } = {}) {
  if (!textsOn() || !inSendingHours()) return { sent: 0 };
  const start = Date.now();
  const due = await q(`/rest/v1/ms_texts?status=eq.waiting&send_at=lte.${new Date().toISOString()}${guestId ? `&guest_id=eq.${guestId}` : ""}&select=id,guest_id,step,body,send_at&order=send_at.asc&limit=300`);
  if (!due.length) return { sent: 0 };
  const ids = [...new Set(due.map((t) => t.guest_id))];
  const guests = new Map((await q(`/rest/v1/ms_guests?id=in.(${ids.join(",")})&select=id,status,phone,phone_verified_at,consent`)).map((g) => [g.id, g]));
  const mark = (id, body) => q(`/rest/v1/ms_texts?id=eq.${id}`, { method: "PATCH", body });
  let sent = 0;
  for (const t of due) {
    if (Date.now() - start > budgetMs) break;
    const g = guests.get(t.guest_id);
    if (!g || g.status !== "going" || !g.phone_verified_at || g.consent?.optedOutAt) { await mark(t.id, { status: "skipped", error: "not going or opted out" }); continue; }
    // A text more than a day late (texts were switched off for a while) is no longer in time
    if (Date.now() - Date.parse(t.send_at) > 86400000) { await mark(t.id, { status: "skipped", error: "too late" }); continue; }
    let r;
    try { r = await sendText(g.phone, t.body); } catch (err) { r = { ok: false, error: String(err.message).slice(0, 300) }; }
    if (r.ok) { sent++; await mark(t.id, { status: "sent", sent_at: new Date().toISOString() }); continue; }
    await mark(t.id, { status: "failed", error: r.error });
    if (r.optedOut) {
      g.consent = { ...(g.consent || {}), optedOutAt: new Date().toISOString() };
      await q(`/rest/v1/ms_guests?id=eq.${g.id}`, { method: "PATCH", body: { consent: g.consent } }).catch((e) => console.error(e));
    }
  }
  return { sent };
}

// ---- the survey (DRAFT for Mandi Jo's review) ----------------------------------
// Six questions, each tied to the playtest section of the v5 punch list (Notion, Dec 13).
export const SURVEY = [
  { id: "stations", type: "checks", q: "Which parts of the room did you spend real time in?",
    options: ["Harry in the VIP", "Santos at her table", "Conrad and his radios", "None of them, I mostly watched"], tests: "stations 1.1" },
  { id: "harry", type: "text", q: "What did you learn about Pilar, and who did you learn it from?", tests: "Harry station, 1.1.A81 to A85" },
  { id: "santos", type: "text", q: "What story or fact from Santos stayed with you?", tests: "Santos station, Ocoee lines" },
  { id: "conrad", type: "scale", q: "When Conrad asked the room to help get on the air, how much did you feel part of it?",
    low: "Watching from outside", high: "My hands were on it", follow: "What got in the way, if anything?", tests: "Conrad station, 2.6" },
  { id: "broadcast", type: "choice", q: "During the broadcast, did your attention stay with it?",
    options: ["Stayed with it the whole way", "Drifted in the middle", "Drifted near the end", "Lost me early"],
    follow: "Which moment lost you, or held you?", tests: "broadcast 3.1 to 3.2, about 9 minutes against a 6-minute slot" },
  { id: "preshow", type: "choice", q: "Did Marcel's telegrams change how you walked in?",
    options: ["Yes, I came in already in the story", "A little", "Not really", "I didn't read them"],
    follow: "Did you order or ask for anything from the drink card?", tests: "preshow texts 0.1, drink card vetting 1.1.A09" },
];
export const ANYTHING_ELSE = "Anything else you want the writer to know? (optional)";

export function cleanAnswers(input) {
  const a = input && typeof input === "object" ? input : {};
  const clip = (s, n = 2000) => String(s || "").trim().slice(0, n);
  const out = {};
  for (const item of SURVEY) {
    const v = a[item.id];
    if (item.type === "checks") out[item.id] = (Array.isArray(v) ? v : []).filter((x) => item.options.includes(x));
    else if (item.type === "scale") out[item.id] = Math.min(5, Math.max(0, parseInt(v, 10) || 0)) || null;
    else if (item.type === "choice") out[item.id] = item.options.includes(v) ? v : null;
    else out[item.id] = clip(v);
    if (item.follow) out[`${item.id}_more`] = clip(a[`${item.id}_more`]);
  }
  out.else = clip(a.else);
  return out;
}
