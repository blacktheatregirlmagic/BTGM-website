// Volunteer sign-ups and vendor interest (plan OK'd by Mandi Jo, Dec 15, 2026).
// Both are stored in Supabase (supabase/volunteers.sql), read only by the site's functions, and copied
// to the team's Notion so the June 19 leads can work from the lists they already use:
//   volunteers who pick June 19 roles or shifts -> Notion "Volunteers" table (Volunteers and Day-of)
//   vendor interest -> Notion "Website inbox" (Get Involved inbox), Form = "Vendor reminder"
// Notion copies are best effort: if Notion is down or not shared with the integration, the sign-up still saves.
//
// Netlify environment variables (all optional except the ones the member app already uses):
//   NOTION_TOKEN                the same integration the Opportunity Board uses. Share the two Notion
//                               databases with it (••• > Connections) or the copies are skipped.
//   NOTION_VOLUNTEERS_DB        defaults to the June 19 "Volunteers" database
//   NOTION_WEBSITE_INBOX_DB     defaults to the "Get Involved inbox" database
//   SIGNUP_ALERT_EMAIL          where "new sign-up" alerts go; defaults to admin@blacktheatregirlmagic.com
import { sb, sendEmail, oneLine, cleanEmail, isEmail } from "./_members.mjs";
import { cleanPhone } from "./_texts.mjs";

export const EVENT = { name: "Juneteenth Lunch and Learn", date: "Saturday, June 19, 2027", place: "Orlando Family Stage" };
// Same choices as the team's Notion roster, so a sign-up drops straight into it
export const EVENT_ROLES = ["Greeter", "Registration table", "Server", "Reader", "Setup", "Other"];
export const EVENT_SHIFTS = ["Load-in", "Morning", "Lunch", "Afternoon", "Load-out"];
// The Year Ten pilot roles (BTGM Year Ten Volunteer Recruiting Plan, Dec 6, 2026)
export const YEAR_ROUND = ["Community moderator", "Audition insider", "Member support", "Resources and partnerships", "Anniversary and communications"];
export const VOLUNTEER_STATUSES = ["new", "contacted", "confirmed", "not_now"];
export const VENDOR_CATEGORIES = ["Food and drinks", "Art and prints", "Clothing and accessories", "Beauty and wellness", "Books and education", "Kids' items", "Services", "Other"];
export const VENDOR_SECTIONS = ["Black Business Marketplace", "Children's Vendor Section"];
export const VENDOR_STATUSES = ["new", "answered", "applied", "not_a_fit"];

export const TEXT_CONSENT =
  "Text me about my volunteer shifts at this number. Message frequency varies. Message and data rates may apply. Reply STOP to stop.";
export const PRIVACY_NOTE =
  "Only the BTGM team sees what you share here. We use it to plan volunteer roles and shifts and to contact you about them, and we don't share it outside BTGM.";

const DEFAULT_VOLUNTEERS_DB = "d9668b30c92a49c1a1c1a925cfd7c23d";
const DEFAULT_INBOX_DB = "f676cc43c07843f896f8a768ba08965e";
const env = (k, d = "") => (process.env[k] || "").trim() || d;
export const alertEmail = () => env("SIGNUP_ALERT_EMAIL", "admin@blacktheatregirlmagic.com");

export const short = (s, n = 500) => oneLine(s).slice(0, n);
export const long = (s, n = 1500) => String(s || "").replace(/\r/g, "").trim().slice(0, n);
export const pick = (value, allowed) =>
  (Array.isArray(value) ? value : value ? [value] : []).map((x) => String(x).trim()).filter((x, i, a) => allowed.includes(x) && a.indexOf(x) === i);
export { cleanEmail, isEmail, cleanPhone };
export const prettyPhone = (p) => (p ? `(${p.slice(2, 5)}) ${p.slice(5, 8)}-${p.slice(8)}` : "");
export const yes = (v) => v === true || v === "true" || v === "yes" || v === "on";

