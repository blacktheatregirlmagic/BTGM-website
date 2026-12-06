// POST /api/opportunity-submit
// Anyone can submit a posting. It lands in Notion as "Pending" and goes live only when BTGM approves it.
//
// BTGM posting rules enforced here (the form checks them too, but this is the one that counts):
//   - a posting sent in through the form states pay: Paid, Stipend or Unpaid, with the amount
//     (calls BTGM shares itself can go up without pay; the board badges them while BTGM asks)
//   - Paid and Stipend postings give the amount or a range
//   - Unpaid is only for community theatre and independent projects;
//     a theatre company or business may not post unpaid work
//   - every posting says Union, Non-union or Both, and names the agreement when a union is involved
//   - every posting names at least one field of work and at least one region
//   - Commercial and Modeling postings come from verified casting agencies only: they need a named
//     business with a website, a promise that nothing is charged, and they never show on the board
//     until BTGM ticks Verified (that last part is enforced in opportunities.mjs)
import { randomBytes } from "node:crypto";
import { notion, settings, richText, json } from "./_notion.mjs";
import { sendEmail, sb } from "./_members.mjs";
import { teamAlert } from "./_notify.mjs";

const TYPES = ["Audition", "Submission", "Gig", "Job", "Other"];
const PAY = ["Paid", "Stipend", "Unpaid"];
const POSTERS = ["Theatre company or business", "Community theatre", "Independent project"];
const UNPAID_OK = ["Community theatre", "Independent project"];
const MATERIALS = ["Headshot", "Resume", "Self-tape", "Reel or links", "Cover letter", "Portfolio"];
const CONTRACTS = ["Union", "Non-union", "Both"];
const AGREEMENTS = ["AEA", "SAG-AFTRA", "AGMA", "AGVA", "AFM", "Other"];
export const FIELDS = ["Theatre", "Industrial Theatre", "Film", "Television", "Voice Over", "Dance", "Music", "Live Entertainment", "Commercial", "Modeling"];
export const GATED_FIELDS = ["Commercial", "Modeling"];
// Entertainment regions, US markets plus touring, cruise and remote work. A posting can be in more than one.
export const REGIONS = ["Northeast", "Mid-Atlantic", "Southeast", "Florida", "Midwest", "Southwest and Texas", "West Coast", "Mountain and Pacific Northwest", "National tour", "Cruise and international", "Remote"];
const pick = (value, allowed) =>
  (Array.isArray(value) ? value : []).map((x) => String(x).trim()).filter((x, i, a) => allowed.includes(x) && a.indexOf(x) === i);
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

  const contract = v("contract");
  const agreements = contract === "Union" || contract === "Both" ? pick(f.agreements, AGREEMENTS) : [];
  const fields = pick(f.fields, FIELDS);
  const regions = pick(f.regions, REGIONS);
  const gated = fields.some((x) => GATED_FIELDS.includes(x));
  if (gated && f.noFees !== true && f.noFees !== "true") {
    return json({ error: "BTGM only shares Commercial and Modeling work that is free for artists. Please confirm there are no fees, or remove those fields." }, 400);
  }

  const errors = [];
  if (!v("title")) errors.push("a title");
  if (!TYPES.includes(v("type"))) errors.push("a type");
  if (!POSTERS.includes(poster)) errors.push("who is posting");
  if (!PAY.includes(pay)) errors.push("how this pays");
  if ((pay === "Paid" || pay === "Stipend") && !/\d/.test(v("payDetails"))) errors.push("the pay amount or range");
  if (!CONTRACTS.includes(contract)) errors.push("whether this is union, non-union or both");
  else if (contract !== "Non-union" && !agreements.length) errors.push("which union agreement applies");
  if (agreements.includes("Other") && !v("otherAgreement")) errors.push("the name of the other agreement");
  if (!fields.length) errors.push("at least one field of work");
  if (!regions.length) errors.push("at least one region");
  if (gated && !v("organization")) errors.push("your agency or business name");
  if (gated && !isUrl(v("orgWebsite"))) errors.push("your agency website");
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

  const posterKey = randomBytes(16).toString("hex");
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
      // A Commercial or Modeling posting always asks for verification, because it cannot go up without it
      "Verified request": { checkbox: gated || f.verifiedRequest === true || f.verifiedRequest === "true" },
      Contract: { select: { name: contract } },
      "Union agreement": { multi_select: agreements.map((name) => ({ name })) },
      "Other agreement": { rich_text: richText(agreements.includes("Other") ? v("otherAgreement") : "", 200) },
      "Field of work": { multi_select: fields.map((name) => ({ name })) },
      Region: { multi_select: regions.map((name) => ({ name })) },
      "No fees confirmed": { checkbox: gated },
      "Submitted by": { rich_text: richText(v("submittedBy"), 200) },
      "Submitter email": { email: v("submitterEmail").slice(0, 200) },
      // Makes the poster's private link work. Never sent to the board.
      "Poster key": { rich_text: richText(posterKey, 64) },
    };
    if (acceptSubmissions) {
      props["Accept BTGM submissions"] = { checkbox: true };
      props["Submissions email"] = { email: v("submissionsEmail").slice(0, 200) };
    }
    if (v("deadline")) props.Deadline = { date: { start: v("deadline") } };
    if (v("link")) props.Link = { url: v("link").slice(0, 1000) };
    if (v("orgWebsite")) props["Organization website"] = { url: v("orgWebsite").slice(0, 1000) };
    const made = await notion("pages", "POST", { parent: { database_id: db }, properties: props });
    // Team alert right away, and marked as seen so the 15-minute alert job doesn't send a second one
    if (made?.id) {
      await teamAlert(`New posting to review: ${v("title").replace(/[\r\n]+/g, " ").slice(0, 120)}`, "https://app.notion.com/p/418afbf0688581018c4eef62c73cca89");
      await sb(`/rest/v1/community_seen`, { method: "POST", body: { id: `pending-${made.id}`, state: {} }, headers: { Prefer: "resolution=ignore-duplicates,return=minimal" } }).catch(() => {});
    }
    // The poster cannot see the members' board, so she gets a private link to her own posting.
    // A failed email must not fail the posting.
    let emailed = false;
    if (made?.id && process.env.RESEND_API_KEY && process.env.BTGM_FROM_EMAIL) {
      try {
        const title = v("title").replace(/[\r\n]+/g, " ").slice(0, 150);
        const first = v("submittedBy").split(/\s+/)[0];
        const link = `${new URL(req.url).origin}/opportunities/posting?p=${made.id.replace(/-/g, "")}&k=${posterKey}`;
        await sendEmail(v("submitterEmail"), `We received your posting: ${title}`.slice(0, 200), [
          first ? `Hello ${first},` : "Hello,", "",
          `Thank you for sharing "${title}" with Black Theatre Girl Magic. BTGM reads every posting before it goes up, and we will email you again when yours is live.`, "",
          "The full board is for BTGM members. You can see your own posting exactly as members will, and check where it stands, at this private link:",
          link, "",
          "Use the same link to send us a correction at any time. Please keep it to yourself, because anyone with the link can see your posting.", "",
          "Black Theatre Girl Magic", "A network for Black and Brown women in the performing arts",
        ].join("\n"));
        emailed = true;
      } catch (err) {
        console.error(err);
      }
    }
    return json({ ok: true, emailed });
  } catch (err) {
    console.error(err);
    return json({ error: "We couldn't save your posting. Please try again, or email blacktheatregirlmagic@gmail.com." }, 503);
  }
};

export const config = { path: "/api/opportunity-submit" };
