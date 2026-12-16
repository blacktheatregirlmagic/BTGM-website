// Every 5 minutes: puts scheduled Feed posts that are due on the Feed (see _scheduled.mjs).
// Scheduled functions run only on the published site, never on deploy previews; "Post now" in the app
// publishes one by hand. Status shows in app_jobs as "scheduled-posts".
import { configured } from "./_members.mjs";
import { notSetUp, jobReport } from "./_team.mjs";
import { publishDue } from "./_scheduled.mjs";

const JOB = "scheduled-posts";

export default async () => {
  if (!configured()) return;
  try {
    const out = await publishDue();
    if (out.posted || out.failed) await jobReport(JOB, { ok: !out.failed, error: out.failed ? `${out.failed} scheduled post(s) didn't go up` : "", detail: out });
  } catch (err) {
    if (notSetUp(err)) return; // supabase/scheduled-posts.sql hasn't run yet
    console.error("scheduled posts", err);
    await jobReport(JOB, { ok: false, error: err.message });
  }
};

export const config = { schedule: "*/5 * * * *" };
