// Midnight Static post-show games: the engine behind the gamemaker console, the coat check and the receiver.
// Design: Notion "Midnight Static: Post-Show Mechanics" (approved by Mandi Jo, Dec 15, 2026).
//
// Every guest checks her phone (her "coat") at the door under a numbered claim ticket. She collects it in a
// wave, and the wave is her path: vip (Harry's cardholders), button (gave Hendricks a name), storefront
// (Santos's carriers), last (holdouts and everyone else). Conrad's crew cuts across waves and is known by the
// receiver. Logging a pickup sends that wave's "coat pocket" message, so it lands while the phone is in her hand.
// Closing the show queues the timed messages (Harry's clipping, the final message).
//
// Texts go only to guests who agreed to the show's texts and haven't replied STOP. Message wording lives
// here as the approved drafts; the gamemaker can change any of it in the console (table ms_copy).
import { sb } from "./_members.mjs";
import { textsOn, sendText } from "./_texts.mjs";
import { etTime, addDays, siteBase } from "./_ms.mjs";
import { randomBytes } from "node:crypto";

export const WAVES = {
  vip: "VIP release (Harry's cardholders)",
  button: "Button wearers (gave Hendricks a name)",
  storefront: "Storefront (Santos's carriers)",
  last: "Last call (holdouts and everyone else)",
};
export const INFORMANT = { real: "Named someone real", lee: "Named Lee", false: "Gave a false name" };
export const CARRIER_RESULTS = ["success", "partial", "failure"];
export const TEXTS_PER_DAY = 4;
export const HOLD_SECONDS = 8;

