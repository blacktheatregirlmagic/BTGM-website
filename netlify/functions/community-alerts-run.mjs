// Every 15 minutes: the alert job behind the notification settings.
// 1. New Opportunity Board postings: "as they land" alerts, grouped by region ("4 new paid auditions in the Southeast").
//    Auditions the team marks in Notion's "Big Audition" (Broadway, National tour, Large production)
//    alert members in every region right away, once, even if the mark is added after the posting is up.
//    Members who turned on "New paid postings and Big Auditions" texts also get one text per run.
// 2. Changes on postings members follow: pay confirmed, corrected, pay not provided.
// 3. New in the Registry, for members who turned it on.
// 4. At each member's daily bundle time: her one daily opportunities alert, RSVP reminders for tomorrow,
//    and team alerts set to "bundled daily".
// 5. Alerts that waited (quiet hours, pause, the 2-an-hour cap) go out once they can.
// The first run only records what's already on the board, so nobody gets alerts for old postings.
import { configured } from "./_members.mjs";
import { sb } from "./_members.mjs";
import { loadPostings } from "./opportunities.mjs";
import { INDEXES } from "./member-resources.mjs";
import { NATIONAL_REGIONS } from "./_community.mjs";
import { alertMembers, prefsOf, deliver, tryPush, followersOf, localParts, teamAlert, WORK_TYPES } from "./_notify.mjs";
import { notion, settings, text } from "./_notion.mjs";
import { queueTexts, flushTexts, textsOn } from "./_texts.mjs";
import { listMembers } from "./_members.mjs";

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
// The text for new paid postings and Big Auditions: one per member per run, Big Auditions first.
// Curly quotes and long dashes become plain ones, because they make a text cost two to three times as much.
const plain = (s) => String(s || "").replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"').replace(/[\u2013\u2014]/g, "-").replace(/\u2026/g, "...").replace(/\s+/g, " ").trim();
function postingText(bigs, others) {
  const all = [...bigs, ...others];
  const link = "Details in the member app: blacktheatregirlmagic.com/members";
  if (all.length > 1) {
    const lead = bigs.find((x) => x.scale === "Broadway") || all[0];
    const what = !others.length ? "Big Auditions" : bigs.length ? "new paid postings and Big Auditions" : "new paid postings";
    return `${all.length} ${what}, including ${short(plain(lead.title), 70)}. ${link}`;
  }
  const it = all[0];
  const title = short(plain(it.title), 80).replace(/\.$/, ""), org = plain(it.organization), pay = plain(it.payDetails).replace(/\.$/, "");
  const scale = { Broadway: " (Broadway)", "National tour": " (national tour)" }[it.scale] || "";
  const by = org && org.length <= 50 && !title.toLowerCase().includes(org.toLowerCase()) ? `, ${org}` : "";
  return `${bigs.length ? `Big Audition${scale}` : "New paid posting"}: ${title}${by}.${pay && pay.length <= 60 ? ` Pay: ${pay}.` : ""}${it.deadline ? ` Closes ${shortDay(it.deadline)}.` : ""} ${link}`;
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
  try {
    const seenRows = await q(`/rest/v1/community_seen?select=id,state,first_seen&limit=10000`);
    const seen = new Map(seenRows.map((r) => [r.id, r]));
    const seeding = !seenRows.some((r) => !r.id.startsWith("pending-"));
    const { items } = await loadPostings();
    const members = await alertMembers();
    const memberById = new Map(members.map((m) => [m.id, m]));

    // Phone and text settings live in their own columns (supabase/texts.sql); read them only when texts are on
    let textMembers = new Map();
    if (textsOn()) {
      try { textMembers = new Map((await listMembers(`status=eq.approved&phone=not.is.null&select=id,status,phone,phone_verified_at,sms&limit=5000`)).map((x) => [x.id, x])); }
      catch (err) { console.error("text members", err.message); }
    }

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
        await deliver(followers.map((id) => ({ memberId: id, category: "oppUpdate", text: changes.join(" "), url })), null, { members });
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
      await deliver(items, null, { members });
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
        await deliver(round, null, { members });
      }
    }

    // Texts about the same postings. They have their own switch, so they don't depend on her phone alert
    // choices, but they follow her regions, kinds of work and union choices (Big Auditions: any region).
    if (textMembers.size && (big.length || fresh.length)) {
      const texts = [];
      for (const m of members) {
        const member = textMembers.get(m.id);
        if (!member) continue;
        const p = { ...prefsOf(m), paidOnly: true };
        const bigs = big.filter((it) => matches({ ...p, oppScope: "all" }, m, it));
        const others = fresh.filter((it) => !big.includes(it) && matches(p, m, it));
        if (bigs.length || others.length) texts.push({ member, kind: "postings", body: postingText(bigs, others) });
      }
      await queueTexts(texts).catch((err) => console.error("posting texts", err.message));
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
      await deliver(members.map((m) => ({ memberId: m.id, category: "registry", text, url: `/members/home#res-${regFresh[0].ix.id}` })), null, { members });
    }

    // 4: daily bundle time, per member, in her own time zone
    const recentIds = new Set(seenRows.filter((r) => Date.now() - Date.parse(r.first_seen) < 86400000).map((r) => r.id).concat(fresh.map((f) => f.id)));
    const live = new Map(items.map((it) => [it.id, it]));
    const taps = await q(`/rest/v1/posting_interest?select=posting_id,member_id,kind&limit=20000`);
    const going = taps.filter((x) => x.kind === "going");
    for (const m of members) {
      const p = prefsOf(m);
      const lp = localParts(p.tz);
      if (lp.hour !== p.bundleHour) continue;
      const state = m.notify_state || {};
      if (state.lastBundle === lp.date) continue;
      const next = { ...state, lastBundle: lp.date };
      await q(`/rest/v1/members?id=eq.${m.id}`, { method: "PATCH", body: { notify_state: next } });
      m.notify_state = next;
      if (p.opps === "daily" && !seeding) {
        const list = items.filter((it) => recentIds.has(it.id) && matches(p, m, it) && !wantsBig(p, m, it));
        if (list.length) await deliver([{ memberId: m.id, category: "opps", text: `Today on the board: ${oppText(list, p)}`, url: boardUrl(list) }], null, { members: [m] });
      }
      const tomorrow = addDay(lp.date);
      for (const g of going.filter((x) => x.member_id === m.id)) {
        const it = live.get(g.posting_id);
        if (!it || firstDate(it.eventDates, lp.date) !== tomorrow) continue;
        if (p.rsvp) await deliver([{ memberId: m.id, category: "rsvp", text: `Tomorrow: ${short(it.title)}. You said you're going. Break a leg!`, url: `/members/home#posting-${it.id.replace(/-/g, "")}` }], null, { members: [m] });
        // Texts have their own switch (members.sms), so a member can get the text without the phone alert
        await queueTexts([{ member: textMembers.get(m.id), kind: "rsvp", body: `Tomorrow: ${short(it.title, 80)}. You said you're going. Break a leg!` }]).catch((err) => console.error("text", err.message));
      }
      // Deadline reminders: postings she tapped Interested or RSVP'd to that close tomorrow
      const mineIds = new Set(taps.filter((x) => x.member_id === m.id).map((x) => x.posting_id));
      for (const id of mineIds) {
        const it = live.get(id);
        if (!it || String(it.deadline || "").slice(0, 10) !== tomorrow) continue;
        await deliver([{ memberId: m.id, category: "deadline", text: `Closes tomorrow: ${short(it.title)}. Submit today if you're going for it.`, url: `/members/home#posting-${it.id.replace(/-/g, "")}` }], null, { members: [m] });
        await queueTexts([{ member: textMembers.get(m.id), kind: "deadline", body: `Closes tomorrow: ${short(it.title, 80)}. Submit today if you're going for it.` }]).catch((err) => console.error("text", err.message));
      }
      if (m.is_team && p.team.mode === "daily") await tryPush(m, { bundle: true }).catch((err) => console.error(err));
    }

    // 5: alerts that waited
    const waiting = await q(`/rest/v1/community_notifications?pushed_at=is.null&read_at=is.null&select=member_id&limit=5000`);
    for (const id of new Set(waiting.map((w) => w.member_id))) {
      const m = memberById.get(id);
      if (m) await tryPush(m).catch((err) => console.error("flush", err.message));
    }
    // 6: texts that are waiting (posting texts and reminders queued above, event texts held for quiet hours)
    await flushTexts({ budgetMs: 10000 }).catch((err) => console.error("texts", err.message));
    if (seeding) console.log(`Alert job: recorded ${items.length} postings already on the board`);
  } catch (err) {
    console.error("alert job", err);
  }
};

export const config = { schedule: "*/15 * * * *" };
