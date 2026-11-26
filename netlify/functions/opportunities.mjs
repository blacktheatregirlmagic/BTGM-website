// GET /api/opportunities
// Lists approved postings whose deadline has not passed (or that have no deadline), paid work first.
// Contact details are never included here; members get them from /api/opportunity-contact.
import { notion, settings, text, select, json, todayISO } from "./_notion.mjs";
import { submissionsOn } from "./opportunity-apply.mjs";
import { GATED_FIELDS } from "./opportunity-submit.mjs";
import { configured as signInOn, codeOn } from "./_members.mjs";

const PAY_WAIT_DAYS = 7;
const daysBetween = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / 86400000);

export default async () => {
  try {
    const { db } = settings();
    const today = todayISO();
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

    const on = submissionsOn();
    const items = results.map((r) => {
      const p = r.properties;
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
        // The casting email itself is never sent to the browser
        acceptsSubmissions: on && !!p["Accept BTGM submissions"]?.checkbox && !!p["Submissions email"]?.email,
        hasContact: !!(text(p["How to apply"]) || p["Link"]?.url),
        posted: r.created_time,
      };
    });
    // Commercial and Modeling work is shown only from verified posters, whatever its Status says
    for (let i = items.length - 1; i >= 0; i--) {
      if (!items[i].verified && items[i].fields.some((x) => GATED_FIELDS.includes(x))) items.splice(i, 1);
    }
    // Featured first, then paid work on top: Paid, Stipend, Unpaid. Deadline order is kept within each group.
    const payRank = { Paid: 0, Stipend: 1, Unpaid: 2 };
    const rank = (it) => (it.featured ? 0 : 10) + (payRank[it.compensation] ?? 3);
    items.sort((a, b) => rank(a) - rank(b));
    return json({ items, submissionsOn: on, signInOn: signInOn(), codeOn: codeOn() }, 200, { "Cache-Control": "public, max-age=300" });
  } catch (err) {
    console.error(err);
    return json({ items: [], error: "The board is not available right now." }, 503);
  }
};

export const config = { path: "/api/opportunities" };
