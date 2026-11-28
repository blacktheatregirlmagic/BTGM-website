// POST /api/opportunity-poster  { id, key }
// The poster's private view of her own posting: where it stands with BTGM, and the posting
// exactly as members see it, including how to apply. Opened from the link in her emails.
// The key is checked here; a wrong or missing key shows nothing.
import { timingSafeEqual } from "node:crypto";
import { notion, text, select } from "./_notion.mjs";
import { json, readBody, sameSite, configured, listInterest, countInterest } from "./_members.mjs";
import { fullItem } from "./opportunities.mjs";
import { submissionsOn } from "./opportunity-apply.mjs";

export function keyMatches(given, real) {
  const a = Buffer.from(String(given || "").trim());
  const b = Buffer.from(String(real || "").trim());
  return b.length >= 16 && a.length === b.length && timingSafeEqual(a, b);
}
export const cleanId = (s) => String(s || "").replace(/[^a-f0-9]/gi, "").slice(0, 32);

const STATUS = {
  Pending: "BTGM is reviewing your posting. It is not on the board yet.",
  Approved: "Your posting is live on the board.",
  Declined: "This posting was not accepted for the board. Write to admin@blacktheatregirlmagic.com with any questions.",
  Expired: "This posting has come down because its deadline passed.",
};

export default async (req) => {
  if (req.method !== "POST") return json({ error: "Use POST" }, 405);
  if (!sameSite(req)) return json({ error: "Bad request" }, 400);
  const f = await readBody(req);
  const id = cleanId(f.id);
  const none = "This private link didn't work. Use the link from your BTGM email, or write to admin@blacktheatregirlmagic.com.";
  if (id.length !== 32 || !f.key) return json({ error: none }, 404);
  try {
    const page = await notion(`pages/${id}`);
    const p = page.properties || {};
    if (!keyMatches(f.key, text(p["Poster key"]))) return json({ error: none }, 404);
    const status = select(p["Status"]) || "Pending";
    const deadline = p["Deadline"]?.date?.start || "";
    const item = fullItem(page, submissionsOn());
    // How many BTGM members marked her posting, never who
    let interest = { interested: 0, going: 0 };
    if (configured()) {
      try { interest = countInterest(await listInterest(page.id))[page.id] || interest; } catch (err) { console.error(err); }
    }
    return json({
      status,
      statusText: STATUS[status] || STATUS.Pending,
      item: { ...item, howToApply: text(p["How to apply"]), link: p["Link"]?.url || "", interest },
      waitingOnVerification: !p["Verified"]?.checkbox && item.fields.some((x) => x === "Commercial" || x === "Modeling"),
    });
  } catch (err) {
    console.error(err);
    return json({ error: none }, 404);
  }
};

export const config = { path: "/api/opportunity-poster" };
