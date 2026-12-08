// Team tools shared by several functions: the member history (member_events) and background job status (app_jobs).
// Both tables come from supabase/team-tools.sql. Until that runs, every call here quietly does nothing,
// so the app works the same as before.
import { sb } from "./_members.mjs";

// A Supabase error that only means "that column or table isn't there yet".
export const notSetUp = (err) => /schema cache|does not exist|PGRST20[45]|42P01|42703/i.test(String(err?.message || err || ""));

// Who may remove or restore a member: superadmins only. Mandi Jo is the owner (members.team_role = 'owner',
// set once in supabase/team-tools.sql), and she designates the other superadmins in the app (team_role = 'superadmin').
// Only the owner can designate or undesignate. Before the SQL runs nobody has a role, so nobody can remove.
export const isOwner = (me) => !!me?.is_team && me.team_role === "owner";
export const canRemove = (me) => !!me?.is_team && (me.team_role === "owner" || me.team_role === "superadmin");

export const EVENT_ACTIONS = ["removed", "restored", "muted", "unmuted", "post_hidden", "post_unhidden", "comment_hidden", "comment_unhidden", "superadmin_added", "superadmin_removed"];

// Best effort: a history line that can't be written never blocks the action it records.
export async function logEvent(memberId, action, actorId, reason = "", detail = {}) {
  if (!memberId || !EVENT_ACTIONS.includes(action)) return false;
  try {
    const r = await sb("/rest/v1/member_events", {
      method: "POST",
      body: { member_id: memberId, action, actor_id: actorId || null, reason: String(reason || "").slice(0, 500), detail },
      headers: { Prefer: "return=minimal" },
    });
    if (!r.ok && !notSetUp(r.data?.message || r.data?.code)) console.error("member event", r.status, r.data?.message);
    return r.ok;
  } catch (err) {
    console.error("member event", err);
    return false;
  }
}

// Returns null when the history table isn't set up yet, so the page can say so.
export async function eventsFor(memberId) {
  const r = await sb(`/rest/v1/member_events?member_id=eq.${memberId}&select=*&order=created_at.desc&limit=200`);
  if (!r.ok) {
    if (notSetUp(r.data?.message || r.data?.code) || r.status === 404) return null;
    throw new Error(`member events ${r.status}`);
  }
  return r.data || [];
}

// Background job report for the team: when it last ran, last worked, and why it last failed.
export async function jobReport(name, { ok, error = "", detail } = {}) {
  const now = new Date().toISOString();
  const row = { name, last_run_at: now };
  if (ok) Object.assign(row, { last_ok_at: now, last_error: "" });
  else Object.assign(row, { last_error: String(error || "Unknown error").slice(0, 300), last_error_at: now });
  if (detail) row.detail = detail;
  try {
    await sb("/rest/v1/app_jobs?on_conflict=name", { method: "POST", body: row, headers: { Prefer: "resolution=merge-duplicates,return=minimal" } });
  } catch (err) {
    console.error("job report", err);
  }
}

export async function jobStatus(name) {
  try {
    const r = await sb(`/rest/v1/app_jobs?name=eq.${encodeURIComponent(name)}&select=*`);
    return r.ok ? r.data?.[0] || null : null;
  } catch {
    return null;
  }
}