// ---- copy (approved Dec 15; DRAFT where marked) -----------------------------------------------
export const COPY = {
  state_letter:
    "OFFICE OF PUBLIC DECENCY, in cooperation with the Orange County Sheriff's Department. Citizen, on behalf of the City of Orlando, " +
    "thank you for your assistance this evening. A safe city is a watchful city, and tonight you kept watch. " +
    "Your identity will be protected. Information is welcome at any hour. Be safe. Be watchful. Be home before dark.",
  marcel_invite:
    "TELEGRAM. Heard you gave the gentleman a name. Heard it belonged to nobody. The door is open to you any night. Your first drink is on the house. M.",
  conrad_letter:
    "You found it. Bearing, strength, hold. That is all it ever was. A signal is a thing with a place, and a place can be walked to. " +
    "They will put up another one. You will know it when you hear it. Relays down since we started: {count}. You don't need me for the next one. C.",
  // Santos's three telegrams: FILLER (Dec 15, at Mandi Jo's "Create filler ones for now") until her drafted ones are pasted in.
  santos_success:
    "TELEGRAM. The porters carried it the whole way. Loula Williams's deed, her license, her daughter's birth certificate, every Greenwood paper " +
    "you held is on a desk at the Defender tonight. They will print the names. You held her. S.",
  santos_partial:
    "TELEGRAM. Some of it reached the porters. Some of it did not. What arrived goes to the Defender. What is missing I will find again. I have done it before. S.",
  santos_failure:
    "TELEGRAM. Nothing reached the porters. The papers are in someone else's hands now, somewhere in this city. I have copies of most of it. Not all. Keep the memory. They cannot take that one. S.",
  harry_clipping:
    "Your envelope reached the paper. This is what it printed. OFFICER SUSPENDED IN JAIL DEATH. Photographs delivered to this newspaper " +
    "show a young man held overnight at the county jail and found dead in his cell the following morning. The Sheriff's Department has " +
    "suspended the arresting officer, Det. Sgt. Hendricks, pending inquiry. The young man's family could not be reached.",
  final_open: "Black Theatre Girl Magic: Last night at La Grande Facade, here is where your choices led.",
  final_cardholder: "Your envelope reached the paper. Hendricks lost his badge. Pilar lost her name in print.",
  final_carrier_success: "Your dossier reached the porters, and the Williams family's papers are on their way to the Defender.",
  final_carrier_other: "Your dossier left the room. Not all of it reached the porters.",
  final_crew: "The state's signal is one relay weaker because you walked to it.",
  final_real: "You gave Hendricks a name. He wrote it down.",
  final_lee: "You gave Hendricks Lee's name. He did not write it down. He already knew it.",
  final_false: "You gave Hendricks a name that belonged to no one. Marcel noticed.",
  final_nothing: "You left with empty hands, the way most people did. The broadcast went out anyway.",
  // The porter's side of the text conversation a carrier starts by texting her dossier's codename. DRAFT wording.
  porter_detail: "Car's on the board. Before I take it: {question}",
  porter_memory: "One more. She asks it of everybody. {question}",
  porter_wrong: "No car by that name on this line. Read me the word on your papers.",
  porter_lost: "Line's closing. Whatever you're holding, keep holding it.",
  porter_received: "Received. It rides tonight. Don't write this number again.",
  final_close: "La Grande Facade is fiction. Ocoee in 1920 and Greenwood in 1921 are not. Thank you for coming to Midnight Static. Reply STOP to opt out.",
};
export const COPY_LABELS = {
  state_letter: "State letter to informants (coat pocket, at pickup)",
  marcel_invite: "Marcel's invitation (false names, next morning)",
  conrad_letter: "Conrad's letter (after the relay goes down; {count} = relays down)",
  santos_success: "Santos's telegram: full success (FILLER)", santos_partial: "Santos's telegram: partial (FILLER)", santos_failure: "Santos's telegram: failure (FILLER)",
  harry_clipping: "Harry's clipping (cardholders, next morning 8 AM)",
  final_open: "Final message: opening", final_cardholder: "Final line: carried Harry's envelope",
  final_carrier_success: "Final line: carried a dossier, full success", final_carrier_other: "Final line: carried a dossier, partial or failure",
  final_crew: "Final line: took down a relay",
  porter_detail: "Porter: asks the document question ({question}) (DRAFT)", porter_memory: "Porter: asks the memory question ({question}) (DRAFT)",
  porter_wrong: "Porter: codename not recognized (DRAFT)", porter_lost: "Porter: third wrong codename, line closes (DRAFT)",
  porter_received: "Porter: last reply, after the memory answer (DRAFT)", final_real: "Final line: named someone real", final_lee: "Final line: named Lee",
  final_false: "Final line: gave a false name", final_nothing: "Final line: walked out with nothing", final_close: "Final message: closing",
};

// Picture telegrams (rendered by tools/render-telegrams.py into site/assets/midnight-static/). A message carries
// its picture only while its wording is the approved draft, so the picture and the words never disagree.
// Conrad's picture leaves out the running count, which stays in the words.
export const PICTURES = {
  state_letter: "state-letter.png",
  marcel_invite: "marcel-invite.png",
  conrad_letter: "conrad-letter.png",
  harry_clipping: "harry-clipping.png",
  santos_success: "santos-success.png",
  santos_partial: "santos-partial.png",
  santos_failure: "santos-failure.png",
};
export const pictureUrl = (key, copy) =>
  PICTURES[key] && !copy?._edited?.has(key) ? `${siteBase()}/assets/midnight-static/${PICTURES[key]}` : null;

export async function q(path, opts = {}) {
  const r = await sb(path, opts);
  if (!r.ok) throw new Error(`${opts.method || "GET"} ${path.split("?")[0]} ${r.status}: ${r.data?.message || ""}`);
  return r.data;
}
export async function loadCopy() {
  const rows = await q(`/rest/v1/ms_copy?select=key,body`);
  const c = { ...COPY };
  const edited = new Set();
  for (const r of rows) if (r.key in COPY && r.body.trim()) { c[r.key] = r.body; if (r.body.trim() !== COPY[r.key]) edited.add(r.key); }
  Object.defineProperty(c, "_edited", { value: edited, enumerable: false });
  return c;
}
export const logEvent = (showId, patronId, kind, data = {}, by = null) =>
  q(`/rest/v1/ms_events`, { method: "POST", body: { show_id: showId, patron_id: patronId, kind, data, by_member: by }, headers: { Prefer: "return=minimal" } })
    .catch((e) => console.error(e));
