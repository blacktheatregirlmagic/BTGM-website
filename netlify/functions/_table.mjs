// Build Your Own Table: shared rules for the application, the panel and the show pages.
// Tables come from supabase/build-your-own-table.sql. Program guide (approved Dec 20, 2026) is in Notion.
import { oneLine, isEmail, cleanEmail } from "./_members.mjs";
import { clean, isUuid } from "./_community.mjs";

export const CRITERIA = [
  { key: "mission", label: "Mission fit: centers women and femmes of color in the arts, and treats Black pain with care, never as spectacle" },
  { key: "leadership", label: "Member leadership: the member drives the work" },
  { key: "readiness", label: "Readiness: date, venue, team and ticketing in place" },
  { key: "fair_pay", label: "Fair treatment of artists: everyone paid or credited as agreed in writing" },
  { key: "reach", label: "Community reach: who it serves, ticket price, accessibility" },
];
export const TRACKS = ["production", "reading"];
// The member must have a direct creative imprint on the work. Cast or ensemble alone doesn't qualify.
export const ROLE_KINDS = { writer: "Writer", producer: "Producer or co-producer", director: "Director", music_director: "Music director", stage_manager: "Stage manager", choreographer: "Choreographer", other_creative: "Another creative leadership role" };
export const READING_FORMATS = ["virtual", "in_person", "either"];
export const READINGS_PER_CYCLE = 2; // proposed in the guide; the panel keeps to it, the app doesn't enforce it
export const THEATER_BUDGET_CAP = 250000; // a theater qualifies when a member directs and its yearly budget is under this
export const INKIND_STANDARD_CENTS = 30000; // $300 per award for the page and promotion (Mandi Jo, Dec 21, 2026); review each July
export const PANEL_SIZE = 3;
export const CAPSTONES_PER_YEAR = 3;
export const MIN_WEEKS_OUT = 5;
const DAY = 24 * 3600 * 1000;

export const SETUP_NOTE = "Build Your Own Table opens once the BTGM team finishes setting it up.";

// Mandi Jo (team_role 'owner', see isOwner in _team.mjs) runs intake and never names a panel, scores or records a capstone vote.

// May this person score, or be put on the panel for, this application?
export function panelProblem(app, memberId) {
  if (!memberId) return "Pick a director.";
  if (memberId === app.member_id) return "The person who applied can't score her own application.";
  if ((app.recused_ids || []).includes(memberId)) return "That person is tied to this show and steps out.";
  return "";
}

const dateOnly = (s) => (/^\d{4}-\d{2}-\d{2}$/.test(String(s || "")) ? String(s) : "");
const https = (s) => {
  const v = oneLine(clean(s, 500));
  return /^https:\/\/[^\s]+$/i.test(v) ? v : "";
};