// ---- Supabase ---------------------------------------------------------------------------------
export async function q(path, opts = {}) {
  const r = await sb(path, opts);
  if (!r.ok) throw new Error(`${opts.method || "GET"} ${path.split("?")[0]} ${r.status}: ${r.data?.message || r.data?.code || ""}`);
  return r.data;
}
export async function oneByEmail(table, email) {
  const rows = await q(`/rest/v1/${table}?email=eq.${encodeURIComponent(email)}&select=*&limit=1`);
  return rows?.[0] || null;
}
export async function save(table, existing, row) {
  const now = new Date().toISOString();
  if (existing) {
    const out = await q(`/rest/v1/${table}?id=eq.${existing.id}`, { method: "PATCH", body: { ...row, updated_at: now }, headers: { Prefer: "return=representation" } });
    return out?.[0] || { ...existing, ...row };
  }
  const out = await q(`/rest/v1/${table}`, { method: "POST", body: { ...row, created_at: now, updated_at: now }, headers: { Prefer: "return=representation" } });
  return out?.[0];
}
// One sign-up per email a minute, and at most 40 new rows an hour across the site, so the form
// can't be used to flood the list or anyone's inbox.
export async function tooMany(table, existing) {
  if (existing && Date.now() - new Date(existing.updated_at).getTime() < 60_000) return true;
  const hour = new Date(Date.now() - 3600_000).toISOString();
  const recent = await q(`/rest/v1/${table}?created_at=gte.${hour}&select=id&limit=41`);
  return !existing && recent.length >= 40;
}

// ---- Notion copies (best effort) --------------------------------------------------------------
const NOTION_VERSION = "2022-06-28";
async function notion(path, method, body) {
  const token = env("NOTION_TOKEN");
  if (!token) return null;
  const res = await fetch(`https://api.notion.com/v1/${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, "Notion-Version": NOTION_VERSION, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Notion ${res.status}: ${data.message || "error"}`);
  return data;
}
const rt = (s, n = 1900) => { const t = String(s || "").trim().slice(0, n); return t ? [{ type: "text", text: { content: t } }] : []; };
const plain = (p) => (p?.rich_text || p?.title || []).map((t) => t.plain_text).join("");
const today = () => new Date().toLocaleDateString("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", year: "numeric" });

export function volunteerSummary(v) {
  const parts = [];
  if (v.event_roles?.length) parts.push(`June 19 roles: ${v.event_roles.join(", ")}`);
  if (v.event_shifts?.length) parts.push(`June 19 shifts: ${v.event_shifts.join(", ")}`);
  if (v.year_round?.length) parts.push(`Year-round: ${v.year_round.join(", ")}`);
  if (v.other_help) parts.push(`Other: ${v.other_help}`);
  return parts;
}

// June 19 sign-ups go to the team's Volunteers table. If her email is already there (the 88 past
// volunteers), that row is updated to Interested instead of adding a second one.
export async function copyVolunteerToNotion(v) {
  if (!v.event_roles?.length && !v.event_shifts?.length) return null;
  const db = env("NOTION_VOLUNTEERS_DB", DEFAULT_VOLUNTEERS_DB);
  try {
    const found = await notion(`databases/${db}/query`, "POST", { filter: { property: "Email", email: { equals: v.email } }, page_size: 1 });
    if (found === null) return null;
    const line = `${today()}: signed up on the ${v.source === "app" ? "BTGM app" : "website"}. ${volunteerSummary(v).join(". ")}.` +
      (v.availability ? ` Availability: ${v.availability}.` : "") + (v.accommodations ? " Shared an access need (see the BTGM app)." : "");
    const props = {
      Outreach: { select: { name: "Interested" } },
      Role: { select: { name: v.event_roles[0] || "Other" } },
      ...(v.event_shifts[0] ? { Shift: { select: { name: v.event_shifts[0] } } } : {}),
      ...(v.phone ? { Phone: { phone_number: prettyPhone(v.phone) } } : {}),
    };
    const page = found.results?.[0];
    if (page) {
      const old = plain(page.properties?.Notes);
      await notion(`pages/${page.id}`, "PATCH", { properties: { ...props, Notes: { rich_text: rt(old ? `${old}\n${line}` : line) } } });
      return page.id;
    }
    const made = await notion("pages", "POST", {
      parent: { database_id: db },
      properties: { ...props, Name: { title: rt(v.name, 200) }, Email: { email: v.email }, Notes: { rich_text: rt(line) } },
    });
    return made.id;
  } catch (err) {
    console.error("volunteer Notion copy skipped:", err.message);
    return null;
  }
}

