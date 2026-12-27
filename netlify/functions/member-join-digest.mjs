// Scheduled: every hour at :07 UTC. One email to the BTGM team listing the requests to join that
// came in during the last full hour, instead of one email per request. On a busy day (a post that
// takes off) that keeps the team's inbox readable and keeps the email allowance for members'
// sign-in links. No requests in the hour means no email.
// Goes to BTGM_TEAM_NOTIFY_EMAIL if set, otherwise admin@.
// Scheduled functions only run on the published site; use Run now in Netlify to test it.
import { configured, listAllMembers, sendEmail } from "./_members.mjs";
import { jobReport } from "./_team.mjs";

const SHOW = 40; // requests written out in full; the rest are counted

export default async () => {
  if (!configured()) return;
  // The last full hour, e.g. 14:00 to 15:00 for a 15:07 run. Every request falls in exactly one.
  const to = new Date(); to.setUTCMinutes(0, 0, 0);
  const from = new Date(to.getTime() - 3600_000);
  try {
    const rows = await listAllMembers(
      `source=eq.request&created_at=gte.${encodeURIComponent(from.toISOString())}&created_at=lt.${encodeURIComponent(to.toISOString())}` +
      `&select=name,email,social_handle,fb_group_name,note,status,created_at&order=created_at.asc`
    );
    if (!rows.length) return;
    const origin = (process.env.URL || "https://blacktheatregirlmagic.com").replace(/\/+$/, "");
    const lines = [
      rows.length === 1 ? "A new request to join BTGM is waiting for review." : `${rows.length} new requests to join BTGM came in during the last hour.`,
      "",
      `Review them here: ${origin}/members/home`,
      "Review time is 48 hours.",
    ];
    for (const r of rows.slice(0, SHOW)) {
      lines.push(
        "", "----------",
        `Name: ${r.name}`,
        `Email: ${r.email}`,
        `Social: ${r.social_handle || ""}`,
        ...(r.fb_group_name ? [`Facebook group name: ${r.fb_group_name} (founding lane)`] : []),
        "Her note:",
        r.note || "",
      );
    }
    if (rows.length > SHOW) lines.push("", `...and ${rows.length - SHOW} more in the review queue.`);
    const to_ = (process.env.BTGM_TEAM_NOTIFY_EMAIL || "admin@blacktheatregirlmagic.com").trim();
    const subject = rows.length === 1 ? `New join request: ${rows[0].name}` : `${rows.length} new join requests`;
    await sendEmail(to_, subject.replace(/[\r\n]+/g, " ").slice(0, 200), lines.join("\n"), rows.length === 1 ? rows[0].email : undefined);
    await jobReport("join-digest", { ok: true, detail: { lastCount: rows.length, hour: from.toISOString() } });
  } catch (err) {
    console.error("join digest", err);
    await jobReport("join-digest", { ok: false, error: err.message });
  }
};

export const config = { schedule: "7 * * * *" };
