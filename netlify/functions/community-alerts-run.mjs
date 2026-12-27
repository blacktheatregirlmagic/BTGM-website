// Every 15 minutes: the alert job behind the notification settings.
// 1. New Opportunity Board postings: "as they land" alerts, grouped by region ("4 new paid auditions in the Southeast").
//    Auditions the team marks in Notion's "Big Audition" (Broadway, National tour, Large production)
//    alert members in every region right away, once, even if the mark is added after the posting is up.
// 2. Changes on postings members follow: pay confirmed, corrected, pay not provided.
// 3. New in the Registry, for members who turned it on.
// 4. At each member's daily bundle time: her one daily opportunities alert, RSVP reminders for tomorrow,
//    and team alerts set to "bundled daily".
// 5. Alerts that waited (quiet hours, pause, the 2-an-hour cap) go out once they can.
// The first run only records what's already on the board, so nobody gets alerts for old postings.
//
// Netlify stops a scheduled function after 30 seconds, so the job keeps to a time budget: members
// are handled several at a time, and whatever isn't reached by the cut-off (daily bundles, pushes)
// stays waiting and goes out on the next run, 15 minutes later.
import { configured } from "./_members.mjs";
import { sb, sbAll } from "./_members.mjs";
import { loadPostings } from "./opportunities.mjs";
import { INDEXES } from "./member-resources.mjs";
import { NATIONAL_REGIONS } from "./_community.mjs";
import { alertMembers, prefsOf, deliver, tryPush, followersOf, localParts, teamAlert, eachLimited, WORK_TYPES } from "./_notify.mjs";
import { notion, settings, text } from "./_notion.mjs";
import { queueTexts, flushTexts, textsOn } from "./_texts.mjs";
import { listAllMembers } from "./_members.mjs";

// Time budget, in ms from the start of the run (Netlify's limit is 30 s)
const BUNDLE_BUDGET = 15000;  // stop starting daily bundles
const PUSH_BUDGET = 20000;    // stop sending pushes
const END_BUDGET = 27000;     // everything, texts included, done by here
const AT_ONCE = 16;           // members handled at the same time

export const REVIEW_URL = "https://app.notion.com/p/418afbf0688581018c4eef62c73cca89";

async function q(path, opts = {}) {
  const r = await sb(path, opts);
  if (!r.ok) throw new Error(`${opts.method || "GET"} ${path.split("?")[0]} ${r.status}: ${r.data?.message || ""}`);
  return r.data;
}
const regionsOfMember = (m) => [...new Set([m.profile?.home_region?.v, ...(m.profile?.tour_regions?.v || [])].filter(Boolean))];
const short = (s, n = 60) => (s.length > n ? `${s.slice(0, n - 3)}...` : s);
const plural = (n, one, many) => (n === 1 ? one : many);

