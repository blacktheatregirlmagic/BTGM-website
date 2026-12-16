// Vendor interest form on /juneteenth/vendors: questions about the marketplace, and "email me when
// vendor applications open". Public; no sign-in.
// POST /api/vendor-interest  saves it (one row per email; sending again updates it), copies it to the team's
//                            Notion "Website inbox" as a Vendor reminder, emails the vendor a thank-you and
//                            admin@ a no-names alert.
// Nobody is emailed the application automatically: when applications open, the team copies the list
// from the app (Team tab, "Vendor interest") and marks it emailed.
import { json, sameSite, readBody } from "./_members.mjs";
import { notSetUp } from "./_team.mjs";
import {
  VENDOR_CATEGORIES, VENDOR_SECTIONS, short, long, cleanEmail, isEmail, cleanPhone, yes,
  oneByEmail, save, tooMany, copyVendorToNotion, vendorThanks, tryEmail, teamNote, alertEmail,
} from "./_signups.mjs";

const isUrlish = (s) => !s || /^(https?:\/\/)?[^\s]+\.[^\s]+$/i.test(s) || /^@[\w.]{2,30}$/.test(s);

export default async (req) => {
  if (req.method !== "POST") return json({ error: "Use POST" }, 405);
  if (!sameSite(req)) return json({ error: "Bad request" }, 400);
  try {
    const f = await readBody(req);
    if (short(f.website)) return json({ ok: true }); // spam trap

    const email = cleanEmail(f.email);
    const phone = cleanPhone(f.phone);
    const row = {
      name: short(f.name, 120),
      business: short(f.business, 160),
      email,
      phone: phone || null,
      section: VENDOR_SECTIONS.includes(short(f.section)) ? short(f.section) : null,
      category: VENDOR_CATEGORIES.includes(short(f.category)) ? short(f.category) : null,
      link: short(f.link, 300) || null,
      question: long(f.question, 1500) || null,
      notify: yes(f.notify),
    };
    const missing = [];
    if (!row.name) missing.push("your name");
    if (!row.business) missing.push("your business name");
    if (!isEmail(email)) missing.push("an email we can reach you at");
    if (missing.length) return json({ error: `Please add ${missing.join(", ")}.` }, 400);
    if (short(f.phone) && !phone) return json({ error: "Please check the phone number. We can only take US numbers for now." }, 400);
    if (!isUrlish(row.link || "")) return json({ error: "Please check the website or Instagram handle." }, 400);
    if (!row.notify && !row.question) return json({ error: "Tick the box to hear when applications open, or ask us a question." }, 400);

    let existing;
    try { existing = await oneByEmail("vendor_interest", email); } catch (err) {
      if (notSetUp(err)) return json({ error: "This form opens soon. Please check back in a few days." }, 503);
      throw err;
    }
    if (await tooMany("vendor_interest", existing)) return json({ error: "We just got this. Please wait a minute before sending it again." }, 429);
    // A new question reopens it for the team
    if (existing && row.question && row.question !== existing.question) row.status = "new";

    const saved = await save("vendor_interest", existing, row);
    const pageId = await copyVendorToNotion({ ...saved, ...row }, existing?.notion_page_id);
    if (pageId && pageId !== saved.notion_page_id) await save("vendor_interest", saved, { notion_page_id: pageId }).catch((e) => console.error(e));

    const origin = new URL(req.url).origin;
    await tryEmail(email, vendorThanks({ ...saved, ...row }, origin), alertEmail());
    await tryEmail(alertEmail(), teamNote(row.question ? "vendor question" : "vendor interest", origin));
    return json({ ok: true, updated: !!existing });
  } catch (err) {
    console.error(err);
    return json({ error: "That didn't go through just now. Please try again in a minute." }, 503);
  }
};

export const config = { path: "/api/vendor-interest" };
