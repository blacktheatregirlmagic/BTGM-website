// Scheduled: every hour. A request that has been "Waiting to confirm" for 48 hours with no
// answer is declined, and the can't-confirm email goes out on its own.
// Scheduled functions only run on the published site, never on deploy previews.
// Run it by hand from Netlify (Functions > member-waiting-check > Run now).
import { configured, listMembers, updateMember, sendCantConfirm, WAIT_HOURS } from "./_members.mjs";

export default async () => {
  if (!configured()) return;
  const cutoff = new Date(Date.now() - WAIT_HOURS * 3600_000).toISOString();
  const due = await listMembers(
    `status=eq.waiting&waiting_since=lt.${encodeURIComponent(cutoff)}&select=*&order=waiting_since.asc&limit=50`
  );
  for (const row of due) {
    try {
      // Decline first so a failed email is never sent twice
      const updated = await updateMember(row.id, {
        status: "declined", decided_at: new Date().toISOString(),
        review_note: [row.review_note, `Can't-confirm email sent automatically after ${WAIT_HOURS} hours.`].filter(Boolean).join(" · "),
      });
      await sendCantConfirm(updated);
    } catch (err) {
      console.error(`waiting check ${row.id}:`, err);
    }
  }
};

export const config = { schedule: "17 * * * *" }; // hourly at :17 UTC