function matches(p, m, it) {
  const regions = it.regions || [];
  const national = !regions.length || regions.some((r) => NATIONAL_REGIONS.includes(r)) || it.type === "Submission";
  const mine = regionsOfMember(m);
  if (p.oppScope === "mine" && mine.length && !national && !regions.some((r) => mine.includes(r))) return false;
  if (p.paidOnly && it.compensation !== "Paid") return false;
  if (p.oppUnion === "union" && !["Union", "Both"].includes(it.contract)) return false;
  if (p.oppUnion === "nonunion" && !["Non-union", "Both"].includes(it.contract)) return false;
  if (p.oppTypes.length) {
    const ok = p.oppTypes.some((t) => (t === "Jobs" ? it.type === "Job" : WORK_TYPES[t].some((f) => (it.fields || []).includes(f))));
    if (!ok) return false;
  }
  return true;
}
function oppText(list, p) {
  const aud = list.every((x) => x.type === "Audition");
  const kind = aud ? plural(list.length, "audition", "auditions") : plural(list.length, "opportunity", "opportunities");
  const paid = p.paidOnly ? "paid " : "";
  const regs = [...new Set(list.flatMap((x) => x.regions || []))];
  const where = regs.length === 1 ? (NATIONAL_REGIONS.includes(regs[0]) ? ` (${regs[0]})` : ` in the ${regs[0]}`) : "";
  return list.length === 1 ? `New ${paid}${aud ? "audition" : "opportunity"}${where}: ${short(list[0].title)}` : `${list.length} new ${paid}${kind}${where}`;
}
// Broadway and other big auditions: paid only, any region, still within her union and kinds-of-work choices
const isBig = (it) => !!it.scale && ["Audition", "Submission"].includes(it.type) && it.compensation === "Paid";
const wantsBig = (p, m, it) => p.bigCalls && isBig(it) && matches({ ...p, oppScope: "all", paidOnly: true }, m, it);
const shortDay = (d) => new Date(`${d.slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
function bigText(list) {
  // Broadway leads when several are marked at once
  if (list.length > 1) return `${list.length} Big Auditions on the board, including ${short((list.find((x) => x.scale === "Broadway") || list[0]).title, 80)}`;
  const it = list[0];
  const label = { Broadway: "Big Audition on Broadway", "National tour": "Big Audition, national tour" }[it.scale] || "Big Audition";
  const pay = it.payDetails && it.payDetails.length <= 60 ? ` ${it.payDetails.replace(/\.$/, "")}.` : "";
  return `${label}: ${short(it.title, 90).replace(/\.$/, "")}.${pay}${it.deadline ? ` Closes ${shortDay(it.deadline)}.` : ""}`;
}
const boardUrl = (list) => (list.length === 1 ? `/members/home#posting-${list[0].id.replace(/-/g, "")}` : "/members/home#board");

// The first date in "Event dates" text, like "Dec 12", "December 12, 2026" or "12/12"
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
function firstDate(s, today) {
  const t = String(s || "").toLowerCase();
  let mo, d, y;
  const a = t.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(\d{4}))?/);
  const b = t.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/);
  if (a) { mo = MONTHS.indexOf(a[1]) + 1; d = +a[2]; y = a[3] ? +a[3] : 0; }
  else if (b) { mo = +b[1]; d = +b[2]; y = b[3] ? (+b[3] < 100 ? 2000 + +b[3] : +b[3]) : 0; }
  else return "";
  if (!(mo >= 1 && mo <= 12 && d >= 1 && d <= 31)) return "";
  const ty = +today.slice(0, 4);
  if (!y) { y = ty; if (`${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}` < today) y++; }
  return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}
const addDay = (date) => new Date(Date.parse(`${date}T12:00:00Z`) + 86400000).toISOString().slice(0, 10);

