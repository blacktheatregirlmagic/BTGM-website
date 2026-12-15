// Volunteer sign-up, shared by the website (/volunteer) and the member app (same page, signed in).
// GET  /api/volunteer   { open, signedIn, name, email, mine, choices }   mine = her saved answers, only when signed in
// POST /api/volunteer   saves her answers (one row per email; signing up again updates it), copies June 19
//                       sign-ups to the team's Notion roster, emails her a thank-you and admin@ a no-names alert.
// A signed-in member signs up as herself: her name and email come from her account, not the form.
import { json, sameSite, readBody, signedIn } from "./_members.mjs";
import { notSetUp } from "./_team.mjs";
import {
  EVENT, EVENT_ROLES, EVENT_SHIFTS, YEAR_ROUND, TEXT_CONSENT, PRIVACY_NOTE,
  short, long, pick, cleanEmail, isEmail, cleanPhone, prettyPhone, yes,
  oneByEmail, save, tooMany, copyVolunteerToNotion, volunteerThanks, tryEmail, teamNote, alertEmail,
} from "./_signups.mjs";

const choices = { event: EVENT, roles: EVENT_ROLES, shifts: EVENT_SHIFTS, yearRound: YEAR_ROUND, textConsent: TEXT_CONSENT, privacy: PRIVACY_NOTE };

export const mine = (v) => v && {
  name: v.name, email: v.email, phone: prettyPhone(v.phone), region: v.region || "", availability: v.availability || "",
  experience: v.experience || "", accommodations: v.accommodations || "", eventRoles: v.event_roles || [],
  eventShifts: v.event_shifts || [], yearRound: v.year_round || [], otherHelp: v.other_help || "",
  texts: !!v.texts?.on, updatedAt: v.updated_at,
};

async function tableOpen() {
  try { await oneByEmail("volunteers", "nobody@example.invalid"); return true; } catch (err) { if (notSetUp(err)) return false; throw err; }
}

export default async (req) => {
  let cookies = [];
  try {
    const s = await signedIn(req).catch(() => null);
    if (s) cookies = s.cookies;
    const me = s?.member || null;

    if (req.method === "GET") {
      const open = await tableOpen();
      const row = open && me ? await oneByEmail("volunteers", me.email) : null;
      return json({ open, signedIn: !!me, name: me?.name || "", email: me?.email || "", mine: mine(row), choices }, 200, cookies);
    }
    if (req.method !== "POST") return json({ error: "Use GET or POST" }, 405, cookies);
    if (!sameSite(req)) return json({ error: "Bad request" }, 400, cookies);

    const f = await readBody(req);
    if (short(f.website)) return json({ ok: true }, 200, cookies); // spam trap: people never fill this hidden field

    const email = me ? me.email : cleanEmail(f.email);
    const name = short(f.name, 120) || me?.name || "";
    const phone = cleanPhone(f.phone);
    const wantsTexts = yes(f.texts);
    const row = {
      name, email,
      phone: phone || null,
      member_id: me?.id || null,
      source: me ? "app" : "website",
      region: short(f.region, 120) || null,
      availability: long(f.availability, 500) || null,
      experience: long(f.experience, 1000) || null,
      accommodations: long(f.accommodations, 500) || null,
      event_roles: pick(f.eventRoles, EVENT_ROLES),
      event_shifts: pick(f.eventShifts, EVENT_SHIFTS),
      year_round: pick(f.yearRound, YEAR_ROUND),
      other_help: long(f.otherHelp, 500) || null,
      adult: yes(f.adult),
    };

    const missing = [];
    if (!name) missing.push("your name");
    if (!isEmail(email)) missing.push("an email we can reach you at");
    if (missing.length) return json({ error: `Please add ${missing.join(" and ")}.` }, 400, cookies);
    if (short(f.phone) && !phone) return json({ error: "Please check the phone number. We can only take US numbers for now." }, 400, cookies);
    if (!row.adult) return json({ error: "For now, BTGM volunteers need to be 18 or older. Thank you for wanting to help, and please ask a parent or guardian to reach out to us." }, 400, cookies);
    if (!row.event_roles.length && !row.event_shifts.length && !row.year_round.length && !row.other_help) {
      return json({ error: "Pick at least one way you'd like to help." }, 400, cookies);
    }
    if (wantsTexts && !phone) return json({ error: "Add a mobile number if you'd like texts about your shifts, or untick the text box." }, 400, cookies);

    let existing;
    try { existing = await oneByEmail("volunteers", email); } catch (err) {
      if (notSetUp(err)) return json({ error: "Volunteer sign-ups open soon. Please check back in a few days." }, 503, cookies);
      throw err;
    }
    if (await tooMany("volunteers", existing)) return json({ error: "We just got this. Please wait a minute before sending it again." }, 429, cookies);

    // Her consent to shift texts, with the exact words she agreed to. Unticking turns texts off.
    row.texts = wantsTexts ? { on: true, at: new Date().toISOString(), text: TEXT_CONSENT } : existing?.texts?.on ? { on: false, offAt: new Date().toISOString() } : {};
    // On the public form her earlier answers aren't shown, so a blank optional box keeps what she gave before.
    // (In the app the form is filled in with her answers, so there a blank box means she cleared it.)
    if (existing && !me) for (const k of ["phone", "region", "availability", "experience", "accommodations", "other_help"]) if (!row[k]) delete row[k];
    if (!wantsTexts && existing && !me && existing.texts?.on) row.texts = existing.texts; // not ticking it there isn't taking consent back
    // Signing up again after "not now" puts her back on the team's new list
    if (existing?.status === "not_now") row.status = "new";

    const saved = await save("volunteers", existing, row);
    const pageId = await copyVolunteerToNotion({ ...saved, ...row });
    if (pageId && pageId !== saved.notion_page_id) await save("volunteers", saved, { notion_page_id: pageId }).catch((e) => console.error(e));

    const origin = new URL(req.url).origin;
    await tryEmail(email, volunteerThanks({ ...saved, ...row }, origin), alertEmail());
    await tryEmail(alertEmail(), teamNote("volunteer sign-up", origin));

    return json({ ok: true, updated: !!existing, mine: mine({ ...saved, ...row }) }, 200, cookies);
  } catch (err) {
    console.error(err);
    return json({ error: "That didn't go through just now. Please try again in a minute." }, 503, cookies);
  }
};

export const config = { path: "/api/volunteer" };