export const newToken = () => randomBytes(18).toString("base64url");

// ---- paths -----------------------------------------------------------------------------------
// What the night says about a guest: from her wave, the stage manager's tap and any override.
export function pathsOf(p) {
  const x = p.paths || {};
  return {
    cardholder: x.cardholder ?? p.wave === "vip",
    carrier: x.carrier ?? p.wave === "storefront",
    carrierResult: x.carrierResult || null,
    crew: !!(x.crew || x.relayDown),
    relayDown: !!x.relayDown,
    informant: p.informant || null,
  };
}
export function finalBody(p, copy) {
  const t = pathsOf(p);
  const lines = [];
  if (t.cardholder) lines.push(copy.final_cardholder);
  if (t.carrier) lines.push(t.carrierResult === "success" ? copy.final_carrier_success : copy.final_carrier_other);
  if (t.relayDown) lines.push(copy.final_crew);
  if (t.informant) lines.push(copy[`final_${t.informant}`]);
  if (!lines.length) lines.push(copy.final_nothing);
  return [copy.final_open, ...lines, copy.final_close].join(" ");
}

// ---- queueing --------------------------------------------------------------------------------
const canText = (p) => !!(p.phone && p.consent && !p.opted_out_at);
async function queue(show, p, msg, body, sendAt, { replace = false, media = null } = {}) {
  if (!canText(p)) return false;
  const row = { show_id: show.id, patron_id: p.id, msg, body: body.replace(/\s+/g, " ").trim(), send_at: new Date(sendAt).toISOString(), media_url: media };
  const prefer = replace ? "resolution=merge-duplicates,return=minimal" : "resolution=ignore-duplicates,return=minimal";
  if (replace) Object.assign(row, { status: "waiting", error: null, sent_at: null });
  await q(`/rest/v1/ms_comms?on_conflict=patron_id,msg`, { method: "POST", body: row, headers: { Prefer: prefer } });
  return true;
}
const nextMorning = (show, h) => etTime(addDays(show.date, 1), h);

// The coat-pocket message for her wave, sent now. Default: only button wearers get one (the state letter).
export async function onPickup(show, p, copy) {
  const pocket = { button: "state_letter", ...(show.settings?.pocket || {}) };
  const msg = pocket[p.wave];
  if (msg && copy[msg]) await queue(show, p, msg, copy[msg], Date.now(), { media: pictureUrl(msg, copy) });
}
export async function onInformant(show, p, copy) {
  if (p.informant === "false") await queue(show, p, "marcel_invite", copy.marcel_invite, nextMorning(show, 9), { media: pictureUrl("marcel_invite", copy) });
}
export async function onCarrierResult(show, p, copy, result) {
  const delay = (show.settings?.santosDelayMin ?? 90) * 60000;
  await queue(show, p, "santos", copy[`santos_${result}`], Date.now() + delay, { replace: true, media: pictureUrl(`santos_${result}`, copy) });
}
export async function onRelayDown(show, p, copy, count) {
  await queue(show, p, "conrad_letter", copy.conrad_letter.replace("{count}", String(count)), Date.now(), { media: pictureUrl("conrad_letter", copy) });
}
// Closing the show: Harry's clipping for cardholders (8 AM next day), and everyone's final message (7 PM next day).
export async function onClose(show, patrons, copy) {
  let n = 0;
  for (const p of patrons) {
    if (pathsOf(p).cardholder && (await queue(show, p, "harry_clipping", copy.harry_clipping, nextMorning(show, 8), { media: pictureUrl("harry_clipping", copy) }))) n++;
    if (await queue(show, p, "final", finalBody(p, copy), nextMorning(show, 19), { replace: true })) n++;
  }
  return n;
}

