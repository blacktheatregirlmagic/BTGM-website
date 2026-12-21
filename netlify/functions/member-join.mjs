// POST /api/member/join  { name, email, social, note, fbGroup, fbName }
// A request to join from someone who isn't on the list. It waits for the BTGM team.
// A social media handle is required (the account can be private). From Dec 21, 2026 through
// Mar 31, 2027 she can also say she was in the BTGM Facebook group (the founding lane).
import {
  json, configured, sameSite, readBody, cleanEmail, oneLine, isEmail, findMember, addMember, foundingLaneOpen, underLimit, visitorKey, TOO_MANY
} from "./_members.mjs";

export default async (req, context) => {
  if (req.method !== "POST") return json({ error: "Use POST" }, 405);
  if (!sameSite(req)) return json({ error: "Bad request" }, 400);
  if (!configured()) return json({ error: "Requests to join aren't switched on yet." }, 503);
  const f = await readBody(req);
  if (f.website) return json({ ok: true }); // spam trap
  // At most 20 tries an hour from one connection (supabase/rate-limits.sql)
  if (!(await underLimit(`join:${visitorKey(req, context)}`, 20))) return json({ error: TOO_MANY }, 429);
  const name = oneLine(f.name).slice(0, 120);
  const email = cleanEmail(f.email);
  const social = oneLine(f.social).slice(0, 200);
  const note = String(f.note || "").trim().slice(0, 1200);
  const lane = foundingLaneOpen() && (f.fbGroup === true || f.fbGroup === "on" || f.fbGroup === "yes");
  const fbName = lane ? oneLine(f.fbName).slice(0, 200) : "";
  const missing = [];
  if (!name) missing.push("your name");
  if (!isEmail(email)) missing.push("a valid email");
  if (social.length < 2) missing.push("your Instagram, Facebook or Threads handle");
  if (note.length < 10) missing.push("a sentence or two about your work or interest");
  if (lane && !fbName) missing.push("the name or Facebook profile you used in the group");
  if (missing.length) return json({ error: `Please add ${missing.join(", ")}.` }, 400);
  try {
    // Same answer whether or not the email is already known
    if (!(await findMember(email))) {
      // The team hears about it in the hourly summary email (member-join-digest.mjs)
      await addMember({ email, name, note, social_handle: social, fb_group_name: fbName, status: "pending", source: "request" });
    }
  } catch (err) {
    console.error(err);
    return json({ error: "We couldn't save your request just now. Please try again in a minute." }, 503);
  }
  return json({ ok: true });
};

export const config = { path: "/api/member/join" };
