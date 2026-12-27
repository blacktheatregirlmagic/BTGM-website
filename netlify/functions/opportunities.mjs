// GET /api/opportunities
// The public teaser: approved postings whose deadline has not passed (or that have no deadline),
// paid work first. Anyone can see that a posting exists: its title, who posted it, its type,
// field, region, union status, badges and deadline. Everything else (pay amount, location, dates,
// description, what to send, answered questions) is for members and comes from
// /api/opportunities-full. How to apply is never in either list; see /api/opportunity-contact.
//
// This function also emails a poster once, the first time her posting is seen live.
import { notion, settings, text, select, json, todayISO } from "./_notion.mjs";
import { submissionsOn } from "./opportunity-apply.mjs";
import { GATED_FIELDS } from "./opportunity-submit.mjs";
import { configured as signInOn, codeOn, sendEmail, isEmail, listInterest, countInterest } from "./_members.mjs";

// What the public may see of a posting
const TEASER = ["id", "title", "type", "organization", "deadline", "featured", "verified", "badges", "correctedOn", "contract", "agreements", "fields", "regions", "compensation"];
export const teaser = (it) => Object.fromEntries(TEASER.map((k) => [k, it[k]]));

export const posterLink = (origin, id, key) => `${origin}/opportunities/posting?p=${id.replace(/-/g, "")}&k=${key}`;

const PAY_WAIT_DAYS = 7;
const daysBetween = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / 86400000);

// One posting, as members see it. `on` says whether direct submissions are switched on.
export function fullItem(r, on, today = todayISO()) {
  const p = r.properties;
  return buildItem(r, p, on, today);
}

// The board's Notion rows are kept for a minute in each running copy of a function, so a busy
// evening doesn't ask Notion for the whole board on every page load (Notion allows about 3
// requests a second). If Notion is busy or down, the last copy is used for up to an hour.
// Member interest counts are always read fresh. A change made in Notion shows within a minute.
const BOARD_FRESH_MS = 60_000;
const BOARD_STALE_MS = 3600_000;
let boardCache = null; // { day, at, results }

async function boardRows(db, today) {
  const age = boardCache && boardCache.day === today ? Date.now() - boardCache.at : Infinity;
  if (age < BOARD_FRESH_MS) return boardCache.results;
  try {
    const results = await fetchBoardRows(db, today);
    boardCache = { day: today, at: Date.now(), results };
    return results;
  } catch (err) {
    if (age < BOARD_STALE_MS) {
      console.error("board: using the saved copy,", err.message);
      return boardCache.results;
    }
    throw err;
  }
}

async function fetchBoardRows(db, today) {
    const results = [];
    let cursor;
    do {
      const page = await notion(`databases/${db}/query`, "POST", {
        filter: {
          and: [
            { property: "Status", select: { equals: "Approved" } },
            {
              or: [
                { property: "Deadline", date: { on_or_after: today } },
                { property: "Deadline", date: { is_empty: true } },
              ],
            },
          ],
        },
        sorts: [
          { property: "Featured", direction: "descending" },
          { property: "Deadline", direction: "ascending" },
        ],
        page_size: 100,
        start_cursor: cursor,
      });
      results.push(...page.results);
      cursor = page.has_more ? page.next_cursor : undefined;
    } while (cursor && results.length < 300);
    return results;
}

// Every live posting in board order, as members see them. Also returns the raw Notion rows.
export async function loadPostings() {
    const { db } = settings();
    const today = todayISO();
    const results = await boardRows(db, today);

    const on = submissionsOn();
    const items = results.map((r) => buildItem(r, r.properties, on, today));
    // Commercial and Modeling work is shown only from verified posters, whatever its Status says
    for (let i = items.length - 1; i >= 0; i--) {
      if (!items[i].verified && items[i].fields.some((x) => GATED_FIELDS.includes(x))) items.splice(i, 1);
    }
    // Member interest: counts for each posting. If the member list can't be reached, the board
    // still loads, just without counts.
    let taps = [];
    if (signInOn()) {
      try { taps = await listInterest(); } catch (err) { console.error(err); }
    }
    const counts = countInterest(taps);
    for (const it of items) it.interest = counts[it.id] || { interested: 0, going: 0 };
    // Featured first, then paid work on top: Paid, Stipend, Unpaid. Within each group, the postings
    // with the most member interest come first; ties keep deadline order. Interest never lifts a
    // posting out of its pay group.
    const payRank = { Paid: 0, Stipend: 1, Unpaid: 2 };
    const rank = (it) => (it.featured ? 0 : 10) + (payRank[it.compensation] ?? 3);
    const heat = (it) => it.interest.interested + it.interest.going;
    items.sort((a, b) => rank(a) - rank(b) || heat(b) - heat(a));
    return { items, results, on, taps };
}