// Checks the member's application. Returns [row, problem].
export function cleanApplication(f, now = Date.now()) {
  const t = (k, max = 2000) => clean(f[k], max);
  const track = TRACKS.includes(f.track) ? f.track : "production";
  const row = {
    track,
    festival: track === "production" ? oneLine(t("festival", 140)) : "",
    theater: track === "production" ? oneLine(t("theater", 140)) : "",
    budget: track === "production" ? t("budget", 1500) : "",
    theater_budget: null,
    reading_format: track === "reading" && READING_FORMATS.includes(f.reading_format) ? f.reading_format : "",
    script_stage: track === "reading" ? t("script_stage", 1000) : "",
    title: oneLine(t("title", 140)),
    role_kind: track === "reading" ? "writer" : (f.role_kind in ROLE_KINDS ? f.role_kind : ""),
    role: oneLine(t("role", 140)),
    leads: t("leads", 1000),
    starts_on: dateOnly(f.starts_on) || null,
    ends_on: dateOnly(f.ends_on) || null,
    venue: oneLine(t("venue", 160)),
    city: oneLine(t("city", 120)),
    tickets: oneLine(t("tickets", 200)),
    ticket_link: https(f.ticket_link) || null,
    script_url: https(f.script_url) || null,
    cast_list: t("cast_list", 2000),
    about: t("about", 1500),
    mission: t("mission", 1500),
    team_pay: t("team_pay", 1500),
    audience: t("audience", 1000),
    confirmed: t("confirmed", 1000),
    ads_plan: track === "production" ? t("ads_plan", 1000) : "",
    ties: t("ties", 1000),
    contact_name: oneLine(t("contact_name", 120)),
    contact_email: cleanEmail(f.contact_email),
    featured_name: oneLine(t("featured_name", 200)),
    featured_role: oneLine(t("featured_role", 140)),
    featured_bio: t("featured_bio", 600),
    headshot_url: https(f.headshot_url) || null,
    headshot_ok: !!f.headshot_ok,
    nominate_capstone: track === "production" && !!f.nominate_capstone,
    agreed_credit: !!f.agreed_credit,
    agreed_report: !!f.agreed_report,
  };
  const label = track === "reading" ? "script" : "production";
  if (row.title.length < 2) return [null, `Add the ${label}'s title.`];
  if (track === "reading" && !row.role) row.role = "Writer";
  if (!row.role_kind) return [null, "Pick your creative role. Being in the cast or ensemble alone doesn't qualify."];
  if (row.role_kind === "other_creative" && row.role.length < 3) return [null, "Name your creative role (for example, choreographer or lighting designer)."];
  if (!row.role) row.role = ROLE_KINDS[row.role_kind];
  if (/^(cast|ensemble|actor|actress|performer|chorus|swing|understudy)\b/i.test(row.role) && row.role_kind === "other_creative") return [null, "Being in the cast or ensemble alone doesn't qualify. The member needs a creative role, such as writer, producer, director, music director or stage manager."];
  if (track === "production") {
    if (!row.starts_on) return [null, "Add the opening date."];
    const start = Date.parse(row.starts_on + "T12:00:00Z");
    if (start < now + MIN_WEEKS_OUT * 7 * DAY - DAY) return [null, `The opening date needs to be at least ${MIN_WEEKS_OUT} weeks away. Write to admin@blacktheatregirlmagic.com if your show is sooner.`];
    if (start > now + 400 * DAY) return [null, "Apply within a year of opening."];
    if (row.ends_on && row.ends_on < row.starts_on) return [null, "The closing date needs to be on or after opening."];
    if (!row.venue || !row.city) return [null, "Add the confirmed venue and city (for a Fringe show, the festival's venue)."];
    if (row.theater) {
      const n = Math.round(Number(String(f.theater_budget || "").replace(/[$,\s]/g, "")));
      if (!Number.isFinite(n) || n <= 0) return [null, "Add the theater's yearly budget."];
      if (n >= THEATER_BUDGET_CAP) return [null, "Theaters qualify when their yearly budget is under $250,000."];
      if (row.role_kind !== "director") return [null, "For a theater's production, the BTGM member applying directs it. Pick Director as your role."];
      row.theater_budget = n;
    }
    if (row.budget.length < 10) return [null, "Add the show's basic budget: the main costs and where the money comes from."];
  } else {
    if (!row.reading_format) return [null, "Say whether you'd like a virtual or in-person reading."];
    if (row.script_stage.length < 10) return [null, "Say where the script is and what a reading would help with."];
    row.starts_on = null; row.ends_on = null; row.ticket_link = null; row.tickets = "";
  }
  if (!row.script_url) return [null, "Add a link to the script or a summary of the work (starts with https://)."];
  if (row.cast_list.length < 5) return [null, "Add the cast and creative team list (names and roles; \"TBD\" is fine for open roles)."];
  if (f.ticket_link && track === "production" && !row.ticket_link) return [null, "The ticket link needs to start with https://"];
  const needs = track === "reading"
    ? [["about", "Describe the script"], ["mission", "Say how it centers women and femmes of color"], ["team_pay", "Say how readers would be paid or credited"], ["audience", "Say who you want to hear it"]]
    : [["about", "Describe the show"], ["mission", "Say how it centers women and femmes of color"], ["team_pay", "Say how the team is paid or credited"], ["audience", "Say who you want to reach"], ["confirmed", "Say what's confirmed now"]];
  for (const [k, lab] of needs) {
    if (row[k].length < 10) return [null, `${lab}.`];
  }
  if (!row.featured_name || !row.featured_role) return [null, "Name the BTGM member(s) the promotion centers on, and their role."];
  if (!row.headshot_url) return [null, "Add a link to the member's headshot (starts with https://)."];
  if (!row.headshot_ok) return [null, "Tick the box that lets BTGM use the name and headshot in promotion."];
  if (!row.contact_name || !isEmail(row.contact_email)) return [null, "Add the name and email that should get messages from your page."];
  if (!row.agreed_credit || !row.agreed_report) return [null, "Please tick both agreements at the end."];
  return [row];
}

