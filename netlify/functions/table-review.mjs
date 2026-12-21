// Build Your Own Table: the review queue, the panel's scores, capstone votes and show pages.
// Rules (program guide approved Dec 20, 2026):
//  - Three directors with no interest score each application. The team records the panel the board chair names.
//  - Nobody named in recused_ids, and never the applicant, can be on the panel or score it.
//  - Mandi Jo (team_role 'owner') runs intake: she can mark who steps out, publish awarded shows and record ad spend,
//    but she never names a panel, scores, or records a capstone vote. Nobody sees scores until the decision.
//  - The decision is the majority of the three votes, set by the app when the third vote comes in.
//  - Capstone is recorded only from a board vote (with the meeting date), up to 3 a year, for awarded shows.
//
// GET  /api/table/review                       team: the queue; a panelist: the applications she scores
// GET  /api/table/review?find=name             team: members matching a name or email (for the pickers)
// GET  /api/table/review?csv=awards            team: award records for the Treasurer
// POST { recused: id, ids: [] }                team: who steps out (before any score)
// POST { panel: id, ids: [3] }                 team, not the owner: the panel for this application (before any score)
// POST { score: id, mission, leadership, readiness, fair_pay, reach, vote, note }   panelist
// POST { capstone: id, on, vote_on }           team, not the owner: record the board's capstone vote
// POST { money: id, ad_spend, inkind }         team: award record amounts in dollars
// POST { publish: id }                         team: make the show page for an awarded application
// POST { show: slug, ...fields }               team: edit a show page (featured_name, featured_role, featured_bio, headshot_url, blurb,
//                                              credits, image_url, ticket_link, contact_name, contact_email, cc_email, status)
import { json, sameSite, readBody, isEmail, cleanEmail, oneLine } from "./_members.mjs";
import { q, who, clean, isUuid } from "./_community.mjs";
import { notSetUp, isOwner } from "./_team.mjs";
import { INKIND_STANDARD_CENTS, CRITERIA, PANEL_SIZE, CAPSTONES_PER_YEAR, SETUP_NOTE, panelProblem, cleanIds, decide, totals, slugFor, publicShow, promoCopy } from "./_table.mjs";

const now = () => new Date().toISOString();
const inList = (ids) => `(${ids.join(",")})`;

async function namesFor(ids) {
  const list = [...new Set(ids.filter(isUuid))];
  if (!list.length) return new Map();
  const rows = await q(`/rest/v1/members?id=in.${inList(list)}&select=id,name,email`);
  return new Map(rows.map((m) => [m.id, m]));
}

function shape(a, scores, people, me) {
  const mine = scores.find((s) => s.panelist_id === me.id) || null;
  const decided = ["awarded", "declined"].includes(a.status);
  const name = (id) => people.get(id)?.name || "Member";
  return {
    ...a,
    applicant: a.member_id ? { id: a.member_id, name: name(a.member_id), email: me.is_team ? people.get(a.member_id)?.email || "" : "" } : null,
    panel: a.panel_ids.map((id) => ({ id, name: name(id), voted: scores.some((s) => s.panelist_id === id) })),
    recused: a.recused_ids.map((id) => ({ id, name: name(id) })),
    votes_in: scores.length,
    my_score: mine,
    // Scores and votes stay private until the decision
    scores: decided ? scores.map((s) => ({ ...s, name: name(s.panelist_id) })) : [],
    totals: decided ? totals(scores) : null,
    i_score: a.panel_ids.includes(me.id) && !panelProblem(a, me.id) && !isOwner(me),
    i_step_out: a.member_id === me.id || a.recused_ids.includes(me.id),
  };
}

const csvCell = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;

