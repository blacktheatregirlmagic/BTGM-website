// Build Your Own Table show pages, open to anyone.
// GET  /api/table/show?s=slug                                   the show's public details (never the contact's email)
// POST /api/table/show { s, name, email, message, website }     contact form: emailed to the show's named contact,
//      with Reply-To set to the sender so the contact answers her directly. BTGM is skipped unless the team set a copy-to address.
//      "website" is a hidden field that people never fill in; a form that fills it is treated as spam and dropped quietly.
import { json, sameSite, readBody, isEmail, cleanEmail, oneLine, sendEmail } from "./_members.mjs";
import { q, clean } from "./_community.mjs";
import { notSetUp } from "./_team.mjs";
import { publicShow } from "./_table.mjs";

const PER_SHOW_PER_DAY = 40;
const PER_SENDER_PER_DAY = 3;
const slugOf = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 80);

async function findShow(slug) {
  if (!slug) return null;
  const [show] = await q(`/rest/v1/table_shows?slug=eq.${encodeURIComponent(slug)}&status=neq.hidden&select=*`);
  return show || null;
}

export default async (req) => {
  try {
    if (req.method === "GET") {
      const show = await findShow(slugOf(new URL(req.url).searchParams.get("s")));
      if (!show) return json({ error: "We couldn't find that show." }, 404);
      return json({ show: publicShow(show) });
    }
    if (req.method !== "POST") return json({ error: "Use GET or POST" }, 405);
    if (!sameSite(req)) return json({ error: "Bad request" }, 400);
    const f = await readBody(req);
    if (f.website) return json({ ok: true }); // the hidden field: spam
    const show = await findShow(slugOf(f.s));
    if (!show) return json({ error: "We couldn't find that show." }, 404);
    if (show.status !== "live") return json({ error: "This show has closed, so its contact form is off." }, 409);
    const name = oneLine(clean(f.name, 100));
    const email = cleanEmail(f.email);
    const message = clean(f.message, 2000);
    if (!name) return json({ error: "Add your name." }, 400);
    if (!isEmail(email)) return json({ error: "Add an email the show can reply to." }, 400);
    if (message.length < 10) return json({ error: "Write a little more so they know what you need." }, 400);

    const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
    const recent = await q(`/rest/v1/table_messages?show_id=eq.${show.id}&created_at=gte.${since}&select=from_email`);
    if (recent.length >= PER_SHOW_PER_DAY) return json({ error: "This show has had a lot of messages today. Please try again tomorrow." }, 429);
    if (recent.filter((r) => r.from_email === email).length >= PER_SENDER_PER_DAY) return json({ error: "You've sent this show a few messages today already. They'll reply to your email." }, 429);

    const [log] = await q(`/rest/v1/table_messages`, { method: "POST", body: { show_id: show.id, from_email: email }, headers: { Prefer: "return=representation" } });
    const subject = `Message about ${show.title.slice(0, 80)} (from your BTGM show page)`;
    const text = [
      `${name} wrote to you through the ${show.title} page on blacktheatregirlmagic.com.`,
      "Reply to this email to answer them directly.",
      "",
      message,
      "",
      `From: ${name} <${email}>`,
      "",
      "Black Theatre Girl Magic hosts this page through its Build Your Own Table program. BTGM keeps a note that a message was sent, not the message itself.",
    ].join("\n");
    await sendEmail(show.contact_email, subject, text, email);
    if (show.cc_email && show.cc_email !== show.contact_email) await sendEmail(show.cc_email, `Copy: ${subject}`, text, email).catch((e) => console.error("show cc", e));
    await q(`/rest/v1/table_messages?id=eq.${log.id}`, { method: "PATCH", body: { delivered: true }, headers: { Prefer: "return=minimal" } }).catch(() => {});
    return json({ ok: true });
  } catch (err) {
    if (notSetUp(err)) return json({ error: "Show pages aren't switched on yet." }, 503);
    console.error(err);
    return json({ error: "That didn't go through. Please try again in a minute." }, 503);
  }
};

export const config = { path: "/api/table/show" };
