// BTGM team only: the member list, each member's profile and history, and the remove and restore controls.
// GET  /api/team/members                       everyone on the member list, any status (the page searches and filters),
//                                              and whether the Instagram sync is on and working
// GET  /api/team/members?id=<member>           her profile as the team sees it, plus her history
// POST /api/team/members { action: "remove", id, reason }    removes her access (status removed)
// POST /api/team/members { action: "restore", id, reason }   gives it back (status approved)
//
// Removing: she is signed out the next time she taps anything, a new sign-in link won't work, she can't be
// re-invited, and her profile leaves the network. Her posts and comments stay unless the team hides them.
// Nothing is emailed to her. Team accounts can't be removed here. Who may remove: see canRemove in _team.mjs.
// The history shows what the member list records (added, approved, guidelines, beta phases, a pause in place,
// hidden posts, reports) plus every remove, restore, pause and hide from the day supabase/team-tools.sql runs.
// It never makes up events that weren't recorded. Members never see any of this.
import { json, sameSite, readBody, listMembers, updateMember, memberLabel } from "./_members.mjs";
import { q, who, isUuid, clean, profileFor, signedUrls, plainMentions } from "./_community.mjs";
import { canRemove, isOwner, logEvent, eventsFor, jobStatus } from "./_team.mjs";
import { syncOn, JOB as IG_JOB } from "./instagram-sync.mjs";

const STATUS_WORDS = { approved: "Member", pending: "Asked to join", waiting: "Waiting to confirm", declined: "Declined", removed: "Removed" };
const ACTION_WORDS = {
  removed: "Removed from the network", restored: "Access restored", muted: "Posting paused", unmuted: "Posting pause lifted",
  post_hidden: "A post was hidden", post_unhidden: "A post was unhidden", comment_hidden: "A comment was hidden", comment_unhidden: "A comment was unhidden",
  superadmin_added: "Made a superadmin", superadmin_removed: "Superadmin role taken off",
};
const ROLE_WORDS = { owner: "Owner", superadmin: "Superadmin" };
const snip = (s, n = 90) => { const t = plainMentions(s || "").replace(/\s+/g, " ").trim(); return t.length > n ? `${t.slice(0, n - 3)}...` : t; };

