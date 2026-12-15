// Sign-up for the Midnight Static playtests (invite only).
// GET  /api/midnight-static/playtest?invite=CODE
//      { open, invited, nights: [{ date, label, left }], verifyOn, textsOn, consentText, keepPostedText }
// POST { invite, name, email, phone, night, consent, keepPosted }
//      texts a code to the phone and returns { pendingId } (with Verify off: saves her straight away, { done })
// POST { invite, pendingId, code }
//      checks the code, saves her seat, queues her texts and sends the welcome; returns { done, night }
// Nothing here is reachable without the invite code, and the code is off until MS_PLAYTEST_CODE is set.
import { json, sameSite, readBody, isEmail, cleanEmail, oneLine } from "./_members.mjs";
import { verifyOn, textsOn, cleanPhone, cleanCode, sendCode, codeMatches } from "./_texts.mjs";
import { NIGHTS, signupOpen, codeOk, capPerNight, nightOf, newToken, seatsTaken, queueFor, flushMsTexts, q, CONSENT_TEXT, KEEP_POSTED_TEXT } from "./_ms.mjs";

async function nightsView() {
  const taken = await seatsTaken();
  return NIGHTS.map((n) => ({ date: n.date, label: n.label, left: Math.max(0, capPerNight() - (taken[n.date] || 0)) }));
}

export default async (req) => {
  if (req.method !== "GET" && !sameSite(req)) return json({ error: "Bad request" }, 400);
  try {
    if (req.method === "GET") {
      const invite = new URL(req.url).searchParams.get("invite");
      if (!signupOpen()) return json({ open: false });
      if (!codeOk(invite)) return json({ open: true, invited: false });
      return json({ open: true, invited: true, nights: await nightsView(), verifyOn: verifyOn(), textsOn: textsOn(), consentText: CONSENT_TEXT, keepPostedText: KEEP_POSTED_TEXT });
    }
    const f = await readBody(req);
    if (!codeOk(f.invite)) return json({ error: "This sign-up is by invitation. Please use the link in your invite." }, 403);

    // Step 2: she typed back the code
    if (f.pendingId) {
      const [g] = await q(`/rest/v1/ms_guests?id=eq.${encodeURIComponent(f.pendingId)}&status=eq.pending&select=*`).catch(() => []);
      if (!g) return json({ error: "That sign-up has expired. Please start again." }, 400);
      if (Date.now() - Date.parse(g.created_at) > 15 * 60000) return json({ error: "That code has expired. Please start again." }, 400);
      if (!(await codeMatches(g.phone, cleanCode(f.code)))) return json({ error: "That code didn't match. Check the text and try again." }, 400);
      const taken = await seatsTaken();
      if ((taken[g.night] || 0) >= capPerNight()) return json({ error: "That night just filled up. Please pick the other night, or write to admin@blacktheatregirlmagic.com." }, 409);
      const [row] = await q(`/rest/v1/ms_guests?id=eq.${g.id}`, { method: "PATCH", body: { status: "going", phone_verified_at: new Date().toISOString() }, headers: { Prefer: "return=representation" } });
      await queueFor(row);
      await flushMsTexts({ guestId: row.id, budgetMs: 6000 }).catch((e) => console.error(e));
      return json({ done: true, night: nightOf(row.night)?.label || row.night, texts: textsOn() });
    }

    // Step 1: her details
    const name = oneLine(f.name).slice(0, 120);
    const email = cleanEmail(f.email);
    const night = nightOf(f.night);
    const phone = cleanPhone(f.phone);
    if (!name) return json({ error: "Please add your name." }, 400);
    if (!isEmail(email)) return json({ error: "Please add a working email address." }, 400);
    if (!night) return json({ error: "Please pick a night." }, 400);
    if (!phone) return json({ error: "Please enter a US mobile number, like 407 555 0123." }, 400);
    if (f.consent !== true) return json({ error: "Please tick the box to agree to the playtest texts. They're part of the show." }, 400);
    const taken = await seatsTaken();
    if ((taken[night.date] || 0) >= capPerNight()) return json({ error: "That night is full. Please pick the other night." }, 409);
    const dupe = await q(`/rest/v1/ms_guests?night=eq.${night.date}&phone=eq.${encodeURIComponent(phone)}&status=eq.going&select=id`);
    if (dupe.length) return json({ error: "You're already signed up for that night." }, 409);
    // A pending row from the last minute means she just asked for a code
    const recent = await q(`/rest/v1/ms_guests?phone=eq.${encodeURIComponent(phone)}&status=eq.pending&created_at=gte.${new Date(Date.now() - 60000).toISOString()}&select=id`);
    if (recent.length) return json({ error: "Please wait a minute before asking for another code." }, 429);

    const now = new Date().toISOString();
    const consent = { textsAt: now, textsText: CONSENT_TEXT, keepPosted: f.keepPosted === true };
    if (consent.keepPosted) { consent.keepPostedAt = now; consent.keepPostedText = KEEP_POSTED_TEXT; }
    // Clear her older unfinished tries so the night's unique index stays free
    await q(`/rest/v1/ms_guests?phone=eq.${encodeURIComponent(phone)}&night=eq.${night.date}&status=eq.pending`, { method: "PATCH", body: { status: "cancelled" } });

    if (!verifyOn()) {
      // Texting isn't switched on yet: keep her seat, no texts, phone unchecked
      await q(`/rest/v1/ms_guests`, { method: "POST", body: { night: night.date, name, email, phone, status: "going", consent, token: newToken() }, headers: { Prefer: "return=minimal" } });
      return json({ done: true, night: night.label, texts: false });
    }
    const [row] = await q(`/rest/v1/ms_guests`, { method: "POST", body: { night: night.date, name, email, phone, status: "pending", consent, token: newToken() }, headers: { Prefer: "return=representation" } });
    await sendCode(phone);
    return json({ pendingId: row.id });
  } catch (err) {
    console.error(err);
    return json({ error: "That didn't go through just now. Please try again in a minute." }, 503);
  }
};

export const config = { path: "/api/midnight-static/playtest" };
