// Shared helpers for the member extras Mandi Jo picked on Dec 8, 2026 (save, search, block or mute,
// report status, broken links, drafts, events, polls, spotlight). Tables are in supabase/team-tools.sql.
// Every helper here keeps the app working before that file runs: no table means "nothing saved yet".
import { sb } from "./_members.mjs";
import { notSetUp } from "./_team.mjs";

// Read rows, or [] when the table doesn't exist yet.
export async function rowsOrNone(path) {
  const r = await sb(path);
  if (r.ok) return r.data || [];
  const err = new Error(`GET ${path.split("?")[0]} ${r.status}: ${r.data?.code || ""} ${r.data?.message || ""}`);
  if (notSetUp(err) || r.status === 404) return [];
  throw err;
}

export const SETUP_NOTE = "This part of the app switches on once the BTGM team finishes setting it up.";

// Who she shouldn't see, and who shouldn't see her.
//   hide:    members whose posts and comments she doesn't see (she muted or blocked them, or they blocked her)
//   blocked: members on either side of a block (no tags, no replies, no profile)
//   muted:   members she muted (no alerts from them)
// The BTGM team can't be blocked or muted, so moderation and announcements always reach members,
// and a team member's view is never filtered (she needs to see everything to moderate).
export async function blocksFor(me) {
  const out = { hide: new Set(), blocked: new Set(), mine: new Map() };
  if (!me?.id) return out;
  const rows = await rowsOrNone(`/rest/v1/community_blocks?or=(member_id.eq.${me.id},other_id.eq.${me.id})&select=member_id,other_id,mode`);
  for (const r of rows) {
    if (r.member_id === me.id) {
      out.mine.set(r.other_id, r.mode);
      if (!me.is_team) out.hide.add(r.other_id);
      if (r.mode === "block") out.blocked.add(r.other_id);
    } else if (r.mode === "block") {
      out.blocked.add(r.member_id);
      if (!me.is_team) out.hide.add(r.member_id);
    }
  }
  return out;
}

// Of these recipients, who muted or blocked the actor (they get no alerts from her), and
// who blocked her or was blocked by her (no tags either way).
export async function silencedBy(actorId, ids) {
  const list = [...new Set(ids)].filter(Boolean);
  if (!actorId || !list.length) return { silenced: new Set(), blocked: new Set() };
  const rows = await rowsOrNone(`/rest/v1/community_blocks?or=(and(other_id.eq.${actorId},member_id.in.(${list.join(",")})),and(member_id.eq.${actorId},other_id.in.(${list.join(",")}),mode.eq.block))&select=member_id,other_id,mode`);
  const silenced = new Set(), blocked = new Set();
  for (const r of rows) {
    if (r.other_id === actorId) { silenced.add(r.member_id); if (r.mode === "block") blocked.add(r.member_id); }
    else blocked.add(r.other_id);
  }
  return { silenced, blocked };
}

export const notIn = (col, set) => (set.size ? `&${col}=not.in.(${[...set].join(",")})` : "");
