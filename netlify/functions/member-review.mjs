// POST /api/member/review  { id, action: "approve" | "decline" }
// BTGM team only. Approving emails the new member a sign-in link. Declining sends nothing.
import { json, configured, sameSite, readBody, signedIn, listMembers, updateMember, sendSignInLink } from "./_members.mjs";

export default async (req) => {
  if (req.method !== "POST") return json({ error: "Use POST" }, 405);
  if (!sameSite(req)) return json({ error: "Bad request" }, 400);
  if (!configured()) return json({ error: "Not switched on yet." }, 503);
  try {
    const s = await signedIn(req);
    if (!s) return json({ error: "Please sign in again." }, 401);
    const { member, cookies } = s;
    if (!member.is_team) return json({ error: "Only the BTGM team can review requests." }, 403, cookies);
    const f = await readBody(req);
    const id = String(f.id || "").replace(/[^a-f0-9-]/gi, "");
    const action = f.action === "approve" ? "approved" : f.action === "decline" ? "declined" : "";
    if (!id || !action) return json({ error: "Bad request" }, 400, cookies);
    const [row] = await listMembers(`id=eq.${id}&select=*&limit=1`);
    if (!row || row.status !== "pending") return json({ error: "That request was already handled." }, 409, cookies);
    const updated = await updateMember(id, { status: action, decided_at: new Date().toISOString(), decided_by: member.id });
    let emailed = false;
    if (action === "approved") {
      try {
        await sendSignInLink(
          req, updated, "Welcome to the BTGM member space",
          "Your request to join the Black Theatre Girl Magic member space was approved. Welcome! Here is your link to sign in:"
        );
        emailed = true;
      } catch (err) {
        console.error(err);
      }
    }
    return json({ ok: true, emailed }, 200, cookies);
  } catch (err) {
    console.error(err);
    return json({ error: "We couldn't save that just now. Please try again in a minute." }, 503);
  }
};

export const config = { path: "/api/member/review" };
