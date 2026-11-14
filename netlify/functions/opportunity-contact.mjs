// POST /api/opportunity-contact  { id, code }
// Returns "How to apply" and the link for one approved posting, only with the member code.
import { timingSafeEqual } from "node:crypto";
import { notion, text, select, json } from "./_notion.mjs";

function codeMatches(given) {
  const real = process.env.BTGM_MEMBER_CODE || "";
  if (!real) return false;
  const a = Buffer.from(String(given || "").trim().toLowerCase());
  const b = Buffer.from(real.trim().toLowerCase());
  return a.length === b.length && timingSafeEqual(a, b);
}

export default async (req) => {
  if (req.method !== "POST") return json({ error: "Use POST" }, 405);
  let body;
  try {
    body = await req.json();
  } catch {
    return json({ error: "Bad request" }, 400);
  }
  if (!codeMatches(body.code)) {
    return json({ error: "That member code didn't work. Members can get the code from BTGM." }, 401);
  }
  const id = String(body.id || "").replace(/[^a-f0-9-]/gi, "");
  if (!id) return json({ error: "Missing posting" }, 400);
  try {
    const page = await notion(`pages/${id}`);
    const p = page.properties || {};
    if (select(p["Status"]) !== "Approved") return json({ error: "Posting not found" }, 404);
    return json(
      { howToApply: text(p["How to apply"]), link: p["Link"]?.url || "" },
      200,
      { "Cache-Control": "no-store" }
    );
  } catch (err) {
    console.error(err);
    return json({ error: "Couldn't load the contact details. Try again soon." }, 503);
  }
};

export const config = { path: "/api/opportunity-contact" };
