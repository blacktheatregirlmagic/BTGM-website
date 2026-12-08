// "Report a broken link" on a member resource. Goes to the BTGM team's queue; nothing changes on the page
// until someone on the team checks it. (Opportunity Board links go through /api/opportunity-correction
// with kind "link", so they land in the same corrections review as other fixes.)
// POST /api/community/link-report { ref, label, url, note }       any member
// GET  /api/community/link-report                                  team: open reports
// POST /api/community/link-report { resolve: id }                  team
import { json, sameSite, readBody, oneLine } from "./_members.mjs";
import { q, who, clean, isUuid, authors, teamAlert } from "./_community.mjs";
import { notSetUp } from "./_team.mjs";
import { rowsOrNone, SETUP_NOTE } from "./_extras.mjs";
import { INDEXES, MORE } from "./member-resources.mjs";

const OPEN_PER_MEMBER = 10;

// The links a resource section really has, so a report can only point at one of them
function linksOf(id) {
  const ix = INDEXES.find((x) => x.id === id);
  if (ix) return { title: ix.title, links: ix.entries.filter((e) => e && e.link).map((e) => ({ url: e.link, label: e.name })) };
  const m = MORE.find((x) => x.id === id);
  if (m) return { title: m.title, links: m.link ? [{ url: m.link.href, label: m.link.text }] : [] };
  return null;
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
      if (!me.is_team) return json({ error: "Only the BTGM team sees link reports." }, 403, cookies);
      const rows = await rowsOrNone(`/rest/v1/link_reports?resolved_at=is.null&select=*&order=created_at.asc&limit=200`);
      const people = await authors(rows.map((r) => r.member_id));
      const items = rows.map((r) => ({ id: r.id, kind: r.kind, ref: r.ref, label: r.label, url: r.url, note: r.note, created_at: r.created_at, by: people.get(r.member_id)?.name || "Former member", section: linksOf(r.ref)?.title || r.ref }));
      return json({ items }, 200, cookies);
    }

    if (req.method !== "POST") return json({ error: "Use GET or POST" }, 405, cookies);
    const f = await readBody(req);
    try {
      if (f.resolve) {
        if (!me.is_team) return json({ error: "Only the BTGM team closes link reports." }, 403, cookies);
        if (!isUuid(f.resolve)) return json({ error: "Bad request" }, 400, cookies);
        await q(`/rest/v1/link_reports?id=eq.${f.resolve}&resolved_at=is.null`, { method: "PATCH", body: { resolved_at: new Date().toISOString(), resolved_by: me.id } });
        return json({ ok: true }, 200, cookies);
      }

      const ref = String(f.ref || "");
      const sec = /^[a-z0-9-]{2,80}$/.test(ref) ? linksOf(ref) : null;
      if (!sec) return json({ error: "Bad request" }, 400, cookies);
      const hit = sec.links.find((l) => l.url === f.url);
      const label = hit ? hit.label : oneLine(clean(f.label, 120));
      const note = clean(f.note, 500);
      const mine = await q(`/rest/v1/link_reports?member_id=eq.${me.id}&resolved_at=is.null&select=id,ref,url`);
      if (mine.some((r) => r.ref === ref && r.url === (hit ? hit.url : ""))) return json({ ok: true, already: true }, 200, cookies);
      if (mine.length >= OPEN_PER_MEMBER) return json({ error: "Thanks, the team has your earlier reports and is working through them." }, 400, cookies);
      await q(`/rest/v1/link_reports`, { method: "POST", body: { member_id: me.id, kind: "resource", ref, label, url: hit ? hit.url : "", note }, headers: { Prefer: "return=minimal" } });
      await teamAlert(`Broken link reported: ${sec.title}${label ? `, ${label}` : ""}`.slice(0, 200), "/members/home#team");
      return json({ ok: true }, 200, cookies);
    } catch (err) {
      if (notSetUp(err)) return json({ error: SETUP_NOTE }, 503, cookies);
      throw err;
    }
  } catch (err) {
    console.error(err);
    return json({ error: "That didn't send. Please try again in a minute, or email admin@blacktheatregirlmagic.com." }, 503, cookies);
  }
};

export const config = { path: "/api/community/link-report" };
