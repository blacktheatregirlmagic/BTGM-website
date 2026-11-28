// POST /api/member/review  { id, action, note }
// BTGM team only. Actions on a request that is waiting (status "pending" or "waiting"):
//   approve          approved; emails a sign-in link
//   approve_founding approved as a Founding Member (she said she was in the Facebook group); emails a link
//   wait             "Waiting to confirm": the team is messaging her account or setting up a Zoom call.
//                    `note` says which. After 48 hours with no answer the can't-confirm email sends on its own.
//   cant_confirm     declined, and the can't-confirm email goes out now
//   decline          declined, no email
import {
  json, configured, sameSite, readBody, signedIn, listMembers, updateMember, sendSignInLink, sendCantConfirm,
} from "./_members.mjs";

const ACTIONS = ["approve", "approve_founding", "wait", "cant_confirm", "decline"];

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
    const action = ACTIONS.includes(f.action) ? f.action : "";
    if (!id || !action) return json({ error: "Bad request" }, 400, cookies);
    const [row] = await listMembers(`id=eq.${id}&select=*&limit=1`);
    if (!row || (row.status !== "pending" && row.status !== "waiting")) {
      return json({ error: "That request was already handled." }, 409, cookies);
    }
    const now = new Date().toISOString();
    const note = String(f.note || "").trim().slice(0, 500);

    if (action === "wait") {
      if (!note) return json({ error: "Add a note: how you are confirming (a message to her account, or a Zoom call)." }, 400, cookies);
      await updateMember(id, {
        status: "waiting", review_note: note, waiting_since: row.status === "waiting" ? row.waiting_since : now,
      });
      return json({ ok: true }, 200, cookies);
    }

    const approved = action === "approve" || action === "approve_founding";
    const patch = { status: approved ? "approved" : "declined", decided_at: now, decided_by: member.id };
    if (action === "approve_founding") patch.source = "founding";
    if (note) patch.review_note = note;
    const updated = await updateMember(id, patch);

    let emailed = false;
    try {
      if (approved) {
        await sendSignInLink(
          req, updated, "Welcome to Black Theatre Girl Magic",
          action === "approve_founding"
            ? "Welcome back! You're approved as a founding member of Black Theatre Girl Magic, and your account carries the Founding Member label. Here is your link to sign in:"
            : "Your request to join Black Theatre Girl Magic was approved. Welcome! Here is your link to sign in:"
        );
        emailed = true;
      } else if (action === "cant_confirm") {
        await sendCantConfirm(updated);
        emailed = true;
      }
    } catch (err) {
      console.error(err);
    }
    return json({ ok: true, emailed }, 200, cookies);
  } catch (err) {
    console.error(err);
    return json({ error: "We couldn't save that just now. Please try again in a minute." }, 503);
  }
};

export const config = { path: "/api/member/review" };