function buildItem(r, p, on, today) {
      // Badges state facts about a posting. They are not ratings of the company.
      // The pay badge is worked out here; the others are ticked by the BTGM team in Notion.
      const tags = (p["Badges"]?.multi_select || []).map((m) => m.name);
      const comp = select(p["Compensation"]);
      const paying = comp === "Paid" || comp === "Stipend";
      const hasPay = !!text(p["Pay details"]).trim();
      const badges = [];
      // BTGM shares auditions and jobs even when the pay is missing, and asks the company for it.
      // Seven days after "Pay asked on" with no pay filled in, the badge changes by itself.
      const asked = p["Pay asked on"]?.date?.start || "";
      const waitedOut = !!asked && daysBetween(asked.slice(0, 10), today) >= PAY_WAIT_DAYS;
      if (paying && hasPay) badges.push("Pay listed");
      else if (tags.includes("Pay not provided") || waitedOut) badges.push("Pay not provided");
      else if (paying || comp === "Not stated" || !comp) badges.push("Pay requested");
      // A correction that BTGM is checking shows as Details pending until it is handled
      const checking = !!p["Correction pending"]?.checkbox;
      for (const t of ["Shared by BTGM", "Details pending"]) {
        if (tags.includes(t) || (t === "Details pending" && checking)) badges.push(t);
      }
      return {
        id: r.id,
        title: text(p["Title"]),
        type: select(p["Type"]),
        organization: text(p["Organization"]),
        location: text(p["Location"]),
        compensation: select(p["Compensation"]),
        payDetails: text(p["Pay details"]),
        deadline: p["Deadline"]?.date?.start || "",
        eventDates: text(p["Event dates"]),
        description: text(p["Description"]),
        featured: !!p["Featured"]?.checkbox,
        // "Big Audition" in Notion (Broadway, National tour, Large production). Sends the Big Audition alert.
        scale: select(p["Big Audition"]),
        verified: !!p["Verified"]?.checkbox,
        badges,
        correctedOn: p["Corrected on"]?.date?.start?.slice(0, 10) || "",
        // Answered questions only. Waiting questions and who asked stay in Notion.
        qa: text(p["Questions and answers"]).split(/\n\s*\n/).map((block) => {
          const m = block.trim().match(/^Q:\s*([\s\S]*?)\nA:\s*([\s\S]*)$/);
          return m ? { q: m[1].trim(), a: m[2].trim() } : null;
        }).filter(Boolean),
        materials: (p["Materials"]?.multi_select || []).map((m) => m.name),
        contract: select(p["Contract"]),
        agreements: (p["Union agreement"]?.multi_select || [])
          .map((m) => (m.name === "Other" ? text(p["Other agreement"]).trim() || "Other" : m.name)),
        fields: (p["Field of work"]?.multi_select || []).map((m) => m.name),
        regions: (p["Region"]?.multi_select || []).map((m) => m.name),
        // The casting email itself is never sent to the browser
        acceptsSubmissions: on && !!p["Accept BTGM submissions"]?.checkbox && !!p["Submissions email"]?.email,
        hasContact: !!(text(p["How to apply"]) || p["Link"]?.url),
        posted: r.created_time,
        // "I'm going" is offered on in-person auditions that give dates (open calls)
        rsvp: select(p["Type"]) === "Audition" && !!text(p["Event dates"]).trim() &&
          !(p["Region"]?.multi_select || []).every((m) => m.name === "Remote"),
      };
}

// Tells a poster, once, that her posting is live. Only for postings sent in through the form
// (they have a poster key). The box is ticked before the email goes, so a hiccup can never send two.
async function announceLive(results, items, origin) {
  const live = new Set(items.map((i) => i.id));
  let sent = 0;
  for (const r of results) {
    if (sent >= 3) break;
    const p = r.properties;
    const key = text(p["Poster key"]).trim();
    const to = p["Submitter email"]?.email || "";
    if (!key || !isEmail(to) || p["Live email sent"]?.checkbox || !live.has(r.id)) continue;
    sent++;
    try {
      // The board copy can be up to a minute old: check Notion itself before emailing
      const now = await notion(`pages/${r.id}`);
      p["Live email sent"] = { checkbox: true };
      if (now.properties?.["Live email sent"]?.checkbox) continue;
      await notion(`pages/${r.id}`, "PATCH", { properties: { "Live email sent": { checkbox: true } } });
      const title = text(p["Title"]).replace(/[\r\n]+/g, " ").trim();
      const first = text(p["Submitted by"]).trim().split(/\s+/)[0];
      const direct = !!p["Accept BTGM submissions"]?.checkbox && !!p["Submissions email"]?.email;
      await sendEmail(to, `Your posting is live on BTGM: ${title}`.slice(0, 200), [
        first ? `Hello ${first},` : "Hello,", "",
        `"${title}" is now live on the Black Theatre Girl Magic Opportunity Board. Our members can see the full details${direct ? " and submit directly to you" : ""}.`, "",
        "See your posting as members see it, or send us a correction, at your private link:",
        posterLink(origin, r.id, key), "",
        "Thank you for posting with BTGM.", "",
        "Black Theatre Girl Magic", "A network for Black and Brown women in the performing arts",
      ].join("\n"));
    } catch (err) {
      console.error(err);
    }
  }
}

export default async (req) => {
  try {
    const { items, results, on } = await loadPostings();
    // Preview copies of the site (their address has "--" in it) never email posters.
    const origin = new URL(req.url).origin;
    if (process.env.RESEND_API_KEY && process.env.BTGM_FROM_EMAIL && !origin.includes("--")) {
      await announceLive(results, items, origin);
    }
    return json({ items: items.map(teaser), teaser: true, submissionsOn: on, signInOn: signInOn(), codeOn: codeOn() }, 200, {
      "Cache-Control": "public, max-age=300",
      // Netlify's CDN also keeps it for a minute and shares it between visitors, so a crowd on the
      // public board costs one function run a minute instead of one each
      "Netlify-CDN-Cache-Control": "public, s-maxage=60, stale-while-revalidate=300, durable",
    });
  } catch (err) {
    console.error(err);
    return json({ items: [], error: "The board is not available right now." }, 503);
  }
};

export const config = { path: "/api/opportunities" };
