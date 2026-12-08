// Daily: files shared in Opportunity Board threads clear out 7 days after the posting's deadline
// (30 days after upload when the posting gave no date). The comment text stays.
// Post drafts nobody has touched for 90 days are deleted, with photos only they used.
import { q, removeFiles, mediaPaths } from "./_community.mjs";
import { notSetUp } from "./_team.mjs";
import { DRAFT_DAYS } from "./community-drafts.mjs";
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
  try {
    const before = new Date(Date.now() - DRAFT_DAYS * 24 * 3600 * 1000).toISOString();
    const old = await q(`/rest/v1/community_drafts?updated_at=lt.${before}&select=id,member_id,media&limit=500`);
    for (const d of old) {
      const paths = mediaPaths([d]);
      if (paths.length) {
        const posts = await q(`/rest/v1/community_posts?member_id=eq.${d.member_id}&select=media&order=created_at.desc&limit=500`);
        const keep = new Set(mediaPaths(posts));
        const gone = paths.filter((p) => !keep.has(p));
        if (gone.length) await removeFiles(gone);
      }
      await q(`/rest/v1/community_drafts?id=eq.${d.id}`, { method: "DELETE" });
    }
    if (old.length) console.log(`Deleted ${old.length} old drafts`);
  } catch (err) {
    if (!notSetUp(err)) console.error(err);
  }
};

export const config = { schedule: "41 9 * * *" }; // daily, 4:41 AM Eastern
