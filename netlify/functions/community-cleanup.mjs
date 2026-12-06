// Daily: files shared in Opportunity Board threads clear out 7 days after the posting's deadline
// (30 days after upload when the posting gave no date). The comment text stays.
import { q, removeFiles, mediaPaths } from "./_community.mjs";
import { configured } from "./_members.mjs";

export default async () => {
  if (!configured()) return;
  try {
    const rows = await q(`/rest/v1/community_comments?expires_at=lt.${new Date().toISOString()}&media_cleared=eq.false&select=id,media&limit=500`);
    for (const r of rows) {
      const paths = mediaPaths([r]);
      if (paths.length) await removeFiles(paths);
      await q(`/rest/v1/community_comments?id=eq.${r.id}`, { method: "PATCH", body: { media: [], media_cleared: true } });
    }
    if (rows.length) console.log(`Cleared files from ${rows.length} thread comments`);
  } catch (err) {
    console.error(err);
  }
};

export const config = { schedule: "41 9 * * *" }; // daily, 4:41 AM Eastern
