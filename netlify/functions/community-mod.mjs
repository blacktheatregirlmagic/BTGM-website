// BTGM team only: moderation for the Feed and posting threads.
// GET  /api/community/mod      open reports (with what was reported) and muted members
// POST /api/community/mod { action, kind, id }        hide | unhide | pin | unpin | confirm | unconfirm
// POST /api/community/mod { action: "mute", member, days, reason }   pause posting (days 0 = until lifted)
// POST /api/community/mod { action: "unmute", member }
// Hides, mutes and their undo are written to the member's team-only history (member_events).
// POST /api/community/mod { action: "resolve", report }
// POST /api/community/mod { action: "channel", id, name, blurb, kind, region, team_only }   add a channel
import { json, sameSite, readBody, listMembers, updateMember } from "./_members.mjs";
import { q, insert, who, isUuid, clean, deliver, followersOf, REGIONS, plainMentions } from "./_community.mjs";
import { channelAlert } from "./community-feed.mjs";
import { logEvent } from "./_team.mjs";

const TABLE = { post: "community_posts", comment: "community_comments" };

export default async (req) => {
  if (req.method !== "GET" && !sameSite(req)) return json({ error: "Bad request" }, 400);
  let cookies = [];
  try {
    const s = await who(req);
    if (!s) return json({ error: "Please sign in again." }, 401);
    const { me } = s;
    cookies = s.cookies;
    if (!me.is_team) return json({ error: "Only the BTGM team can do that." }, 403, cookies);

    if (req.method === "GET") {
      const reports = await q(`/rest/v1/community_reports?resolved_at=is.null&select=*&order=created_at.asc&limit=100`);
      const postIds = reports.filter((r) => r.target_kind === "post").map((r) => r.target_id);
      const comIds = reports.filter((r) => r.target_kind === "comment").map((r) => r.target_id);
      const posts = postIds.length ? await q(`/rest/v1/community_posts?id=in.(${postIds.join(",")})&select=*`) : [];
      const coms = comIds.length ? await q(`/rest/v1/community_comments?id=in.(${comIds.join(",")})&select=id,member_id,body,hidden,target_kind,target_id`) : [];
      const targets = new Map([...posts, ...coms].map((t) => [t.id, t]));
      const ids = [...reports.map((r) => r.member_id), ...[...targets.values()].map((t) => t.member_id)];
      const people = ids.length ? await listMembers(`id=in.(${[...new Set(ids)].join(",")})&select=id,name,email`) : [];
      const name = (id) => people.find((p) => p.id === id)?.name || "Member";
      const items = reports.map((r) => {
        const t = targets.get(r.target_id);
        return {
          id: r.id, at: r.created_at, kind: r.target_kind, file: r.about_file, reason: r.reason, by: name(r.member_id),
          asReported: r.snapshot && (!t || r.snapshot !== [plainMentions(t.body), t.link_url].filter(Boolean).join("\n")) ? r.snapshot : null,
          target: t ? { id: t.id, author: name(t.member_id), authorId: t.member_id, body: t.body, hidden: t.hidden, edited: t.edited_at || null,
            where: r.target_kind === "post" ? `post-${t.id}` : t.target_kind === "post" ? `post-${t.target_id}` : `posting-${String(t.target_id).replace(/-/g, "")}` } : null,
        };
      });
      const muted = await listMembers(`muted_until=gt.${new Date().toISOString()}&select=id,name,muted_until`);
      return json({ reports: items, muted }, 200, cookies);
    }

    if (req.method !== "POST") return json({ error: "Use GET or POST" }, 405, cookies);
    const f = await readBody(req);
    const a = f.action;
    if (["hide", "unhide", "pin", "unpin", "confirm", "unconfirm"].includes(a)) {
      const table = TABLE[f.kind];
      if (!table || !isUuid(f.id) || (a.endsWith("confirm") && f.kind !== "comment")) return json({ error: "Bad request" }, 400, cookies);
      const field = a.replace(/^un/, "");
      const col = field === "hide" ? "hidden" : field === "pin" ? "pinned" : "confirmed";
      const [row] = await q(`/rest/v1/${table}?id=eq.${f.id}`, { method: "PATCH", body: { [col]: !a.startsWith("un") }, headers: { Prefer: "return=representation" } });
      if (row && a === "confirm") {
        const url = row.target_kind === "post" ? `/members/home#post-${row.target_id}` : `/members/home#posting-${String(row.target_id).replace(/-/g, "")}`;
        const items = [{ memberId: row.member_id, category: "reply", text: "BTGM confirmed your answer in a thread. Thank you!", url }];
        if (row.target_kind === "posting") {
          const { followers } = await followersOf("posting", row.target_id);
          for (const fid of followers) items.push({ memberId: fid, category: "oppUpdate", text: `BTGM confirmed an answer on a posting you follow: "${row.body.slice(0, 60)}"`, url });
        }
        await deliver(items, me.id);
      }
      if (row && a === "hide") {
        const where = f.kind === "post" ? "post" : "comment";
        await deliver([{ memberId: row.member_id, category: "account", text: `The BTGM team hid one of your ${where}s. Questions? Email admin@blacktheatregirlmagic.com.`, url: "/members/home#feed" }], me.id);
      }
      if (row && a === "pin" && f.kind === "post" && !row.hidden) await channelAlert(row, me, true);
      if (row && (a === "hide" || a === "unhide")) await logEvent(row.member_id, `${f.kind}_${a === "hide" ? "hidden" : "unhidden"}`, me.id, clean(f.reason, 500), { id: row.id, at: row.created_at });
      return json({ ok: true }, 200, cookies);
    }
    if (a === "mute" || a === "unmute") {
      if (!isUuid(f.member)) return json({ error: "Bad request" }, 400, cookies);
      const days = Math.max(0, Math.min(365, +f.days || 0));
      const until = a === "unmute" ? null : new Date(Date.now() + (days || 3650) * 86400000).toISOString();
      await updateMember(f.member, { muted_until: until });
      await logEvent(f.member, a === "mute" ? "muted" : "unmuted", me.id, clean(f.reason, 500), a === "mute" ? { days: days || null, until } : {});
      return json({ ok: true, until }, 200, cookies);
    }
    if (a === "resolve") {
      if (!isUuid(f.report)) return json({ error: "Bad request" }, 400, cookies);
      await q(`/rest/v1/community_reports?id=eq.${f.report}`, { method: "PATCH", body: { resolved_at: new Date().toISOString(), resolved_by: me.id } });
      return json({ ok: true }, 200, cookies);
    }
    if (a === "channel") {
      const name = clean(f.name, 60);
      const kind = f.kind === "city" ? "city" : "national";
      const id = (kind === "city" ? "city-" : "") + name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
      if (name.length < 2 || id.length < 3) return json({ error: "Give the channel a name." }, 400, cookies);
      if (kind === "city" && !REGIONS.includes(f.region)) return json({ error: "Pick the region this city is in." }, 400, cookies);
      const row = await insert("community_channels", { id, name, blurb: clean(f.blurb, 160), kind, region: kind === "city" ? f.region : null, team_only: !!f.team_only, sort: kind === "city" ? 150 : 60 });
      return json({ ok: true, channel: row }, 200, cookies);
    }
    return json({ error: "Bad request" }, 400, cookies);
  } catch (err) {
    console.error(err);
    return json({ error: "That didn't save. Please try again." }, 503, cookies);
  }
};

export const config = { path: "/api/community/mod" };
