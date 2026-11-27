// POST /api/member/interest { id, kind, on }   a signed-in member taps or untaps "Interested"
//                                              (kind "interested") or "I'm going" (kind "going")
//                                              on a live posting. Returns the posting's new counts.
// GET  /api/member/interest                    BTGM team only: who tapped what, live postings only,
//                                              most interest first.
// Members and posters only ever see counts. Names stay with the team. The shared member code
// can read the board but cannot tap, because a tap has to belong to a member.
import { notion, text, select } from "./_notion.mjs";
import {
  json, configured, sameSite, readBody, signedIn, listMembers,
  listInterest, countInterest, setInterest, postingUuid, INTEREST_KINDS,
} from "./_members.mjs";
import { fullItem, loadPostings } from "./opportunities.mjs";

export default async (req) => {
  if (!configured()) return json({ error: "Not switched on yet." }, 503);
  if (req.method !== "GET" && !sameSite(req)) return json({ error: "Bad request" }, 400);
  try {
    const s = await signedIn(req);
    if (!s) return json({ error: "Please sign in to save postings." }, 401);
    const { member, cookies } = s;

    if (req.method === "GET") {
      if (!member.is_team) return json({ error: "Only the BTGM team can see who is interested." }, 403, cookies);
      const { items, taps } = await loadPostings();
      const live = new Map(items.map((it) => [it.id, it]));
      const mine = taps.filter((t) => live.has(t.posting_id));
      const ids = [...new Set(mine.map((t) => t.member_id))];
      const people = ids.length
        ? await listMembers(`id=in.(${ids.join(",")})&select=id,name,email`)
        : [];
      const who = new Map(people.map((m) => [m.id, m.name || m.email]));
      const byPosting = new Map();
      for (const t of mine) {
        const it = live.get(t.posting_id);
        const row = byPosting.get(t.posting_id) || {
          id: it.id, title: it.title, organization: it.organization, rsvp: it.rsvp,
          eventDates: it.eventDates, interested: [], going: [],
        };
        row[t.kind].push(who.get(t.member_id) || "A member");
        byPosting.set(t.posting_id, row);
      }
      const out = [...byPosting.values()].sort(
        (a, b) => b.interested.length + b.going.length - (a.interested.length + a.going.length)
      );
      return json({ items: out }, 200, cookies);
    }

    if (req.method !== "POST") return json({ error: "Use GET or POST" }, 405, cookies);
    const f = await readBody(req);
    const id = postingUuid(f.id);
    const kind = String(f.kind || "");
    if (!id || !INTEREST_KINDS.includes(kind)) return json({ error: "Bad request" }, 400, cookies);

    // Only live postings can be tapped, and "I'm going" only where the posting offers it
    const page = await notion(`pages/${id}`);
    const p = page.properties || {};
    const deadline = p["Deadline"]?.date?.start || "";
    const today = new Date().toISOString().slice(0, 10);
    if (select(p["Status"]) !== "Approved" || (deadline && deadline.slice(0, 10) < today)) {
      return json({ error: "This posting is no longer on the board." }, 409, cookies);
    }
    if (kind === "going" && !fullItem(page, false).rsvp) {
      return json({ error: "This posting doesn't take RSVPs." }, 400, cookies);
    }
    await setInterest(member.id, id, kind, f.on !== false);
    const counts = countInterest(await listInterest(id))[id] || { interested: 0, going: 0 };
    return json({ ok: true, interest: counts, title: text(p["Title"]) }, 200, cookies);
  } catch (err) {
    console.error(err);
    return json({ error: "We couldn't save that just now. Please try again in a minute." }, 503);
  }
};

export const config = { path: "/api/member/interest" };
