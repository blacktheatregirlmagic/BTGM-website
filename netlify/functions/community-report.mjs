// POST /api/community/report { kind: post|comment, id, file, reason }
// GET  /api/community/report       her own reports from the last 90 days, with where each one stands
// Any member can report a post, comment or file. The team sees reports in the Team tab and gets an email.
// The person reported is never told who reported her. The reporter sees only Received, Being reviewed
// or Closed: never what the team did about it or who reviewed it, and no promised timeline.
import { json, sameSite, readBody, sendEmail, isEmail, oneLine } from "./_members.mjs";
import { q, insert, who, isUuid, clean, teamAlert, plainMentions } from "./_community.mjs";
import { notSetUp } from "./_team.mjs";

export const reportStage = (r) => (r.resolved_at || r.status === "resolved" ? "Closed" : r.status === "reviewing" ? "Being reviewed" : "Received");

export default async (req) => {
  if (req.method === "GET") {
    const s = await who(req).catch(() => null);
    if (!s) return json({ error: "Please sign in again." }, 401);
    try {
      const since = new Date(Date.now() - 90 * 24 * 3600 * 1000).toISOString();
      const rows = await q(`/rest/v1/community_reports?member_id=eq.${s.me.id}&created_at=gte.${since}&select=*&order=created_at.desc&limit=30`);
      const items = rows.map((r) => {
        const words = String(r.snapshot || "").split("\n")[0];
        return { id: r.id, kind: r.target_kind, file: !!r.about_file, at: r.created_at, stage: reportStage(r), what: words.length > 80 ? `${words.slice(0, 77)}...` : words };
      });
      return json({ items }, 200, s.cookies);
    } catch (err) {
      console.error(err);
      return json({ error: "Your reports aren't available right now." }, 503, s.cookies);
    }
  }
  if (req.method !== "POST" || !sameSite(req)) return json({ error: "Bad request" }, 400);
  let cookies = [];
  try {
    const s = await who(req);
    if (!s) return json({ error: "Please sign in again." }, 401);
    const { me } = s;
    cookies = s.cookies;
    const f = await readBody(req);
    const kind = f.kind === "comment" ? "comment" : f.kind === "post" ? "post" : "";
    if (!kind || !isUuid(f.id)) return json({ error: "Bad request" }, 400, cookies);
    const open = await q(`/rest/v1/community_reports?member_id=eq.${me.id}&target_id=eq.${f.id}&resolved_at=is.null&select=id`);
    if (open.length) return json({ ok: true }, 200, cookies);
    // Keep the words as they are now, so a later edit never changes what the team reviews.
    const [t] = await q(`/rest/v1/${kind === "post" ? "community_posts" : "community_comments"}?id=eq.${f.id}&select=body${kind === "post" ? ",link_url" : ""}`);
    const report = { member_id: me.id, target_kind: kind, target_id: f.id, about_file: !!f.file, reason: clean(f.reason, 500) };
    const snapshot = t ? [plainMentions(t.body), t.link_url].filter(Boolean).join("\n") : "";
    try {
      await insert("community_reports", { ...report, snapshot });
    } catch (err) {
      if (!notSetUp(err)) throw err;
      await insert("community_reports", report);
    }
    const team = (process.env.BTGM_TEAM_EMAIL || "admin@blacktheatregirlmagic.com").trim();
    if (isEmail(team)) {
      await sendEmail(team, "BTGM community report", `${oneLine(me.name) || "A member"} reported a ${f.file ? "file in a " : ""}${kind}.\n\nReason: ${clean(f.reason, 500) || "none given"}\n\nReview it in the Team tab of the member space.`).catch((err) => console.error(err));
    }
    await teamAlert(`New community report: a ${f.file ? "file in a " : ""}${kind}`, "/members/home#team");
    return json({ ok: true }, 200, cookies);
  } catch (err) {
    console.error(err);
    return json({ error: "That didn't send. Please try again, or email admin@blacktheatregirlmagic.com." }, 503, cookies);
  }
};

export const config = { path: "/api/community/report" };
