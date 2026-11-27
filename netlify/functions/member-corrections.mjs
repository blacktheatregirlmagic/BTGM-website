// BTGM team only.
// GET  /api/member/corrections                  postings with corrections waiting to be checked
// POST /api/member/corrections { id, action }   action is one of:
//        "checking"   show Details pending on the posting while BTGM looks into it
//        "corrected"  BTGM fixed the posting in Notion: clears the queue and shows "Corrected on [today]"
//        "dismissed"  nothing needed changing: clears the queue, shows nothing
// Fixing the posting itself (pay, dates, how to apply) is done by hand in Notion. This only closes the loop.
// The handled notes are kept as a line at the bottom of the posting page in Notion.
import { notion, settings, text, todayISO } from "./_notion.mjs";
import { json, configured, sameSite, readBody, signedIn } from "./_members.mjs";

export default async (req) => {
  if (!configured()) return json({ error: "Not switched on yet." }, 503);
  if (req.method !== "GET" && !sameSite(req)) return json({ error: "Bad request" }, 400);
  try {
    const s = await signedIn(req);
    if (!s) return json({ error: "Please sign in again." }, 401);
    const { member, cookies } = s;
    if (!member.is_team) return json({ error: "Only the BTGM team can check corrections." }, 403, cookies);

    if (req.method === "GET") {
      const { db } = settings();
      const page = await notion(`databases/${db}/query`, "POST", {
        filter: { property: "Open corrections", number: { greater_than: 0 } },
        sorts: [{ timestamp: "last_edited_time", direction: "ascending" }],
        page_size: 50,
      });
      const items = page.results.map((r) => ({
        id: r.id,
        title: text(r.properties["Title"]),
        organization: text(r.properties["Organization"]),
        count: r.properties["Open corrections"]?.number || 0,
        notes: text(r.properties["Correction notes"]),
        checking: !!r.properties["Correction pending"]?.checkbox,
        notionUrl: r.url,
      }));
      return json({ items }, 200, cookies);
    }

    if (req.method !== "POST") return json({ error: "Use GET or POST" }, 405, cookies);
    const f = await readBody(req);
    const id = String(f.id || "").replace(/[^a-f0-9-]/gi, "");
    const action = ["checking", "corrected", "dismissed"].includes(f.action) ? f.action : "";
    if (!id || !action) return json({ error: "Bad request" }, 400, cookies);
    const page = await notion(`pages/${id}`);
    const p = page.properties || {};
    if (action === "checking") {
      await notion(`pages/${id}`, "PATCH", { properties: { "Correction pending": { checkbox: true } } });
      return json({ ok: true }, 200, cookies);
    }
    const notes = text(p["Correction notes"]).trim();
    const props = {
      "Correction pending": { checkbox: false },
      "Open corrections": { number: 0 },
      "Correction notes": { rich_text: [] },
    };
    if (action === "corrected") props["Corrected on"] = { date: { start: todayISO() } };
    await notion(`pages/${id}`, "PATCH", { properties: props });
    try {
      const record = `Corrections ${action === "corrected" ? "handled, posting corrected" : "dismissed, nothing changed"} on ${todayISO()} by ${member.name || member.email}:\n${notes || "(no notes)"}`;
      await notion(`blocks/${id}/children`, "PATCH", {
        children: [{ object: "block", type: "paragraph", paragraph: { rich_text: [{ type: "text", text: { content: record.slice(0, 1900) } }] } }],
      });
    } catch (err) {
      console.error(err);
    }
    return json({ ok: true }, 200, cookies);
  } catch (err) {
    console.error(err);
    return json({ error: "We couldn't load or save that just now. Please try again in a minute." }, 503);
  }
};

export const config = { path: "/api/member/corrections" };