export const cleanIds = (list) => [...new Set((Array.isArray(list) ? list : []).filter(isUuid))];

// The decision once every panelist has voted: majority of the three.
export function decide(scores) {
  if (scores.length < PANEL_SIZE) return null;
  const yes = scores.filter((s) => s.vote === "award").length;
  return yes * 2 > scores.length ? "awarded" : "declined";
}

export function totals(scores) {
  const out = {};
  for (const c of CRITERIA) out[c.key] = scores.reduce((n, s) => n + (s[c.key] || 0), 0);
  out.all = Object.values(out).reduce((a, b) => a + b, 0);
  return out;
}

export function slugFor(title, startsOn) {
  startsOn = startsOn || new Date().toISOString().slice(0, 10);
  const base = String(title || "show").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50) || "show";
  return `${base}-${String(startsOn || "").slice(0, 4)}`.replace(/-$/, "");
}

// What anyone may see of a show page (never the contact's email)
export const publicShow = (s) => ({
  slug: s.slug, title: s.title, track: s.track || "production", starts_on: s.starts_on, ends_on: s.ends_on, venue: s.venue, city: s.city,
  ticket_link: s.status === "live" ? s.ticket_link : null, blurb: s.blurb, credits: s.credits, image_url: s.image_url,
  contact_name: s.contact_name, capstone: !!s.capstone, status: s.status,
  featured_name: s.featured_name, featured_role: s.featured_role, featured_bio: s.featured_bio, headshot_url: s.headshot_url,
});

// Promotion centers the BTGM member(s), framed as the Build Your Own Table campaign supporting Black artists;
// the production, venue and dates come second. Ready-to-copy text for the team's posts, emails and grant ads.
// Google search ad headlines are 30 characters at most and descriptions 90, so long names get cut by the team.
export function promoCopy(s) {
  const who = s.featured_name || "A BTGM member";
  const role = (s.featured_role || "").toLowerCase();
  const verb = /direct/.test(role) ? "directs" : /writ|playwright/.test(role) ? "wrote" : /produc/.test(role) ? "produces" : /star|lead|perform|play/.test(role) ? "stars in" : "brings you";
  const place = [s.venue, s.city].filter(Boolean).join(", ");
  const when = s.starts_on ? new Date(s.starts_on + "T12:00:00Z").toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" }) : "";
  const kind = s.track === "reading" ? "a reading of" : "";
  const line = `${who}, BTGM member, ${verb} ${kind ? kind + " " : ""}${s.title}`;
  return {
    social: [
      `Build Your Own Table: ${line}.`,
      [when, place].filter(Boolean).join(" at ") ? `${[when, place].filter(Boolean).join(" at ")}.` : "",
      s.featured_bio || "",
      "BTGM backs members who build their own tables. #BuildYourOwnTable #SupportBlackArtists",
    ].filter(Boolean).join("\n"),
    headlines: [who, `BTGM Member ${s.featured_role || "Artist"}`, s.title, "Build Your Own Table", "Support Black Artists"].map((h) => String(h).slice(0, 30)),
    descriptions: [
      `${line}${place ? ` at ${place}` : ""}.`.slice(0, 90),
      "Black Theatre Girl Magic backs Black women artists who build their own tables.".slice(0, 90),
    ],
    email_subject: `${who} ${verb} ${s.title}`.slice(0, 90),
  };
}
