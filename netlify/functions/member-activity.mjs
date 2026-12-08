// GET /api/member/activity
// BTGM team only. Who has signed in to the member space, and who has access but hasn't yet.
//
// What the member list records:
//   last_seen_at  her last visit: set when she opens an emailed sign-in link (member-verify)
//                 and when she comes back on a saved sign-in (signedIn in _members, about
//                 once an hour of use). Return visits count from the day that went live.
//   last_link_at  the last time a sign-in link was emailed to her
// "Never signed in" means she has never opened a link, so she has never visited either.
// Nothing here is shown to members or the public: the team sees names and emails, like the review queue.
import { json, configured, signedIn, listMembers, listInterest, memberLabel } from "./_members.mjs";

const DAY = 24 * 60 * 60 * 1000;

export default async (req) => {
  if (req.method !== "GET") return json({ error: "Use GET" }, 405);
  if (!configured()) return json({ error: "Not switched on yet." }, 503);
  try {
    const s = await signedIn(req);
    if (!s) return json({ error: "Please sign in again." }, 401);
    const { member, cookies } = s;
    if (!member.is_team) return json({ error: "Only the BTGM team can see member activity." }, 403, cookies);

    const [everyone, taps] = await Promise.all([
      listMembers(
        `status=eq.approved&select=id,name,email,source,founding_leader,is_team,invited_by,created_at,last_seen_at,last_link_at&order=created_at.asc&limit=5000`
      ),
      listInterest(),
    ]);

    // Names for "Invited by", and taps per member
    const nameOf = new Map(everyone.map((m) => [m.id, m.name || m.email]));
    const tapsOf = new Map();
    for (const t of taps) {
      const c = tapsOf.get(t.member_id) || { interested: 0, going: 0 };
      if (t.kind in c) c[t.kind]++;
      tapsOf.set(t.member_id, c);
    }
    const inviterIds = everyone.filter((m) => m.invited_by).map((m) => m.invited_by).filter((id) => !nameOf.has(id));
    if (inviterIds.length) {
      const more = await listMembers(`id=in.(${[...new Set(inviterIds)].join(",")})&select=id,name,email`);
      for (const m of more) nameOf.set(m.id, m.name || m.email);
    }

    const now = Date.now();
    const rows = everyone.map((m) => {
      const t = tapsOf.get(m.id) || { interested: 0, going: 0 };
      return {
        id: m.id,
        name: m.name,
        email: m.email,
        group: m.is_team ? "team" : m.source,
        label: m.is_team ? "BTGM team" : memberLabel(m) || (m.source === "invite" ? "Invited" : m.source === "request" ? "Asked to join" : ""),
        invitedBy: m.invited_by ? nameOf.get(m.invited_by) || "a member" : "",
        added: m.created_at,
        lastSeen: m.last_seen_at || null,
        lastLink: m.last_link_at || null,
        interested: t.interested,
        going: t.going,
      };
    });

    const signedInRows = rows.filter((r) => r.lastSeen).sort((a, b) => b.lastSeen.localeCompare(a.lastSeen));
    const neverRows = rows.filter((r) => !r.lastSeen);
    const since = (iso, days) => !!iso && now - new Date(iso).getTime() <= days * DAY;

    // Signed in out of total, for each way in
    const groups = {};
    for (const r of rows) {
      const g = (groups[r.group] ||= { total: 0, signedIn: 0 });
      g.total++;
      if (r.lastSeen) g.signedIn++;
    }

    const approvedIds = new Set(everyone.map((m) => m.id));
    const liveTaps = taps.filter((t) => approvedIds.has(t.member_id));
    const summary = {
      approved: rows.length,
      signedIn: signedInRows.length,
      never: neverRows.length,
      last7: signedInRows.filter((r) => since(r.lastSeen, 7)).length,
      neverLinkSent: neverRows.filter((r) => r.lastLink).length,
      tappedMembers: new Set(liveTaps.map((t) => t.member_id)).size,
      interestedTaps: liveTaps.filter((t) => t.kind === "interested").length,
      goingTaps: liveTaps.filter((t) => t.kind === "going").length,
      groups,
    };

    return json({ summary, signedIn: signedInRows, never: neverRows, asOf: new Date(now).toISOString() }, 200, cookies);
  } catch (err) {
    console.error(err);
    return json({ error: "We couldn't load member activity just now. Please try again in a minute." }, 503);
  }
};

export const config = { path: "/api/member/activity" };
