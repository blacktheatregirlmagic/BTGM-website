// POST /api/opportunity-correction  { id, wrong, right, source, name, email, role }
// Anyone can tell BTGM that a posting has something wrong: a member, or the company itself.
// Nothing on the posting changes here. The correction is saved on the posting in Notion for
// the BTGM team to check, in "Correction notes", and "Open corrections" goes up by one.
//
// One thing does show on the board while BTGM checks: the Details pending badge. A signed-in
// member's correction switches it on straight away. A correction from anyone else waits until
// the team marks it as being checked, so a stranger cannot put a badge on a posting.
// A correction sent from the poster's own private link is trusted the same way as a member's.
//
// "Link doesn't work?" (kind: "link", signed-in members only) goes into the same corrections review,
// marked as a broken link, but it does not switch on Details pending: a dead link alone shouldn't
// change how a posting looks until the team has checked it.
//
// Optional setting: BTGM_TEAM_EMAIL. When set, the team gets an email for each correction.
import { notion, text, select, richText, todayISO } from "./_notion.mjs";
import { json, readBody, sameSite, isEmail, oneLine, configured, signedIn, sendEmail } from "./_members.mjs";
import { teamAlert } from "./_notify.mjs";
import { keyMatches } from "./opportunity-poster.mjs";

const ROLES = { member: "BTGM member", company: "with the company", other: "someone else" };
const MAX_OPEN = 5;
const clip = (s, n) => String(s || "").trim().slice(0, n);

export default async (req) => {
  if (req.method !== "POST") return json({ error: "Use POST" }, 405);
  if (!sameSite(req)) return json({ error: "Bad request" }, 400);
  const f = await readBody(req);
  if (f.website) return json({ ok: true }); // spam trap

  let member = null, cookies = [];
  if (configured() && /btgm_(at|rt)=/.test(req.headers.get("cookie") || "")) {
    try {
      const s = await signedIn(req);
      if (s) ({ member, cookies } = s);
    } catch (err) {
      console.error(err);
    }
  }
  const reply = (data, status = 200) => json(data, status, cookies);
  const brokenLink = f.kind === "link";
  if (brokenLink) {
    if (!member) return reply({ error: "Please sign in to report a broken link." }, 401);
    f.wrong = `Broken link. ${clip(f.note || f.wrong, 300) || "The application or info link doesn't open."}`;
    f.right = "Needs checking";
    f.source = "Member tried the link";
  }

  const c = {
    wrong: clip(f.wrong, 400),
    right: clip(f.right, 400),
    source: clip(f.source, 300),
    name: member ? member.name || oneLine(f.name).slice(0, 120) : oneLine(f.name).slice(0, 120),
    email: member ? member.email : oneLine(f.email).slice(0, 200).toLowerCase(),
  };
  const id = String(f.id || "").replace(/[^a-f0-9-]/gi, "");
  if (!id) return reply({ error: "Missing posting" }, 400);

  try {
    const page = await notion(`pages/${id}`);
    const p = page.properties || {};
    // The poster, proven by her private link. She may correct her posting before it is live too.
    const poster = !member && !!f.key && keyMatches(f.key, text(p["Poster key"]));
    if (poster) {
      c.name = c.name || oneLine(text(p["Submitted by"])).slice(0, 120) || "The poster";
      c.email = isEmail(c.email) ? c.email : p["Submitter email"]?.email || "";
    }
    const missing = [];
    if (c.wrong.length < 5) missing.push("what is wrong");
    if (c.right.length < 3) missing.push("the right information");
    if (c.source.length < 3 && !poster) missing.push("where that comes from");
    if (!c.name) missing.push("your name");
    if (!isEmail(c.email)) missing.push("a valid email");
    if (missing.length) return reply({ error: `Please add ${missing.join(", ")}.` }, 400);
    const status = select(p["Status"]);
    if (status !== "Approved" && !(poster && status === "Pending")) return reply({ error: "Posting not found" }, 404);
    const open = p["Open corrections"]?.number || 0;
    if (open >= MAX_OPEN) {
      return reply({ error: "BTGM is already checking several corrections on this posting. Thank you. Please try again in a few days." }, 429);
    }
    const who = member ? "signed-in member" : poster ? "the poster, through their private link" : `not signed in, says ${ROLES[f.role] || ROLES.other}`;
    const when = new Date().toLocaleString("en-US", { timeZone: "America/New_York", dateStyle: "medium", timeStyle: "short" });
    const entry = [`[${when}]${brokenLink ? " BROKEN LINK." : ""} From ${c.name} <${c.email}> (${who})`, `Wrong: ${c.wrong}`, `Right: ${c.right}`, `Source: ${c.source || (poster ? "the poster" : "")}`].join("\n");
    const notes = [text(p["Correction notes"]).trim(), entry].filter(Boolean).join("\n\n");
    const props = {
      "Open corrections": { number: open + 1 },
      // Notion holds 2,000 characters in one piece of text; keep the newest if it ever runs over
      "Correction notes": { rich_text: richText(notes.length > 1900 ? notes.slice(-1900) : notes, 1900) },
    };
    if ((member || poster) && !brokenLink) props["Correction pending"] = { checkbox: true };
    await notion(`pages/${id}`, "PATCH", { properties: props });

    await teamAlert(`${brokenLink ? "Broken link reported" : "Correction sent in"}: ${oneLine(text(p["Title"]))}`.slice(0, 200), "/members/home#team");
    const team = (process.env.BTGM_TEAM_EMAIL || "").trim();
    if (team && isEmail(team) && process.env.RESEND_API_KEY && process.env.BTGM_FROM_EMAIL) {
      const title = oneLine(text(p["Title"]));
      await sendEmail(team, `Correction sent in: ${title}`.slice(0, 200), [`A correction was sent in for "${title}".`, "", entry, "", "Check it on the member home page or on the posting in Notion."].join("\n")).catch((err) => console.error(err));
    }
    return reply({ ok: true, pending: !!(member || poster) && !brokenLink });
  } catch (err) {
    console.error(err);
    return reply({ error: "We couldn't save your correction just now. Please try again in a minute." }, 503);
  }
};

export const config = { path: "/api/opportunity-correction" };
