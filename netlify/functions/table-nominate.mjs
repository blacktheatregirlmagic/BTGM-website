// Build Your Own Table: "I've been nominated." A member tells BTGM about an award nomination with public voting.
// The team posts a member-first congratulations with the vote link on BTGM's own free channels (no Google ad grant).
// GET  /api/table/nominate                      her nominations; for the team, also the queue (voting still open)
// POST /api/table/nominate { name, phone, contact_email, headshot_url, headshot_ok, award, category, work, vote_url, voting_ends_at, note }
//      add for_other: true to send one in for someone else (her name, award, link, deadline; her contact and headshot if known)
// POST /api/table/nominate { review: id, status: posted|declined, team_note, nominee_ok, headshot_url }   team only
//      Posting someone else's nomination waits until her OK is recorded (nominee_ok) and a headshot link is there.
import { json, sameSite, readBody, isEmail, cleanEmail, oneLine } from "./_members.mjs";
import { q, who, clean, isUuid, teamAlert } from "./_community.mjs";
import { notSetUp } from "./_team.mjs";
import { SETUP_NOTE } from "./_table.mjs";

const OPEN_PER_MEMBER = 5;
const https = (s) => { const v = oneLine(clean(s, 500)); return /^https:\/\/[^\s]+$/i.test(v) ? v : ""; };

