// Her mobile number and her text settings.
// GET  /api/member/phone                          { verifyOn, textsOn, phone (last 4 only), verified, prefs, consentText }
// POST /api/member/phone { phone, consent }       texts a code to the number (consent must be true)
// POST /api/member/phone { code }                 checks the code; the number is saved and texts are on
// POST /api/member/phone { prefs: { on, postings, deadline, rsvp, event }, consent }   which texts she gets
// POST /api/member/phone { remove: true }         forgets the number; no more texts or texted sign-in
// The number is never shown back in full and never appears on her profile.
import { json, sameSite, readBody, signedIn, updateMember, listMembers } from "./_members.mjs";
import { verifyOn, textsOn, cleanPhone, cleanCode, maskPhone, sendCode, codeMatches, textPrefsOf, agreedToPostings, TEXT_KINDS, CONSENT_TEXT } from "./_texts.mjs";

const view = (m) => ({
  verifyOn: verifyOn(), textsOn: textsOn(), consentText: CONSENT_TEXT,
  phone: maskPhone(m.phone), verified: !!(m.phone && m.phone_verified_at),
  waitingFor: m.sms?.pending?.phone ? maskPhone(m.sms.pending.phone) : "",
  prefs: textPrefsOf(m),
});

export default async (req) => {
  if (req.method !== "GET" && !sameSite(req)) return json({ error: "Bad request" }, 400);
  let cookies = [];
  try {
    const s = await signedIn(req);
    if (!s) return json({ error: "Please sign in again." }, 401);
    const m = s.member;
    cookies = s.cookies;
    if (req.method === "GET") return json(view(m), 200, cookies);
    if (!verifyOn()) return json({ error: "Texts aren't switched on yet." }, 503, cookies);
    const f = await readBody(req);
    const sms = { ...(m.sms || {}) };

    if (f.remove) {
      delete sms.pending; sms.on = false;
      const row = await updateMember(m.id, { phone: null, phone_verified_at: null, sms });
      return json(view(row || { ...m, phone: null, phone_verified_at: null, sms }), 200, cookies);
    }

    if (f.prefs) {
      if (!m.phone || !m.phone_verified_at) return json({ error: "Add your mobile number first." }, 400, cookies);
      const p = f.prefs;
      if (p.on === true) {
        // Turning texts back on after a STOP, or with no consent on file, needs the box ticked again
        if ((!sms.consentAt || sms.optedOutAt) && f.consent !== true) return json({ error: "Please tick the box to agree to texts." }, 400, cookies);
        if (f.consent === true) { sms.consentAt = new Date().toISOString(); sms.consentText = CONSENT_TEXT; delete sms.optedOutAt; }
        // She agreed before postings were in the wording: this kind needs the box ticked
        if (p.postings === true && !agreedToPostings(sms)) return json({ error: "Please tick the box to agree to texts about new paid postings and Big Auditions." }, 400, cookies);
      }
      if (typeof p.on === "boolean") sms.on = p.on;
      for (const k of TEXT_KINDS) if (typeof p[k] === "boolean") sms[k] = p[k];
      const row = await updateMember(m.id, { sms });
      return json(view(row || { ...m, sms }), 200, cookies);
    }

    if (f.code !== undefined) {
      const pending = sms.pending;
      if (!pending?.phone || !pending.consentText || Date.now() - Date.parse(pending.at) > 10 * 60000) return json({ error: "That code has expired. Ask for a new one." }, 400, cookies);
      if (!(await codeMatches(pending.phone, cleanCode(f.code)))) return json({ error: "That code didn't match. Check the text and try again, or ask for a new one." }, 400, cookies);
      const taken = await listMembers(`phone=eq.${encodeURIComponent(pending.phone)}&id=neq.${m.id}&select=id`);
      if (taken.length) return json({ error: "That number is on another member's account. Email admin@blacktheatregirlmagic.com and we'll sort it out." }, 409, cookies);
      delete sms.pending;
      // She ticked the consent box when she asked for the code
      Object.assign(sms, { on: true, consentAt: pending.consentAt, consentText: pending.consentText });
      delete sms.optedOutAt;
      const row = await updateMember(m.id, { phone: pending.phone, phone_verified_at: new Date().toISOString(), sms });
      return json(view(row || m), 200, cookies);
    }

    const phone = cleanPhone(f.phone);
    if (!phone) return json({ error: "Please enter a US mobile number, like 407 555 0123." }, 400, cookies);
    if (f.consent !== true) return json({ error: "Please tick the box to agree to texts." }, 400, cookies);
    if (sms.pending?.at && Date.now() - Date.parse(sms.pending.at) < 60000) return json({ error: "Please wait a minute before asking for another code." }, 429, cookies);
    await sendCode(phone);
    sms.pending = { phone, at: new Date().toISOString(), consentAt: new Date().toISOString(), consentText: CONSENT_TEXT };
    const row = await updateMember(m.id, { sms });
    return json(view(row || { ...m, sms }), 200, cookies);
  } catch (err) {
    console.error(err);
    return json({ error: "That didn't go through just now. Please try again in a minute." }, 503, cookies);
  }
};

export const config = { path: "/api/member/phone" };