export default async () => {
  if (!configured()) return;
  const start = Date.now();
  const pushBy = start + PUSH_BUDGET;
  try {
    const seenRows = await sbAll(`/rest/v1/community_seen?select=id,state,first_seen&order=id.asc`);
    const seen = new Map(seenRows.map((r) => [r.id, r]));
    const seeding = !seenRows.some((r) => !r.id.startsWith("pending-"));
    const { items } = await loadPostings();
    const members = await alertMembers();
    const memberById = new Map(members.map((m) => [m.id, m]));

    // 1 and 2: new postings and changes
    const fresh = [], big = [];
    for (const it of items) {
      const prev = seen.get(it.id);
      // scale stays once set, so unmarking and marking again never alerts twice
      const state = { badges: it.badges, correctedOn: it.correctedOn, payDetails: it.payDetails, scale: (isBig(it) && it.scale) || prev?.state?.scale || "" };
      if (!prev) {
        await q(`/rest/v1/community_seen`, { method: "POST", body: { id: it.id, state }, headers: { Prefer: "resolution=ignore-duplicates,return=minimal" } });
        if (!seeding) { fresh.push(it); if (state.scale) big.push(it); }
        continue;
      }
      const was = prev.state || {};
      // Marked after it was posted. Postings recorded before this alert existed have no scale yet: note it, no alert.
      if (was.scale === "" && state.scale) big.push(it);
      const changes = [];
      if (!(was.badges || []).includes("Pay listed") && it.badges.includes("Pay listed")) changes.push(`Pay confirmed on "${short(it.title)}"${it.payDetails ? `: ${short(it.payDetails, 40)}` : ""}`);
      if (it.correctedOn && it.correctedOn !== was.correctedOn) changes.push(`"${short(it.title)}" was corrected. Check the details.`);
      if (!(was.badges || []).includes("Pay not provided") && it.badges.includes("Pay not provided")) changes.push(`The company didn't give pay for "${short(it.title)}"`);
      if (changes.length) {
        await q(`/rest/v1/community_seen?id=eq.${it.id}`, { method: "PATCH", body: { state } });
        const { followers } = await followersOf("posting", it.id);
        const url = `/members/home#posting-${it.id.replace(/-/g, "")}`;
        await deliver(followers.map((id) => ({ memberId: id, category: "oppUpdate", text: changes.join(" "), url })), null, { members, pushBy });
      } else if (JSON.stringify(was) !== JSON.stringify(state)) {
        await q(`/rest/v1/community_seen?id=eq.${it.id}`, { method: "PATCH", body: { state } });
      }
    }
    if (big.length) {
      const items = [];
      for (const m of members) {
        const p = prefsOf(m);
        const mine = big.filter((it) => wantsBig(p, m, it));
        if (mine.length) items.push({ memberId: m.id, category: "big", text: bigText(mine), url: boardUrl(mine) });
      }
      await deliver(items, null, { members, pushBy });
    }
    if (fresh.length) {
      const out = [];
      for (const m of members) {
        const p = prefsOf(m);
        if (p.opps !== "now") continue;
        const mine = fresh.filter((it) => matches(p, m, it) && !wantsBig(p, m, it));
        if (!mine.length) continue;
        // One alert per region group
        const groups = new Map();
        for (const it of mine) { const k = (it.regions || [])[0] || "National"; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(it); }
        for (const g of groups.values()) out.push({ memberId: m.id, category: "opps", text: oppText(g, p), url: boardUrl(g) });
      }
      // deliver() takes one alert per member per call, so send each round separately
      while (out.length) {
        const round = [], taken = new Set();
        for (let i = 0; i < out.length; i++) if (!taken.has(out[i].memberId)) { taken.add(out[i].memberId); round.push(out.splice(i--, 1)[0]); }
        await deliver(round, null, { members, pushBy });
      }
    }

    // 2b: new postings waiting for review, from any source: the posting form, the auditions@ inbox
    // routine, or added in Notion by hand. One team alert each; the form marks its own as seen.
    try {
      const since = new Date(Date.now() - 3 * 86400000).toISOString();
      const pend = await notion(`databases/${settings().db}/query`, "POST", {
        filter: { and: [{ property: "Status", select: { equals: "Pending" } }, { timestamp: "created_time", created_time: { on_or_after: since } }] },
        page_size: 50,
      });
      for (const r of pend.results || []) {
        const key = `pending-${r.id}`;
        if (seen.has(key)) continue;
        await q(`/rest/v1/community_seen`, { method: "POST", body: { id: key, state: {} }, headers: { Prefer: "resolution=ignore-duplicates,return=minimal" } });
        if (!seeding) await teamAlert(`New posting to review: ${short(text(r.properties["Title"]) || "Untitled")}`, REVIEW_URL);
      }
    } catch (err) {
      console.error("review queue alerts", err.message);
    }

    // 3: New in the Registry
    const regFresh = [];
    for (const ix of INDEXES) for (const e of ix.entries || []) {
      if (!e.added) continue;
      const id = `r-${ix.id}-${e.name}`.slice(0, 200);
      if (seen.has(id)) continue;
      await q(`/rest/v1/community_seen`, { method: "POST", body: { id, state: {} }, headers: { Prefer: "resolution=ignore-duplicates,return=minimal" } });
      if (!seeding) regFresh.push({ ix, e });
    }
    if (regFresh.length) {
      const text = regFresh.length === 1 ? `New in the Registry: ${regFresh[0].e.name}, ${regFresh[0].ix.title.toLowerCase()}` : `${regFresh.length} new people in the Registry`;
      await deliver(members.map((m) => ({ memberId: m.id, category: "registry", text, url: `/members/home#res-${regFresh[0].ix.id}` })), null, { members, pushBy });
    }

    // 4: daily bundle time, per member, in her own time zone
    const recentIds = new Set(seenRows.filter((r) => Date.now() - Date.parse(r.first_seen) < 86400000).map((r) => r.id).concat(fresh.map((f) => f.id)));
    const live = new Map(items.map((it) => [it.id, it]));
    // Phone and text settings live in their own columns (supabase/texts.sql); read them only when texts are on
    let textMembers = new Map();
    if (textsOn()) {
      try { textMembers = new Map((await listAllMembers(`status=eq.approved&phone=not.is.null&select=id,status,phone,phone_verified_at,sms`)).map((x) => [x.id, x])); }
      catch (err) { console.error("text members", err.message); }
    }
    const taps = await sbAll(`/rest/v1/posting_interest?select=posting_id,member_id,kind&order=posting_id.asc,member_id.asc,kind.asc`);
    // Each member's taps, looked up once instead of searching every tap for every member
    const tapsBy = new Map();
    for (const t of taps) { if (!tapsBy.has(t.member_id)) tapsBy.set(t.member_id, []); tapsBy.get(t.member_id).push(t); }
    const due = members.filter((m) => {
      const p = prefsOf(m);
      const lp = localParts(p.tz);
      return lp.hour === p.bundleHour && (m.notify_state || {}).lastBundle !== lp.date;
    });
    const notBundled = await eachLimited(due, AT_ONCE, async (m) => {
      const p = prefsOf(m);
      const lp = localParts(p.tz);
      const state = m.notify_state || {};
      const next = { ...state, lastBundle: lp.date };
      await q(`/rest/v1/members?id=eq.${m.id}`, { method: "PATCH", body: { notify_state: next } });
      m.notify_state = next;
      if (p.opps === "daily" && !seeding) {
        const list = items.filter((it) => recentIds.has(it.id) && matches(p, m, it) && !wantsBig(p, m, it));
        if (list.length) await deliver([{ memberId: m.id, category: "opps", text: `Today on the board: ${oppText(list, p)}`, url: boardUrl(list) }], null, { members: [m], pushBy });
      }
      const tomorrow = addDay(lp.date);
      const mine = tapsBy.get(m.id) || [];
      for (const g of mine.filter((x) => x.kind === "going")) {
        const it = live.get(g.posting_id);
        if (!it || firstDate(it.eventDates, lp.date) !== tomorrow) continue;
        if (p.rsvp) await deliver([{ memberId: m.id, category: "rsvp", text: `Tomorrow: ${short(it.title)}. You said you're going. Break a leg!`, url: `/members/home#posting-${it.id.replace(/-/g, "")}` }], null, { members: [m], pushBy });
        // Texts have their own switch (members.sms), so a member can get the text without the phone alert
        await queueTexts([{ member: textMembers.get(m.id), kind: "rsvp", body: `Tomorrow: ${short(it.title, 80)}. You said you're going. Break a leg!` }]).catch((err) => console.error("text", err.message));
      }
      // Deadline reminders: postings she tapped Interested or RSVP'd to that close tomorrow
      const mineIds = new Set(mine.map((x) => x.posting_id));
      for (const id of mineIds) {
        const it = live.get(id);
        if (!it || String(it.deadline || "").slice(0, 10) !== tomorrow) continue;
        await deliver([{ memberId: m.id, category: "deadline", text: `Closes tomorrow: ${short(it.title)}. Submit today if you're going for it.`, url: `/members/home#posting-${it.id.replace(/-/g, "")}` }], null, { members: [m], pushBy });
        await queueTexts([{ member: textMembers.get(m.id), kind: "deadline", body: `Closes tomorrow: ${short(it.title, 80)}. Submit today if you're going for it.` }]).catch((err) => console.error("text", err.message));
      }
      if (m.is_team && p.team.mode === "daily" && Date.now() < pushBy) await tryPush(m, { bundle: true }).catch((err) => console.error(err));
    }, { until: start + BUNDLE_BUDGET });

    // 5: alerts that waited (and pushes this run didn't get to)
    const waiting = await sbAll(`/rest/v1/community_notifications?pushed_at=is.null&read_at=is.null&select=id,member_id&order=id.asc`);
    const toPush = [...new Set(waiting.map((w) => w.member_id))].map((id) => memberById.get(id)).filter(Boolean);
    const notPushed = await eachLimited(toPush, AT_ONCE, (m) => tryPush(m), { until: pushBy });
    // 6: texts that are waiting (reminders queued above, event texts held for quiet hours)
    const textBudget = Math.max(2000, Math.min(10000, start + END_BUDGET - Date.now()));
    await flushTexts({ budgetMs: textBudget }).catch((err) => console.error("texts", err.message));
    if (notBundled || notPushed) console.log(`Alert job: out of time, ${notBundled} daily bundles and ${notPushed} pushes wait for the next run`);
    if (seeding) console.log(`Alert job: recorded ${items.length} postings already on the board`);
  } catch (err) {
    console.error("alert job", err);
  }
};

export const config = { schedule: "*/15 * * * *" };