// The congratulations post, member first, with the vote link and the deadline
export function congratsCopy(n) {
  const ends = new Date(n.voting_ends_at).toLocaleString("en-US", { month: "long", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/New_York", timeZoneName: "short" });
  const what = [n.award, n.category].filter(Boolean).join(", ");
  return [
    `Congratulations to BTGM member ${n.name}, nominated for ${what}${n.work ? ` for ${n.work}` : ""}!`,
    `Voting is open until ${ends}. Cast your vote: ${n.vote_url}`,
    "#BuildYourOwnTable #SupportBlackArtists",
  ].join("\n");
}

const shape = (n, team) => ({
  id: n.id, name: n.name, award: n.award, category: n.category, work: n.work, vote_url: n.vote_url, vote_site: n.vote_site,
  voting_ends_at: n.voting_ends_at, status: n.status, created_at: n.created_at, headshot_url: n.headshot_url,
  for_other: n.for_other, nominee_ok: n.nominee_ok,
  ...(team ? { submitter_name: n.submitter_name, submitter_email: n.submitter_email, phone: n.phone, contact_email: n.contact_email, headshot_ok: n.headshot_ok, note: n.note, team_note: n.team_note, post: congratsCopy(n) } : {}),
});

export default async (req) => {
  if (req.method !== "GET" && !sameSite(req)) return json({ error: "Bad request" }, 400);
  let cookies = [];
  try {
    const s = await who(req);
    if (!s) return json({ error: "Please sign in again." }, 401);
    const { me } = s;
    cookies = s.cookies;
    try {
      if (req.method === "GET") {
        const mine = await q(`/rest/v1/table_nominations?member_id=eq.${me.id}&select=*&order=created_at.desc&limit=30`);
        const queue = me.is_team ? await q(`/rest/v1/table_nominations?voting_ends_at=gte.${new Date().toISOString()}&select=*&order=voting_ends_at.asc&limit=100`) : [];
        return json({ items: mine.map((n) => shape(n, false)), queue: queue.map((n) => shape(n, true)), team: !!me.is_team }, 200, cookies);
      }
      if (req.method !== "POST") return json({ error: "Use GET or POST" }, 405, cookies);
      const f = await readBody(req);

      if (f.review) {
        if (!me.is_team) return json({ error: "Team only." }, 403, cookies);
        if (!isUuid(f.review) || (f.status && !["posted", "declined", "new"].includes(f.status))) return json({ error: "Bad request" }, 400, cookies);
        const [n] = await q(`/rest/v1/table_nominations?id=eq.${f.review}&select=*`);
        if (!n) return json({ error: "That nomination isn't there anymore." }, 404, cookies);
        const patch = { reviewed_by: me.id };
        if ("team_note" in f) patch.team_note = clean(f.team_note, 500);
        if ("headshot_url" in f) patch.headshot_url = https(f.headshot_url);
        if ("nominee_ok" in f) patch.nominee_ok = !!f.nominee_ok;
        if (f.status) patch.status = f.status;
        const ok = "nominee_ok" in patch ? patch.nominee_ok : n.nominee_ok;
        const shot = "headshot_url" in patch ? patch.headshot_url : n.headshot_url;
        if (patch.status === "posted" && n.for_other && (!ok || !shot)) return json({ error: "Someone else sent this in. Record her OK and add her headshot link before posting." }, 409, cookies);
        await q(`/rest/v1/table_nominations?id=eq.${f.review}`, { method: "PATCH", body: patch, headers: { Prefer: "return=minimal" } });
        return json({ ok: true }, 200, cookies);
      }

      const other = !!f.for_other;
      const row = {
        member_id: me.id,
        for_other: other,
        submitter_name: other ? me.name || "" : "",
        submitter_email: other ? me.email : "",
        nominee_ok: !other,
        name: oneLine(clean(f.name, 200)) || (other ? "" : me.name || ""),
        phone: oneLine(clean(f.phone, 40)),
        contact_email: cleanEmail(f.contact_email || (other ? "" : me.email)),
        headshot_url: https(f.headshot_url),
        headshot_ok: !!f.headshot_ok,
        award: oneLine(clean(f.award, 200)),
        category: oneLine(clean(f.category, 200)),
        work: oneLine(clean(f.work, 200)),
        vote_url: https(f.vote_url),
        note: clean(f.note, 600),
      };
      const ends = Date.parse(f.voting_ends_at || "");
      if (!row.name) return json({ error: other ? "Add the nominee's name." : "Add your name as it should appear." }, 400, cookies);
      if (!other && !isEmail(row.contact_email)) return json({ error: "Add an email BTGM can reach you at." }, 400, cookies);
      if (other && row.contact_email && !isEmail(row.contact_email)) return json({ error: "The nominee's email doesn't look right. Leave it blank if you don't have it." }, 400, cookies);
      if (!row.award) return json({ error: "Say what you're nominated for." }, 400, cookies);
      if (!row.vote_url) return json({ error: "Add the voting link (starts with https://)." }, 400, cookies);
      if (!Number.isFinite(ends) || ends < Date.now() + 3600 * 1000) return json({ error: "Add when voting ends. It needs to be at least an hour from now." }, 400, cookies);
      if (!other && !row.headshot_url) return json({ error: "Add a link to your headshot (starts with https://)." }, 400, cookies);
      if (!other && !row.headshot_ok) return json({ error: "Tick the box that lets BTGM use your name and headshot in the post." }, 400, cookies);
      if (other) row.headshot_ok = false;
      row.voting_ends_at = new Date(ends).toISOString();
      row.vote_site = new URL(row.vote_url).hostname.replace(/^www\./, "");
      const open = await q(`/rest/v1/table_nominations?member_id=eq.${me.id}&status=eq.new&select=id`);
      if (open.length >= OPEN_PER_MEMBER * 2) return json({ error: "You have a few nominations waiting with the team already." }, 400, cookies);
      const out = await q(`/rest/v1/table_nominations`, { method: "POST", body: row, headers: { Prefer: "return=representation" } });
      await teamAlert(`Nomination to celebrate${other ? " (sent in by another member; check with her first)" : ""}: ${row.name} for ${row.award.slice(0, 60)}`, "/members/nominated");
      return json({ ok: true, item: shape(out[0], false) }, 200, cookies);
    } catch (err) {
      if (notSetUp(err)) return json({ error: SETUP_NOTE, setup: false }, 503, cookies);
      throw err;
    }
  } catch (err) {
    console.error(err);
    return json({ error: "Nominations aren't available right now. Please try again in a minute." }, 503, cookies);
  }
};

export const config = { path: "/api/table/nominate" };