export default async (req) => {
  if (req.method !== "GET" && !sameSite(req)) return json({ error: "Bad request" }, 400);
  let cookies = [];
  try {
    const s = await who(req);
    if (!s) return json({ error: "Please sign in again." }, 401);
    const { me } = s;
    cookies = s.cookies;
    if (!me.is_team) return json({ error: "Only the BTGM team can see the member list." }, 403, cookies);

    if (req.method === "GET") {
      const id = new URL(req.url).searchParams.get("id");
      if (!id) {
        const everyone = await listMembers(`select=*&order=name.asc&limit=5000`);
        const names = new Map(everyone.map((m) => [m.id, m.name || m.email]));
        const urls = await signedUrls(everyone.map((m) => (m.profile?.photo?.v)).filter(Boolean)).catch(() => ({}));
        const items = everyone.map((m) => ({
          id: m.id, name: m.name || "", email: m.email, status: m.status, statusLabel: STATUS_WORDS[m.status] || m.status,
          label: m.is_team ? "BTGM team" : memberLabel(m) || (m.source === "invite" ? "Invited" : m.source === "request" ? "Asked to join" : ""),
          invitedBy: m.invited_by ? names.get(m.invited_by) || "a member" : "",
          region: m.profile?.home_region?.v || "", added: m.created_at, lastSeen: m.last_seen_at || null,
          paused: !!m.muted_until && new Date(m.muted_until) > new Date(), team: !!m.is_team,
          role: (m.is_team && ROLE_WORDS[m.team_role]) || "",
          photo: urls[m.profile?.photo?.v] || null,
        }));
        // Instagram sync status for the team (never the token itself)
        const j = syncOn() ? await jobStatus(IG_JOB) : null;
        const instagram = { on: syncOn(), started: j?.detail?.since || null, lastOk: j?.last_ok_at || null,
          error: j?.last_error ? { text: j.last_error, at: j.last_error_at } : null, posted: j?.detail?.posted || 0, collabError: j?.detail?.collabError || "" };
        return json({ items, canRemove: canRemove(me), isOwner: isOwner(me), instagram }, 200, cookies);
      }

      if (!isUuid(id)) return json({ error: "Not found" }, 404, cookies);
      const [m] = await listMembers(`id=eq.${id}&select=*`);
      if (!m) return json({ error: "Not found" }, 404, cookies);
      const urls = await signedUrls([m.profile?.photo?.v].filter(Boolean)).catch(() => ({}));
      const profile = profileFor(m, me, urls);

      const [posts, comments, events] = await Promise.all([
        q(`/rest/v1/community_posts?member_id=eq.${id}&select=id,body,hidden,created_at&order=created_at.desc&limit=500`),
        q(`/rest/v1/community_comments?member_id=eq.${id}&select=id,hidden,created_at&order=created_at.desc&limit=1000`),
        eventsFor(id),
      ]);
      const targets = [...posts.map((p) => p.id), ...comments.map((c) => c.id)];
      const reports = targets.length ? await q(`/rest/v1/community_reports?target_id=in.(${targets.join(",")})&select=target_kind,target_id,reason,created_at,resolved_at&order=created_at.desc&limit=200`) : [];
      const people = new Set([m.invited_by, m.decided_by, ...(events || []).map((e) => e.actor_id)].filter(isUuid));
      const named = people.size ? await listMembers(`id=in.(${[...people].join(",")})&select=id,name,email`) : [];
      const nameOf = (x) => { const p = named.find((n) => n.id === x); return p ? p.name || p.email : ""; };

      // Each line: when, what, who did it (when recorded), why (when recorded)
      const lines = [];
      const add = (at, what, by = "", why = "") => at && lines.push({ at, what, by, why });
      add(m.created_at, m.source === "founding" ? "Added as a Founding Member" : m.source === "invite" ? "Invited to join" : m.source === "request" ? "Asked to join" : "Added to the member list", m.invited_by ? nameOf(m.invited_by) : "");
      if (m.waiting_since) add(m.waiting_since, "Marked waiting to confirm", "", m.review_note || "");
      if (m.decided_at) add(m.decided_at, m.status === "declined" ? "Declined" : "Request approved", nameOf(m.decided_by));
      if (m.guidelines_at) add(m.guidelines_at, "Agreed to the community guidelines");
      const b = m.beta || {};
      if (b.p1) add(b.p1, "Beta Phase 1 complete");
      if (b.p2) add(b.p2, "Beta Phase 2 complete");
      if (b.p3) add(b.p3, "Beta Phase 3 complete");
      for (const e of events || []) {
        const what = ACTION_WORDS[e.action] || e.action;
        const extra = e.action === "muted" ? (e.detail?.days ? ` for ${e.detail.days} days` : " until the team lifts it") : "";
        add(e.created_at, what + extra, nameOf(e.actor_id), e.reason);
      }
      for (const r of reports) add(r.created_at, `Her ${r.target_kind} was reported${r.resolved_at ? " (resolved)" : ""}`, "", r.reason);
      lines.sort((x, y) => y.at.localeCompare(x.at));

      const hiddenPosts = posts.filter((p) => p.hidden).map((p) => ({ id: p.id, at: p.created_at, text: snip(p.body) }));
      return json({
        member: {
          id: m.id, name: m.name, email: m.email, status: m.status, statusLabel: STATUS_WORDS[m.status] || m.status, team: !!m.is_team,
          label: m.is_team ? "BTGM team" : memberLabel(m), role: (m.is_team && ROLE_WORDS[m.team_role]) || "", lastSeen: m.last_seen_at || null, lastLink: m.last_link_at || null,
          pausedUntil: m.muted_until && new Date(m.muted_until) > new Date() ? m.muted_until : null,
        },
        profile,
        counts: { posts: posts.length, comments: comments.length, hiddenPosts: hiddenPosts.length, hiddenComments: comments.filter((c) => c.hidden).length },
        hiddenPosts: hiddenPosts.slice(0, 10),
        history: lines,
        historyReady: events !== null,
        canRemove: canRemove(me) && !m.is_team && m.id !== me.id,
        canDesignate: isOwner(me) && !!m.is_team && m.id !== me.id && m.team_role !== "owner" && m.status === "approved",
      }, 200, cookies);
    }

    if (req.method !== "POST") return json({ error: "Use GET or POST" }, 405, cookies);
    const f = await readBody(req);
    if (f.action === "designate" || f.action === "undesignate") {
      if (!isUuid(f.id)) return json({ error: "Bad request" }, 400, cookies);
      if (!isOwner(me)) return json({ error: "Only Mandi Jo can name superadmins." }, 403, cookies);
      const [t] = await listMembers(`id=eq.${f.id}&select=*`);
      if (!t) return json({ error: "Not found" }, 404, cookies);
      if (!t.is_team || t.id === me.id || t.team_role === "owner") return json({ error: "Only another BTGM team account can be a superadmin." }, 400, cookies);
      const on = f.action === "designate";
      if (on && t.status !== "approved") return json({ error: "Only a current team member can be a superadmin." }, 400, cookies);
      if ((t.team_role === "superadmin") !== on) {
        await updateMember(t.id, { team_role: on ? "superadmin" : null });
        await logEvent(t.id, on ? "superadmin_added" : "superadmin_removed", me.id, clean(f.reason, 500));
      }
      return json({ ok: true, role: on ? "Superadmin" : "" }, 200, cookies);
    }
    if (!["remove", "restore"].includes(f.action) || !isUuid(f.id)) return json({ error: "Bad request" }, 400, cookies);
    if (!canRemove(me)) return json({ error: "Only Mandi Jo and the superadmins she names can remove or restore members." }, 403, cookies);
    const reason = clean(f.reason, 500);
    if (reason.length < 3) return json({ error: "Write the reason. It goes in her team-only history." }, 400, cookies);
    const [m] = await listMembers(`id=eq.${f.id}&select=id,status,is_team`);
    if (!m) return json({ error: "Not found" }, 404, cookies);
    if (m.is_team || m.id === me.id) return json({ error: "Team accounts can't be removed here." }, 400, cookies);
    if (f.action === "remove") {
      if (m.status === "removed") return json({ ok: true, status: "removed" }, 200, cookies);
      if (m.status !== "approved") return json({ error: "Only a current member can be removed. Use the review queue for requests." }, 400, cookies);
      await updateMember(m.id, { status: "removed" });
      await logEvent(m.id, "removed", me.id, reason, { from: m.status });
      return json({ ok: true, status: "removed" }, 200, cookies);
    }
    if (m.status !== "removed") return json({ error: "Only a removed member can be restored." }, 400, cookies);
    await updateMember(m.id, { status: "approved" });
    await logEvent(m.id, "restored", me.id, reason);
    return json({ ok: true, status: "approved" }, 200, cookies);
  } catch (err) {
    console.error(err);
    return json({ error: "That didn't load. Please try again." }, 503, cookies);
  }
};

export const config = { path: "/api/team/members" };