export default async (req) => {
  if (req.method !== "GET" && !sameSite(req)) return json({ error: "Bad request" }, 400);
  let cookies = [];
  try {
    const s = await who(req);
    if (!s) return json({ error: "Please sign in again." }, 401);
    const { me } = s;
    cookies = s.cookies;
    const team = !!me.is_team;
    try {
      if (req.method === "GET") {
        const url = new URL(req.url);
        const find = oneLine(url.searchParams.get("find") || "").replace(/[^\p{L}\p{N} .@'-]/gu, "").slice(0, 60);
        if (find) {
          if (!team) return json({ error: "Team only." }, 403, cookies);
          const term = encodeURIComponent(`*${find}*`);
          const rows = await q(`/rest/v1/members?status=eq.approved&or=(name.ilike.${term},email.ilike.${term})&select=id,name,email,is_team&order=name.asc&limit=10`);
          return json({ items: rows }, 200, cookies);
        }

        const filter = team ? "status=neq.withdrawn" : `panel_ids=cs.{${me.id}}`;
        const apps = await q(`/rest/v1/table_applications?${filter}&select=*&order=created_at.desc&limit=200`);
        const ids = apps.map((a) => a.id);
        const scores = ids.length ? await q(`/rest/v1/table_scores?application_id=in.${inList(ids)}&select=*`) : [];
        const people = await namesFor(apps.flatMap((a) => [a.member_id, ...a.panel_ids, ...a.recused_ids]));
        const shows = ids.length ? await q(`/rest/v1/table_shows?application_id=in.${inList(ids)}&select=*`) : [];

        if (url.searchParams.get("csv") === "awards") {
          if (!team) return json({ error: "Team only." }, 403, cookies);
          const head = ["Track", "Title", "Applicant", "Opens", "Venue", "City", "Decided", "Panel", "Stepped out", "Votes to award", "Total score (of 75)", "Capstone", "Board vote on", "Ad spend ($)", "In-kind value ($)"];
          const lines = [head.map(csvCell).join(",")];
          for (const a of apps.filter((x) => x.status === "awarded")) {
            const sc = scores.filter((x) => x.application_id === a.id);
            const nm = (id) => people.get(id)?.name || "Member";
            lines.push([a.track, a.title, nm(a.member_id), a.starts_on, a.venue, a.city, (a.decided_at || "").slice(0, 10), a.panel_ids.map(nm).join("; "), a.recused_ids.map(nm).join("; "),
              sc.filter((x) => x.vote === "award").length, totals(sc).all, a.capstone ? "Yes" : "No", a.capstone_vote_on || "", (a.ad_spend_cents / 100).toFixed(2), (a.inkind_value_cents / 100).toFixed(2)].map(csvCell).join(","));
          }
          return new Response(lines.join("\n"), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="build-your-own-table-awards.csv"', "Cache-Control": "no-store" } });
        }

        const items = apps.map((a) => {
          const item = shape(a, scores.filter((x) => x.application_id === a.id), people, me);
          const show = shows.find((x) => x.application_id === a.id);
          item.show = show ? { ...publicShow(show), contact_email: team ? show.contact_email : "", cc_email: team ? show.cc_email || "" : "", promo: team ? promoCopy(show) : null } : null;
          // A panelist sees only what scoring needs, never the team's notes or money
          if (!team) for (const k of ["team_note", "ad_spend_cents", "inkind_value_cents", "contact_email"]) delete item[k];
          return item;
        });
        const year = new Date().getUTCFullYear();
        const capstonesThisYear = apps.filter((a) => a.capstone && String(a.starts_on).startsWith(String(year))).length;
        return json({ items, team, owner: isOwner(me), me: me.id, criteria: CRITERIA, panelSize: PANEL_SIZE, capstones: { year, used: capstonesThisYear, limit: CAPSTONES_PER_YEAR } }, 200, cookies);
      }

      if (req.method !== "POST") return json({ error: "Use GET or POST" }, 405, cookies);
      const f = await readBody(req);
      const appId = f.recused || f.panel || f.score || f.capstone || f.money || f.publish;
      let app = null;
      if (appId) {
        if (!isUuid(appId)) return json({ error: "Bad request" }, 400, cookies);
        [app] = await q(`/rest/v1/table_applications?id=eq.${appId}&select=*`);
        if (!app) return json({ error: "That application isn't there anymore." }, 404, cookies);
      }
      const tiedToIt = app && (app.member_id === me.id || app.recused_ids.includes(me.id));
      const scoreCount = async () => (await q(`/rest/v1/table_scores?application_id=eq.${app.id}&select=panelist_id`)).length;
      const save = async (patch) => (await q(`/rest/v1/table_applications?id=eq.${app.id}`, { method: "PATCH", body: { ...patch, updated_at: now() }, headers: { Prefer: "return=representation" } }))[0];

      // Who steps out
      if (f.recused) {
        if (!team) return json({ error: "Team only." }, 403, cookies);
        if (tiedToIt && !isOwner(me)) return json({ error: "You're tied to this show, so someone else records who steps out." }, 403, cookies);
        if (await scoreCount()) return json({ error: "The panel has started scoring, so this can't change now." }, 409, cookies);
        const ids = cleanIds(f.ids).filter((id) => id !== app.member_id);
        const panel = app.panel_ids.filter((id) => !ids.includes(id));
        const out = await save({ recused_ids: ids, panel_ids: panel, status: panel.length === PANEL_SIZE ? app.status : "submitted" });
        return json({ ok: true, removedFromPanel: app.panel_ids.length - panel.length, id: out.id }, 200, cookies);
      }

      // The panel
      if (f.panel) {
        if (!team) return json({ error: "Team only." }, 403, cookies);
        if (isOwner(me)) return json({ error: "The board chair names the panel, and another team member records it." }, 403, cookies);
        if (tiedToIt) return json({ error: "You're tied to this show, so someone else records the panel." }, 403, cookies);
        if (!["submitted", "in_review"].includes(app.status)) return json({ error: "This application has been decided." }, 409, cookies);
        if (await scoreCount()) return json({ error: "The panel has started scoring, so it can't change now." }, 409, cookies);
        const ids = cleanIds(f.ids);
        if (ids.length !== PANEL_SIZE) return json({ error: `Pick ${PANEL_SIZE} directors.` }, 400, cookies);
        const people = await q(`/rest/v1/members?id=in.${inList(ids)}&status=eq.approved&select=id,name,team_role,is_team`);
        if (people.length !== PANEL_SIZE) return json({ error: "Each panelist needs an approved BTGM member account." }, 400, cookies);
        for (const p of people) {
          if (isOwner(p)) return json({ error: "The Executive Director doesn't sit on the panel." }, 400, cookies);
          const problem = panelProblem(app, p.id);
          if (problem) return json({ error: `${p.name || "One pick"}: ${problem}` }, 400, cookies);
        }
        await save({ panel_ids: ids, panel_named_by: me.id, status: "in_review" });
        return json({ ok: true }, 200, cookies);
      }

      // A panelist's score and vote
      if (f.score) {
        if (!app.panel_ids.includes(me.id)) return json({ error: "Only this application's panel scores it." }, 403, cookies);
        if (isOwner(me)) return json({ error: "The Executive Director doesn't score applications." }, 403, cookies);
        const problem = panelProblem(app, me.id);
        if (problem) return json({ error: problem }, 403, cookies);
        if (app.status !== "in_review") return json({ error: "This application isn't open for scoring." }, 409, cookies);
        const row = { application_id: app.id, panelist_id: me.id, vote: f.vote, note: clean(f.note, 1000) };
        for (const c of CRITERIA) {
          const n = Number(f[c.key]);
          if (!Number.isInteger(n) || n < 1 || n > 5) return json({ error: "Score every line from 1 to 5." }, 400, cookies);
          row[c.key] = n;
        }
        if (!["award", "decline"].includes(f.vote)) return json({ error: "Vote to award or decline." }, 400, cookies);
        await q(`/rest/v1/table_scores?on_conflict=application_id,panelist_id`, { method: "POST", body: row, headers: { Prefer: "resolution=merge-duplicates,return=minimal" } });
        const all = await q(`/rest/v1/table_scores?application_id=eq.${app.id}&select=*`);
        const result = decide(all.filter((x) => app.panel_ids.includes(x.panelist_id)));
        if (result) {
          await q(`/rest/v1/table_applications?id=eq.${app.id}&status=eq.in_review`, { method: "PATCH", body: { status: result, decided_at: now(), updated_at: now(), inkind_value_cents: result === "awarded" ? INKIND_STANDARD_CENTS : 0 }, headers: { Prefer: "return=minimal" } });
        }
        return json({ ok: true, decided: result }, 200, cookies);
      }

      // Capstone, from a board vote
      if (f.capstone) {
        if (!team) return json({ error: "Team only." }, 403, cookies);
        if (isOwner(me) || tiedToIt) return json({ error: "Someone with no tie to this show records the board's capstone vote." }, 403, cookies);
        if (app.status !== "awarded" || app.track !== "production") return json({ error: "Only an awarded production can be a capstone." }, 409, cookies);
        if (!f.on) {
          await save({ capstone: false, capstone_vote_on: null });
        } else {
          const voteOn = /^\d{4}-\d{2}-\d{2}$/.test(f.vote_on || "") ? f.vote_on : "";
          if (!voteOn) return json({ error: "Add the date of the board vote." }, 400, cookies);
          const year = String(app.starts_on || voteOn).slice(0, 4);
          const used = await q(`/rest/v1/table_applications?capstone=eq.true&starts_on=gte.${year}-01-01&starts_on=lte.${year}-12-31&id=neq.${app.id}&select=id`);
          if (used.length >= CAPSTONES_PER_YEAR) return json({ error: `There are already ${CAPSTONES_PER_YEAR} capstone shows in ${year}.` }, 409, cookies);
          await save({ capstone: true, capstone_vote_on: voteOn });
        }
        await q(`/rest/v1/table_shows?application_id=eq.${app.id}`, { method: "PATCH", body: { capstone: !!f.on, updated_at: now() }, headers: { Prefer: "return=minimal" } });
        return json({ ok: true }, 200, cookies);
      }

      // Award record amounts
      if (f.money) {
        if (!team) return json({ error: "Team only." }, 403, cookies);
        const cents = (v) => Math.max(0, Math.min(10_000_000, Math.round(Number(v || 0) * 100))) || 0;
        await save({ ad_spend_cents: cents(f.ad_spend), inkind_value_cents: cents(f.inkind), team_note: clean(f.team_note ?? app.team_note, 1000) });
        return json({ ok: true }, 200, cookies);
      }

      // Show page for an awarded application
      if (f.publish) {
        if (!team) return json({ error: "Team only." }, 403, cookies);
        if (app.status !== "awarded") return json({ error: "Only an awarded show gets a page." }, 409, cookies);
        const [have] = await q(`/rest/v1/table_shows?application_id=eq.${app.id}&select=slug`);
        if (have) return json({ ok: true, slug: have.slug }, 200, cookies);
        let slug = slugFor(app.title, app.starts_on);
        const taken = await q(`/rest/v1/table_shows?slug=like.${encodeURIComponent(slug)}*&select=slug`);
        if (taken.some((t) => t.slug === slug)) slug = `${slug}-${taken.length + 1}`;
        await q(`/rest/v1/table_shows`, {
          method: "POST",
          body: {
            application_id: app.id, slug, title: app.title, track: app.track, starts_on: app.starts_on, ends_on: app.ends_on, venue: app.venue, city: app.city,
            ticket_link: app.ticket_link, blurb: app.about, credits: app.leads,
            featured_name: app.featured_name, featured_role: app.featured_role, featured_bio: app.featured_bio, headshot_url: app.headshot_ok ? app.headshot_url : null,
            contact_name: app.contact_name, contact_email: app.contact_email,
            capstone: app.capstone, created_by: me.id,
          },
          headers: { Prefer: "return=minimal" },
        });
        return json({ ok: true, slug }, 200, cookies);
      }

      // Edit a show page
      if (f.show) {
        if (!team) return json({ error: "Team only." }, 403, cookies);
        const slug = String(f.show).toLowerCase();
        const [show] = await q(`/rest/v1/table_shows?slug=eq.${encodeURIComponent(slug)}&select=*`);
        if (!show) return json({ error: "That show page isn't there." }, 404, cookies);
        const patch = { updated_at: now() };
        if ("blurb" in f) patch.blurb = clean(f.blurb, 2000);
        if ("featured_name" in f) patch.featured_name = oneLine(clean(f.featured_name, 200));
        if ("featured_role" in f) patch.featured_role = oneLine(clean(f.featured_role, 140));
        if ("featured_bio" in f) patch.featured_bio = clean(f.featured_bio, 600);
        if ("headshot_url" in f) {
          const u = oneLine(clean(f.headshot_url, 500));
          if (u && !/^https:\/\//i.test(u)) return json({ error: "The headshot link needs to start with https://" }, 400, cookies);
          patch.headshot_url = u || null;
        }
        if ("credits" in f) patch.credits = clean(f.credits, 2000);
        if ("image_url" in f) {
          const u = oneLine(clean(f.image_url, 500));
          if (u && !/^https:\/\//i.test(u)) return json({ error: "The image link needs to start with https://" }, 400, cookies);
          patch.image_url = u || null;
        }
        if ("ticket_link" in f) {
          const u = oneLine(clean(f.ticket_link, 500));
          if (u && !/^https:\/\//i.test(u)) return json({ error: "The ticket link needs to start with https://" }, 400, cookies);
          patch.ticket_link = u || null;
        }
        if ("contact_name" in f) patch.contact_name = oneLine(clean(f.contact_name, 120)) || show.contact_name;
        if ("contact_email" in f) {
          const e = cleanEmail(f.contact_email);
          if (!isEmail(e)) return json({ error: "Add a working email for the show's contact." }, 400, cookies);
          patch.contact_email = e;
        }
        if ("cc_email" in f) {
          const e = cleanEmail(f.cc_email);
          if (e && !isEmail(e)) return json({ error: "The copy-to email doesn't look right." }, 400, cookies);
          patch.cc_email = e || null;
        }
        if ("status" in f && ["live", "archived", "hidden"].includes(f.status)) patch.status = f.status;
        await q(`/rest/v1/table_shows?id=eq.${show.id}`, { method: "PATCH", body: patch, headers: { Prefer: "return=minimal" } });
        return json({ ok: true }, 200, cookies);
      }

      return json({ error: "Bad request" }, 400, cookies);
    } catch (err) {
      if (notSetUp(err)) return json({ error: SETUP_NOTE, setup: false }, 503, cookies);
      throw err;
    }
  } catch (err) {
    console.error(err);
    return json({ error: "Reviews aren't available right now. Please try again in a minute." }, 503, cookies);
  }
};

export const config = { path: "/api/table/review" };
