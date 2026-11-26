// POST /api/opportunity-apply  { id, code, name, email, headshot, resume, reel, note, confirm }
// "Submit directly": a BTGM member sends her details and links to the casting contact for one posting.
// Members only: a signed-in member, or the member code while that is still switched on.
// BTGM emails the contact, marked as coming through BTGM. No files are stored, only links are passed along.
//
// Needs two Netlify environment variables, and stays switched off until both are set:
//   RESEND_API_KEY     key for the Resend email service
//   BTGM_FROM_EMAIL    the address submissions come from, e.g. "Black Theatre Girl Magic <submissions@blacktheatregirlmagic.com>"
import { notion, text, select, todayISO } from "./_notion.mjs";
import { json as reply, memberAccess } from "./_members.mjs";

const isEmail = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
const isUrl = (s) => { try { return ["http:", "https:"].includes(new URL(s).protocol); } catch { return false; } };
const oneLine = (s) => String(s || "").replace(/[\r\n]+/g, " ").trim();

export const submissionsOn = () => !!(process.env.RESEND_API_KEY && process.env.BTGM_FROM_EMAIL);

export function buildEmail(posting, m) {
  const lines = [
    "Hello,",
    "",
    `${m.name} is submitting for "${posting.title}" through Black Theatre Girl Magic (BTGM).`,
    "",
    `Name: ${m.name}`,
    `Email: ${m.email}`,
  ];
  if (m.headshot) lines.push(`Headshot: ${m.headshot}`);
  if (m.resume) lines.push(`Resume: ${m.resume}`);
  if (m.reel) lines.push(`Reel or self-tape: ${m.reel}`);
  if (m.note) lines.push("", `A note from ${m.name}:`, m.note);
  lines.push(
    "",
    `Reply to this email to reach ${m.name} directly.`,
    "",
    "Black Theatre Girl Magic is a network for Black and Brown women in the performing arts.",
    "https://blacktheatregirlmagic.com"
  );
  return {
    subject: `Submission via Black Theatre Girl Magic: ${posting.title}`.slice(0, 200),
    text: lines.join("\n"),
  };
}

export default async (req) => {
  if (req.method !== "POST") return reply({ error: "Use POST" }, 405);
  let f;
  try {
    f = await req.json();
  } catch {
    return reply({ error: "Bad request" }, 400);
  }
  if (!f || typeof f !== "object") return reply({ error: "Bad request" }, 400);
  const access = await memberAccess(req, f.code);
  if (!access.ok) return reply({ error: access.error }, 401);
  // Every answer from here on carries the member's renewed sign-in, if it was renewed
  const json = (data, status = 200) => reply(data, status, access.cookies);
  if (!submissionsOn()) return json({ error: "Direct submissions aren't switched on yet." }, 503);

  // Spam trap: real people never fill this hidden field
  if (oneLine(f.website)) return json({ ok: true });

  const m = {
    name: oneLine(f.name).slice(0, 120),
    email: oneLine(f.email).slice(0, 200),
    headshot: oneLine(f.headshot).slice(0, 500),
    resume: oneLine(f.resume).slice(0, 500),
    reel: oneLine(f.reel).slice(0, 500),
    note: String(f.note || "").trim().slice(0, 1200),
  };
  const errors = [];
  if (!m.name) errors.push("your name");
  if (!isEmail(m.email)) errors.push("a valid email");
  if (!m.headshot && !m.resume && !m.reel) errors.push("at least one link to your materials");
  for (const [k, label] of [["headshot", "headshot"], ["resume", "resume"], ["reel", "reel"]]) {
    if (m[k] && !isUrl(m[k])) errors.push(`a full ${label} link starting with https://`);
  }
  if (errors.length) return json({ error: `Please add ${errors.join(", ")}.` }, 400);
  if (f.confirm !== true) {
    return json({ error: "Please tick the box to confirm your materials are for casting purposes and safe to open." }, 400);
  }

  const id = String(f.id || "").replace(/[^a-f0-9-]/gi, "");
  if (!id) return json({ error: "Missing posting" }, 400);

  let posting;
  try {
    const page = await notion(`pages/${id}`);
    const p = page.properties || {};
    const deadline = p["Deadline"]?.date?.start || "";
    posting = {
      title: oneLine(text(p["Title"])),
      approved: select(p["Status"]) === "Approved",
      open: !deadline || deadline >= todayISO(),
      accepts: !!p["Accept BTGM submissions"]?.checkbox,
      to: p["Submissions email"]?.email || "",
      count: p["BTGM submissions"]?.number || 0,
    };
  } catch (err) {
    console.error(err);
    return json({ error: "Couldn't load that posting. Try again soon." }, 503);
  }
  if (!posting.approved || !posting.open) return json({ error: "Posting not found" }, 404);
  if (!posting.accepts || !isEmail(posting.to)) {
    return json({ error: "This posting doesn't take direct submissions. Use the how to apply details." }, 400);
  }

  const mail = buildEmail(posting, m);
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: process.env.BTGM_FROM_EMAIL,
        to: [posting.to],
        reply_to: m.email,
        subject: mail.subject,
        text: mail.text,
      }),
    });
    if (!res.ok) throw new Error(`Email ${res.status}: ${await res.text().catch(() => "")}`);
  } catch (err) {
    console.error(err);
    return json({ error: "We couldn't send your submission. Please try again, or use the how to apply details." }, 502);
  }

  // The email went out. Keep a record on the posting in Notion; a failure here must not fail the submission.
  try {
    await notion(`pages/${id}`, "PATCH", { properties: { "BTGM submissions": { number: posting.count + 1 } } });
    const when = new Date().toLocaleString("en-US", { timeZone: "America/New_York", dateStyle: "medium", timeStyle: "short" });
    const how = access.member ? `signed in as ${access.member.email}` : "used the member code";
    const record = [`Submission sent ${when}: ${m.name} <${m.email}> (${how})`, m.headshot, m.resume, m.reel].filter(Boolean).join(" | ");
    await notion(`blocks/${id}/children`, "PATCH", {
      children: [{ object: "block", type: "paragraph", paragraph: { rich_text: [{ type: "text", text: { content: record.slice(0, 1900) } }] } }],
    });
  } catch (err) {
    console.error(err);
  }
  return json({ ok: true });
};

export const config = { path: "/api/opportunity-apply" };
