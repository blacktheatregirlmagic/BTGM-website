// POST /api/registry-report
// The confidential report form on /registry/report ("Had a bad experience with someone in our registry?").
//
// Privacy: the report is emailed to one private address and nothing else happens to it.
// It is NOT a Netlify form (those show in the Netlify dashboard and email admin@ for every form),
// and nothing is saved in Supabase, Notion or the function log. The reporter does not have to sign in,
// and her name and contact are optional.
//
// Netlify environment variables:
//   BTGM_SAFETY_EMAIL   the private inbox that gets reports (only Mandi Jo and the board should read it)
//   RESEND_API_KEY, BTGM_FROM_EMAIL   already set for the site's other emails
import { json, readBody, sameSite, isEmail, oneLine, sendEmail } from "./_members.mjs";

const SERVICES = [
  "Headshot photographer", "Natural hair and wig stylist", "Makeup artist", "Voice teacher", "Audition coach",
  "Dance teacher or studio", "Demo producer or reel editor", "Therapist or counselor",
  "Money help (financial planner, CPA, tax preparer)", "Entertainment lawyer", "Modeling coach", "Other",
];
const KINDS = [
  "Safety concern", "Harassment", "Something sexual", "Pressure to pay upfront",
  "Didn't deliver what was paid for", "Disrespect or discrimination", "Other",
];
const SERIOUS = ["Safety concern", "Harassment", "Something sexual", "Pressure to pay upfront"];
const clip = (s, n) => String(s || "").trim().slice(0, n);

export default async (req) => {
  if (req.method !== "POST") return json({ error: "Use POST" }, 405);
  if (!sameSite(req)) return json({ error: "Bad request" }, 400);
  const f = await readBody(req);
  if (f.website) return json({ ok: true }); // spam trap

  const to = String(process.env.BTGM_SAFETY_EMAIL || "").trim();
  if (!isEmail(to) || !process.env.RESEND_API_KEY || !process.env.BTGM_FROM_EMAIL) {
    return json({ error: "This form isn't switched on yet. Please email admin@blacktheatregirlmagic.com." }, 503);
  }

  const r = {
    about: oneLine(f.about).slice(0, 200),
    service: SERVICES.includes(f.service) ? f.service : "",
    when: oneLine(f.when).slice(0, 100),
    what: clip(f.what, 6000),
    kinds: (Array.isArray(f.kinds) ? f.kinds : []).filter((k, i, a) => KINDS.includes(k) && a.indexOf(k) === i),
    followup: f.followup === "Yes" ? "Yes" : "No",
    name: oneLine(f.name).slice(0, 120),
    contact: oneLine(f.contact).slice(0, 200),
  };
  const missing = [];
  if (r.about.length < 2) missing.push("who this is about");
  if (r.what.length < 5) missing.push("what happened");
  if (r.followup === "Yes" && !r.contact) missing.push("your email or phone, so we can follow up");
  if (missing.length) return json({ error: `Please add ${missing.join(" and ")}.` }, 400);

  const serious = r.kinds.some((k) => SERIOUS.includes(k));
  const subject = `${serious ? "[SERIOUS] " : ""}Confidential registry report: ${r.about}`;
  const text = [
    "A confidential report came in through blacktheatregirlmagic.com/registry/report.",
    "Only Mandi Jo and the board should read this. Don't forward it, and never tell the person reported who sent it.",
    "",
    `About: ${r.about}`,
    `Service: ${r.service || "(not given)"}`,
    `When: ${r.when || "(not given)"}`,
    `What fits: ${r.kinds.length ? r.kinds.join(", ") : "(none ticked)"}`,
    "",
    "What happened:",
    r.what,
    "",
    `Follow up with her: ${r.followup}`,
    `Name: ${r.name || "(not given)"}`,
    `Email or phone: ${r.contact || "(not given)"}`,
    "",
    "Handling: one report = note it, follow up if she wants, watch quietly.",
    "A pattern, or one serious report (safety, harassment, anything sexual, upfront-payment pressure) = pause the listing during board review.",
    "Removals are never announced or explained publicly.",
  ].join("\n");

  try {
    const replyTo = isEmail(r.contact) ? r.contact : undefined;
    await sendEmail(to, subject, text, replyTo);
  } catch {
    console.error("registry-report: email failed"); // no report content in the log
    return json({ error: "That did not go through. Please try again in a moment, or email admin@blacktheatregirlmagic.com." }, 502);
  }
  return json({ ok: true });
};

export const config = { path: "/api/registry-report" };
