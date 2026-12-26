// Every Sunday (5 PM Eastern in winter, 6 PM in summer): writes Monday's email from the live board, saves it in
// Sender as a DRAFT to the "BTGM members" group, and emails the team that it's ready. It never sends to members:
// someone on the team checks it in Sender and presses send. Status shows in app_jobs as "monday-email".
import { configured, sendEmail, isEmail } from "./_members.mjs";
import { todayISO } from "./_notion.mjs";
import { loadPostings } from "./opportunities.mjs";
import { jobReport } from "./_team.mjs";
import { addDays, buildDigest, niceDay } from "./_digest.mjs";
import { senderOn, membersGroup, campaignNamed, saveDraft } from "./_sender.mjs";

const JOB = "monday-email";
export const FIRST_ISSUE = "2027-01-04"; // the Monday after the founding members' emails go out

export default async () => {
  if (!configured() || !senderOn()) return;
  const monday = addDays(todayISO(), 1);
  if (monday < FIRST_ISSUE) return;
  const team = process.env.BTGM_TEAM_EMAIL || "admin@blacktheatregirlmagic.com";
  const title = `Monday email, ${niceDay(monday, { month: "short", day: "numeric", year: "numeric" })}`;
  try {
    if (await campaignNamed(title)) return; // already written, and maybe edited: leave it alone
    const { items } = await loadPostings();
    const d = buildDigest(items, monday);
    if (!d) throw new Error("No paid postings on the board to put in it");
    await saveDraft({ title, subject: d.subject, preheader: d.preheader, html: d.html, group: await membersGroup() });
    await jobReport(JOB, { ok: true, detail: { issue: monday, picks: d.picks.length, closing: d.closing.length } });
    if (isEmail(team)) {
      await sendEmail(team, `Ready to check: ${title}`, [
        "The Monday email is saved in Sender as a draft. It has not been sent to members.", "",
        `To send it: open https://app.sender.net, go to Campaigns, open "${title}", read it, and schedule it for Monday at 10 AM Eastern.`, "",
        `Subject: ${d.subject}`, "", d.summary,
      ].join("\n")).catch((err) => console.error("monday email notice", err));
    }
  } catch (err) {
    console.error("monday email", err);
    await jobReport(JOB, { ok: false, error: err.message });
    if (isEmail(team)) await sendEmail(team, `The Monday email wasn't written: ${title}`, `Something went wrong, so there is no draft in Sender this week.\n\n${err.message}`).catch(() => {});
  }
};

export const config = { schedule: "0 22 * * 0" };
