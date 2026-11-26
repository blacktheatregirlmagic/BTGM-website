// POST /api/opportunity-contact  { id, code }
// Returns "How to apply" and the link for one approved posting.
// Members only: a signed-in member, or the member code while that is still switched on.
import { notion, text, select } from "./_notion.mjs";
import { json, memberAccess } from "./_members.mjs";

export default async (req) => {
  if (req.method !== "POST") return json({ error: "Use POST" }, 405);
  let body;
  try {
    body = await req.json();
  } catch {
    return json({ error: "Bad request" }, 400);
  }
  const access = await memberAccess(req, body?.code);
  if (!access.ok) return json({ error: access.error }, 401);
  const cookies = access.cookies;
  const id = String(body.id || "").replace(/[^a-f0-9-]/gi, "");
  if (!id) return json({ error: "Missing posting" }, 400, cookies);
  try {
    const page = await notion(`pages/${id}`);
    const p = page.properties || {};
    if (select(p["Status"]) !== "Approved") return json({ error: "Posting not found" }, 404, cookies);
    return json({ howToApply: text(p["How to apply"]), link: p["Link"]?.url || "" }, 200, cookies);
  } catch (err) {
    console.error(err);
    return json({ error: "Couldn't load the contact details. Try again soon." }, 503, cookies);
  }
};

export const config = { path: "/api/opportunity-contact" };
