// Once a day (8:30 AM Eastern in winter, 9:30 in summer): keeps the Sender group "BTGM members" the same as
// the approved member list, so the Monday email reaches current members only. See _sender.mjs.
// Status shows in app_jobs as "member-list-sync".
import { configured, listMembers } from "./_members.mjs";
import { jobReport } from "./_team.mjs";
import { senderOn, syncMembers } from "./_sender.mjs";

const JOB = "member-list-sync";

export default async () => {
  if (!configured() || !senderOn()) return;
  try {
    const members = await listMembers("status=eq.approved&select=email,name&limit=10000");
    if (!members.length) throw new Error("The member list came back empty, so nothing was changed in Sender");
    const out = await syncMembers(members);
    console.log("member list sync", JSON.stringify(out));
    await jobReport(JOB, { ok: true, detail: out });
  } catch (err) {
    console.error("member list sync", err);
    await jobReport(JOB, { ok: false, error: err.message });
  }
};

export const config = { schedule: "30 13 * * *" };