// ---- sending ---------------------------------------------------------------------------------
// Post-show texts go out between 9 AM and 11:30 PM Orlando time (the show ends late).
export function inGameHours(at = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hourCycle: "h23", hour: "2-digit", minute: "2-digit" })
    .formatToParts(at).map((x) => [x.type, +x.value || x.value]));
  const m = +p.hour * 60 + +p.minute;
  return m >= 9 * 60 && m < 23 * 60 + 30;
}
const orlandoDay = (d) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(d);

export async function flushGame({ budgetMs = 20000, showId } = {}) {
  if (!textsOn() || !inGameHours()) return { sent: 0 };
  const start = Date.now();
  const due = await q(`/rest/v1/ms_comms?status=eq.waiting&send_at=lte.${new Date().toISOString()}${showId ? `&show_id=eq.${showId}` : ""}&select=id,patron_id,msg,body,media_url,send_at&order=send_at.asc&limit=300`);
  if (!due.length) return { sent: 0 };
  const ids = [...new Set(due.map((c) => c.patron_id))];
  const patrons = new Map((await q(`/rest/v1/ms_patrons?id=in.(${ids.join(",")})&select=id,phone,consent,opted_out_at`)).map((p) => [p.id, p]));
  const today = orlandoDay(new Date());
  const sentToday = new Map();
  const mark = (id, body) => q(`/rest/v1/ms_comms?id=eq.${id}`, { method: "PATCH", body });
  let sent = 0;
  for (const c of due) {
    if (Date.now() - start > budgetMs) break;
    const p = patrons.get(c.patron_id);
    if (!p || !canText(p)) { await mark(c.id, { status: "skipped", error: "no consent or opted out" }); continue; }
    // A placeholder never goes to a guest: hold it until the real words are in (Wording tab), then Edit or Release.
    if (/\[DRAFT/.test(c.body)) { await mark(c.id, { status: "held", error: "still a placeholder: add the wording, then edit this message or release it" }); continue; }
    if (!sentToday.has(p.id)) {
      const rows = await q(`/rest/v1/ms_comms?patron_id=eq.${p.id}&status=eq.sent&sent_at=gte.${new Date(Date.now() - 86400000).toISOString()}&select=sent_at`);
      sentToday.set(p.id, rows.filter((r) => orlandoDay(new Date(r.sent_at)) === today).length);
    }
    if (sentToday.get(p.id) >= TEXTS_PER_DAY) { await mark(c.id, { send_at: etTime(addDays(today, 1), 10).toISOString() }); continue; }
    let r;
    try { r = await sendText(p.phone, c.body, c.media_url); } catch (err) { r = { ok: false, error: String(err.message).slice(0, 300) }; }
    if (r.ok) { sent++; sentToday.set(p.id, sentToday.get(p.id) + 1); await mark(c.id, { status: "sent", sent_at: new Date().toISOString(), error: null }); continue; }
    await mark(c.id, { status: "failed", error: r.error });
    if (r.optedOut) await q(`/rest/v1/ms_patrons?id=eq.${p.id}`, { method: "PATCH", body: { opted_out_at: new Date().toISOString() } }).catch((e) => console.error(e));
  }
  return { sent };
}

// ---- the receiver ----------------------------------------------------------------------------
const R = 6371000, rad = (d) => (d * Math.PI) / 180;
export function distanceM(a, b) {
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
export function bearingDeg(a, b) {
  const y = Math.sin(rad(b.lng - a.lng)) * Math.cos(rad(b.lat));
  const x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lng - a.lng));
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}
// 100 inside the relay's radius, falling to 0 at 400 m. Rounded to steps of 5 so it reads like a meter.
export function strengthOf(d, radius) {
  if (d <= radius) return 100;
  const s = 100 * (1 - Math.log(d / radius) / Math.log(400 / radius));
  return Math.max(0, Math.min(99, Math.round(s / 5) * 5));
}
