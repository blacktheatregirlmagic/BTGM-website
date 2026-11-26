// POST /api/member/join  { name, email, note }
// A request to join from someone who isn't on the list. It waits for the BTGM team.
import { json, configured, sameSite, readBody, cleanEmail, oneLine, isEmail, findMember, addMember } from "./_members.mjs";

export default async (req) => {
  if (req.method !== "POST") return json({ error: "Use POST" }, 405);
  if (!sameSite(req)) return json({ error: "Bad request" }, 400);
  if (!configured()) return json({ error: "Requests to join aren't switched on yet." }, 503);
  const f = await readBody(req);
  if (f.website) return json({ ok: true }); // spam trap
  const name = oneLine(f.name).slice(0, 120);
  const email = cleanEmail(f.email);
  const note = String(f.note || "").trim().slice(0, 1200);
  const missing = [];
  if (!name) missing.push("your name");
  if (!isEmail(email)) missing.push("a valid email");
  if (note.length < 10) missing.push("a sentence or two about your work in the performing arts");
  if (missing.length) return json({ error: `Please add ${missing.join(", ")}.` }, 400);
  try {
    // Same answer whether or not the email is already known
    if (!(await findMember(email))) await addMember({ email, name, note, status: "pending", source: "request" });
  } catch (err) {
    console.error(err);
    return json({ error: "We couldn't save your request just now. Please try again in a minute." }, 503);
  }
  return json({ ok: true });
};

export const config = { path: "/api/member/join" };
