// Community events calendar: shows, workshops and meetups.
// Members suggest an event; it shows only after the BTGM team approves it. Events from the team show at once.
// Nobody gets an alert when an event is added (members can turn alerts on later if the team wants).
// GET  /api/community/events                 upcoming approved events, her own suggestions, and (team) the review queue
// POST /api/community/events { title, kind, starts_at, ends_at?, place, region?, link?, details }   suggest
// POST /api/community/events { review: id, decision: approve|decline, note? }                         team only
// POST /api/community/events { delete: id }                                                           her own, or team
import { json, sameSite, readBody, oneLine } from "./_members.mjs";
import { q, who, clean, isUuid, canPost, firstUrl, authors, REGIONS, deliver, teamAlert } from "./_community.mjs";
import { notSetUp } from "./_team.mjs";
import { rowsOrNone, blocksFor, notIn, SETUP_NOTE } from "./_extras.mjs";

export const EVENT_KINDS = ["show", "workshop", "meetup", "other"];
const PENDING_PER_MEMBER = 5;
const YEAR = 366 * 24 * 3600 * 1000;

export function cleanEvent(f, now = Date.now()) {
  const title = oneLine(clean(f.title, 120));
  if (title.length < 3) return [null, "Give the event a name."];
  const start = Date.parse(f.starts_at || "");
  if (!Number.isFinite(start)) return [null, "Add the date and start time."];
  if (start < now - 3600 * 1000) return [null, "That date has already passed."];
  if (start > now + YEAR) return [null, "Events can be added up to a year ahead."];
  let end = f.ends_at ? Date.parse(f.ends_at) : NaN;
  if (f.ends_at && (!Number.isFinite(end) || end <= start)) return [null, "The end time needs to be after the start."];
  if (Number.isFinite(end) && end - start > 14 * 24 * 3600 * 1000) return [null, "For runs longer than two weeks, add the opening night as its own event."];
  const link = firstUrl(f.link);
  if (f.link && !/^https:\/\//i.test(link)) return [null, "Links need to start with https://"];
  return [{
    title,
    kind: EVENT_KINDS.includes(f.kind) ? f.kind : "other",
    starts_at: new Date(start).toISOString(),
    ends_at: Number.isFinite(end) ? new Date(end).toISOString() : null,
    place: oneLine(clean(f.place, 160)),
    region: REGIONS.includes(f.region) ? f.region : null,
    link: link || null,
    details: clean(f.details, 1000),
  }];
}

async function shape(rows, me) {
  const people = await authors(rows.map((r) => r.member_id));
  return rows.map((r) => {
    const by = people.get(r.member_id);
    return {
      id: r.id, title: r.title, kind: r.kind, starts_at: r.starts_at, ends_at: r.ends_at, place: r.place, region: r.region,
      link: r.link, details: r.details, status: r.status, created_at: r.created_at,
      by: by ? { id: by.id, name: by.name || "Member", team: !!by.is_team } : { id: null, name: "Former member", team: false },
      mine: r.member_id === me.id,
      // Only she and the team see why a suggestion was declined
      review_note: r.member_id === me.id || me.is_team ? r.review_note : "",
    };
  });
}

export default async (req) => {
  if (req.method !== "GET" && !sameSite(req)) return json({ error: "Bad request" }, 400);
  let cookies = [];
  try {
    const s = await who(req);
    if (!s) return json({ error: "Please sign in again." }, 401);
    const { me } = s;
    cookies = s.cookies;

    if (req.method === "GET") {
      const since = new Date(Date.now() - 6 * 3600 * 1000).toISOString();
      const { hide } = await blocksFor(me);
      const [upcoming, mine, queue] = await Promise.all([
        rowsOrNone(`/rest/v1/community_events?status=eq.approved&starts_at=gte.${since}${notIn("member_id", hide)}&select=*&order=starts_at.asc&limit=150`),
        rowsOrNone(`/rest/v1/community_events?member_id=eq.${me.id}&status=neq.approved&starts_at=gte.${since}&select=*&order=starts_at.asc&limit=20`),
        me.is_team ? rowsOrNone(`/rest/v1/community_events?status=eq.pending&select=*&order=created_at.asc&limit=100`) : [],
      ]);
      return json({ items: await shape(upcoming, me), mine: await shape(mine, me), queue: await shape(queue, me), kinds: EVENT_KINDS, regions: REGIONS }, 200, cookies);
    }

    if (req.method !== "POST") return json({ error: "Use GET or POST" }, 405, cookies);
    const f = await readBody(req);
    try {
      if (f.delete) {
        if (!isUuid(f.delete)) return json({ error: "Bad request" }, 400, cookies);
        const [row] = await q(`/rest/v1/community_events?id=eq.${f.delete}&select=id,member_id`);
        if (!row) return json({ ok: true }, 200, cookies);
        if (row.member_id !== me.id && !me.is_team) return json({ error: "You can only remove events you added." }, 403, cookies);
        await q(`/rest/v1/community_events?id=eq.${row.id}`, { method: "DELETE" });
        return json({ ok: true }, 200, cookies);
      }

      if (f.review) {
        if (!me.is_team) return json({ error: "Only the BTGM team reviews events." }, 403, cookies);
        if (!isUuid(f.review) || !["approve", "decline"].includes(f.decision)) return json({ error: "Bad request" }, 400, cookies);
        const status = f.decision === "approve" ? "approved" : "declined";
        const note = clean(f.note, 400);
        const out = await q(`/rest/v1/community_events?id=eq.${f.review}&status=eq.pending`, { method: "PATCH", body: { status, reviewed_by: me.id, review_note: note }, headers: { Prefer: "return=representation" } });
        const row = out?.[0];
        if (!row) return json({ error: "Someone on the team already reviewed this one." }, 409, cookies);
        if (row.member_id) {
          const text = status === "approved"
            ? `Your event "${row.title.slice(0, 60)}" is on the calendar.`
            : `The team didn't add your event "${row.title.slice(0, 60)}" to the calendar.${note ? ` Note: ${note.slice(0, 100)}` : ""}`;
          await deliver([{ memberId: row.member_id, category: "account", text, url: "/members/home#events" }], null);
        }
        const [item] = await shape([row], me);
        return json({ ok: true, item }, 200, cookies);
      }

      const stop = canPost(me);
      if (stop) return json({ error: stop }, 403, cookies);
      const [ev, problem] = cleanEvent(f);
      if (!ev) return json({ error: problem }, 400, cookies);
      if (!me.is_team) {
        const waiting = await q(`/rest/v1/community_events?member_id=eq.${me.id}&status=eq.pending&select=id`);
        if (waiting.length >= PENDING_PER_MEMBER) return json({ error: `You have ${PENDING_PER_MEMBER} events waiting for the team already. Once those are reviewed you can add more.` }, 400, cookies);
      }
      const row = { ...ev, member_id: me.id, status: me.is_team ? "approved" : "pending", reviewed_by: me.is_team ? me.id : null };
      const out = await q(`/rest/v1/community_events`, { method: "POST", body: row, headers: { Prefer: "return=representation" } });
      if (!me.is_team) await teamAlert(`New event to review: ${ev.title.slice(0, 80)}`, "/members/home#team");
      const [item] = await shape(out || [], me);
      return json({ ok: true, item, pending: !me.is_team }, 200, cookies);
    } catch (err) {
      if (notSetUp(err)) return json({ error: SETUP_NOTE }, 503, cookies);
      throw err;
    }
  } catch (err) {
    console.error(err);
    return json({ error: "The events calendar isn't available right now. Please try again in a minute." }, 503, cookies);
  }
};

export const config = { path: "/api/community/events" };
