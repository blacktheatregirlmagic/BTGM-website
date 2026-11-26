// POST /api/opportunity-submit
// Anyone can submit a posting. It lands in Notion as "Pending" and goes live only when BTGM approves it.
//
// BTGM posting rules enforced here (the form checks them too, but this is the one that counts):
//   - a posting sent in through the form states pay: Paid, Stipend or Unpaid, with the amount
//     (calls BTGM shares itself can go up without pay; the board badges them while BTGM asks)
//   - Paid and Stipend postings give the amount or a range
//   - Unpaid is only for community theatre and independent projects;
//     a theatre company or business may not post unpaid work
import { notion, settings, richText, json } from "./_notion.mjs";

const TYPES = ["Audition", "Submission", "Gig", "Job", "Other"];
const PAY = ["Paid", "Stipend", "Unpaid"];
const POSTERS = ["Theatre company or business", "Community theatre", "Independent project"];
const UNPAID_OK = ["Community theatre", "Independent project"];
const MATERIALS = ["Headshot", "Resume", "Self-tape", "Reel or links", "Cover letter", "Portfolio"];
const CONTRACTS = ["Union", "Non-union", "Both"];
const isEmail = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s);
const isUrl = (s) => { try { return ["http:", "https:"].includes(new URL(s).protocol); } catch { return false; } };

export default async (req) => {
  if (req.method !== "POST") return json({ error: "Use POST" }, 405);
  let f;
  try {
    f = await req.json();
  } catch {
    return json({ error: "Bad request" }, 400);
  }
  if (!f || typeof f !== "object") return json({ error: "Bad request" }, 400);
  const v = (k) => String(f[k] || "").trim();

  // Spam trap: real people never fill this hidden field
  if (v("website")) return json({ ok: true });

  const pay = v("compensation");
  const poster = v("postingAs");

  // Rule checks that get their own plain message
  if (pay === "Unpaid" && POSTERS.includes(poster) && !UNPAID_OK.includes(poster)) {
    return json({ error: "Theatre companies and businesses can't post unpaid work on BTGM. Please list the pay or stipend." }, 400);
  }

  const errors = [];
  if (!v("title")) errors.push("a title");
  if (!TYPES.includes(v("type"))) errors.push("a type");
  if (!POSTERS.includes(poster)) errors.push("who is posting");
  if (!PAY.includes(pay)) errors.push("how this pays");
  if ((pay === "Paid" || pay === "Stipend") && !/\d/.test(v("payDetails"))) errors.push("the pay amount or range");
  if (!v("description")) errors.push("a description");
  if (!v("howToApply") && !v("link")) errors.push("how to apply or a link");
  if (!v("submittedBy")) errors.push("your name");
  if (!isEmail(v("submitterEmail"))) errors.push("a valid email");
  if (v("deadline") && !isDate(v("deadline"))) errors.push("a valid deadline");
  if (v("link") && !isUrl(v("link"))) errors.push("a full link starting with https://");
  if (v("orgWebsite") && !isUrl(v("orgWebsite"))) errors.push("a full organization website starting with https://");
  const acceptSubmissions = f.acceptSubmissions === true || f.acceptSubmissions === "true";
  if (acceptSubmissions && !isEmail(v("submissionsEmail"))) errors.push("the email where member submissions should go");
  if (errors.length) return json({ error: `Please add ${errors.join(", ")}.` }, 400);

  const materials = (Array.isArray(f.materials) ? f.materials : [])
    .map((m) => String(m).trim())
    .filter((m, i, a) => MATERIALS.includes(m) && a.indexOf(m) === i);

  try {
    const { db } = settings();
    const props = {
      Title: { title: richText(v("title"), 200) },
      Status: { select: { name: "Pending" } },
      Type: { select: { name: v("type") } },
      "Posting as": { select: { name: poster } },
      Organization: { rich_text: richText(v("organization"), 200) },
      Location: { rich_text: richText(v("location"), 200) },
      Compensation: { select: { name: pay } },
      "Pay details": { rich_text: richText(v("payDetails"), 300) },
      "Event dates": { rich_text: richText(v("eventDates"), 300) },
      Description: { rich_text: richText(v("description"), 1900) },
      "How to apply": { rich_text: richText(v("howToApply"), 1900) },
      Materials: { multi_select: materials.map((name) => ({ name })) },
      "Verified request": { checkbox: f.verifiedRequest === true || f.verifiedRequest === "true" },
      "Submitted by": { rich_text: richText(v("submittedBy"), 200) },
      "Submitter email": { email: v("submitterEmail").slice(0, 200) },
    };
    if (acceptSubmissions) {
      props["Accept BTGM submissions"] = { checkbox: true };
      props["Submissions email"] = { email: v("submissionsEmail").slice(0, 200) };
    }
    if (CONTRACTS.includes(v("contract"))) props.Contract = { select: { name: v("contract") } };
    if (v("deadline")) props.Deadline = { date: { start: v("deadline") } };
    if (v("link")) props.Link = { url: v("link").slice(0, 1000) };
    if (v("orgWebsite")) props["Organization website"] = { url: v("orgWebsite").slice(0, 1000) };
    await notion("pages", "POST", { parent: { database_id: db }, properties: props });
    return json({ ok: true });
  } catch (err) {
    console.error(err);
    return json({ error: "We couldn't save your posting. Please try again, or email blacktheatregirlmagic@gmail.com." }, 503);
  }
};

export const config = { path: "/api/opportunity-submit" };