export async function copyVendorToNotion(v, existingPageId) {
  const db = env("NOTION_WEBSITE_INBOX_DB", DEFAULT_INBOX_DB);
  const topic = [v.business, v.section, v.category].filter(Boolean).join(" · ");
  const msg = [
    v.notify ? "Wants an email when vendor applications open." : "Did not ask for an email when applications open.",
    v.question ? `Question: ${v.question}` : "",
    v.link ? `Link: ${v.link}` : "",
    v.phone ? `Phone: ${prettyPhone(v.phone)}` : "",
  ].filter(Boolean).join("\n");
  const props = {
    Name: { title: rt(v.name, 200) },
    Email: { email: v.email },
    Form: { select: { name: "Vendor reminder" } },
    Topic: { rich_text: rt(topic, 300) },
    Message: { rich_text: rt(msg) },
    Received: { date: { start: new Date().toISOString() } },
    Status: { status: { name: "New" } },
  };
  try {
    if (existingPageId) {
      const r = await notion(`pages/${existingPageId}`, "PATCH", { properties: props });
      return r === null ? null : existingPageId;
    }
    const made = await notion("pages", "POST", { parent: { database_id: db }, properties: props });
    return made ? made.id : null;
  } catch (err) {
    console.error("vendor Notion copy skipped:", err.message);
    return null;
  }
}

// ---- Emails -----------------------------------------------------------------------------------
const FOOT = ["", "Black Theatre Girl Magic is a network for Black and Brown women in the performing arts.", "If you didn't fill out this form, you can ignore this email."].join("\n");
const hello = (name) => { const f = String(name || "").trim().split(/\s+/)[0]; return f ? `Hi ${f},` : "Hi,"; };

export function volunteerThanks(v, origin) {
  const lines = [hello(v.name), "", "Thank you for signing up to volunteer with Black Theatre Girl Magic. Here is what you told us:", ""];
  for (const p of volunteerSummary(v)) lines.push(`- ${p}`);
  lines.push(
    "",
    "Someone from the BTGM team will reach out by email before anything is scheduled. Nothing is confirmed until you hear from us.",
    "",
    `To change your answers, fill out the form again with the same email: ${origin}/volunteer`,
    "",
    "Questions? Just reply to this email.",
    FOOT
  );
  return { subject: "Thanks for signing up to volunteer with BTGM", text: lines.join("\n") };
}

export function vendorThanks(v, origin) {
  const lines = [hello(v.name), "", `Thank you for your interest in being a vendor at the BTGM ${EVENT.name} on ${EVENT.date}.`, ""];
  if (v.notify) lines.push("We'll email you here as soon as vendor applications open.");
  if (v.question) lines.push("We got your question and someone from the BTGM team will answer it by email.");
  lines.push("", `To update your answers, fill out the form again with the same email: ${origin}/juneteenth/vendors`, "", "Questions? Just reply to this email.", FOOT);
  return { subject: "Thanks for your interest in vending with BTGM", text: lines.join("\n") };
}

// Best effort: an email that can't go out never undoes the sign-up.
export async function tryEmail(to, { subject, text }, replyTo) {
  try {
    await sendEmail(to, subject, text, replyTo);
    return true;
  } catch (err) {
    console.error("sign-up email", err.message);
    return false;
  }
}
// The team alert names no one, so no one's details sit in an inbox.
export const teamNote = (what, origin) => ({
  subject: `New BTGM ${what}`,
  text: [`Someone just filled out the ${what} form on the BTGM site.`, "", `See it in the BTGM app (Team tab): ${origin}/members/home#team`, "", "This alert leaves out names and contact details on purpose."].join("\n"),
});
