// Beta tester program (brief section 7a, "Beta Phases and Incentives", approved Dec 6, 2026).
// The app checks every phase on its own; members never tick anything themselves.
//   Phase 1, Get in: the app opened from the home screen while signed in.  -> "Beta Tester" badge
//   Phase 2, Set up your profile: photo, home region, fields of work, one more item
//            (training, union, voice, dance, skills, reel or resume link), each with who-can-see set. -> 2 extra invites
//   Phase 3, Be social: one Feed post, one comment or answer in an audition thread, and the beta
//            feedback form sent while signed in. -> "Year Ten Pioneer" badge and an opt-in launch shout-out
// Finishing all three puts her on the team's completion list (finish order). The first 10 get a $10
// gift card; everyone who finishes is entered in the merch drawing.
//
// Everything is kept in members.beta (jsonb), written only here:
//   installed_at, feedback_at        what the app saw
//   p1, p2, p3                       when each phase was first complete (never cleared: badges are permanent)
//   done                             when all three were complete (the latest of p1, p2, p3)
//   shoutout                         she said yes to a thank-you in the Feb 1 launch post
import { sb, listMembers, listAllMembers, updateMember, BETA_EXTRA_INVITES as EXTRA_INVITES } from "./_members.mjs";

export const GIFT_CARDS = 10;
// The beta closed at the end of Sunday, Dec 20, 2026, Eastern time (members' soft launch Dec 21).
// After that nothing new is counted: no new phases, badges or finish places. What testers earned stays,
// and finishers can still change their shout-out choice.
export const BETA_ENDS = "2026-12-21T05:00:00Z";
export const betaOpen = (now = new Date()) => now < new Date(BETA_ENDS);
const beforeEnd = (t) => !!t && new Date(t) < new Date(BETA_ENDS);
const startedBeta = (m) => { const b = (m && m.beta) || {}; return !!(b.p1 || b.p2 || b.p3 || b.installed_at || b.feedback_at); };
// The BTGM Team account takes no part: no badges, no progress bar, not on the list.
export const BETA_EXCLUDED = ["admin@blacktheatregirlmagic.com"];
export const betaExcluded = (m) => !m || BETA_EXCLUDED.includes(String(m.email || "").toLowerCase());

export function badgesOf(m) {
  const b = (m && m.beta) || {};
  if (betaExcluded(m)) return [];
  return [b.p1 && "Beta Tester", b.p3 && "Year Ten Pioneer"].filter(Boolean);
}

const has = (item) => !!item && item.v != null && item.v !== "" && !(Array.isArray(item.v) && !item.v.length);
const VIS = ["team", "regions", "all"];
const visSet = (item) => VIS.includes(item?.vis);
const MORE = ["training", "unions", "voice", "dance", "skills", "reel", "resume"];

// The Phase 2 checklist for a profile
export function profileSteps(profile) {
  const p = profile || {};
  const more = MORE.filter((k) => has(p[k]));
  const counted = ["photo", "home_region", "fields"].filter((k) => has(p[k])).concat(more.slice(0, 1));
  return {
    photo: has(p.photo),
    home_region: has(p.home_region),
    fields: has(p.fields),
    more: more.length > 0,
    visibility: counted.length === 4 && counted.every((k) => visSet(p[k])),
  };
}

async function first(table, filter) {
  const r = await sb(`/rest/v1/${table}?${filter}&select=created_at&order=created_at.asc&limit=1`);
  if (!r.ok) throw new Error(`${table} read ${r.status}`);
  return r.data?.[0]?.created_at || null;
}

// What the app can see right now for Phase 3
async function socialSteps(m) {
  const [post, answer] = await Promise.all([
    first("community_posts", `member_id=eq.${m.id}&hidden=eq.false`),
    first("community_comments", `member_id=eq.${m.id}&target_kind=eq.posting&hidden=eq.false`),
  ]);
  return { post, answer, feedback: m.beta?.feedback_at || null };
}

const iso = (t) => new Date(t).toISOString();
const latest = (...ts) => ts.filter(Boolean).map(iso).sort().pop() || null;

// Checks her phases and saves any newly finished one. `extra` merges new facts first
// (installed_at, feedback_at, shoutout). Returns the updated beta object. Best effort for callers.
export async function checkBeta(m, extra = {}) {
  if (betaExcluded(m) || m.status !== "approved") return m.beta || {};
  const old = m.beta || {};
  const b = { ...old };
  const open = betaOpen();
  for (const [k, v] of Object.entries(extra)) {
    if (v === undefined) continue;
    if (k === "shoutout") { if (open || b.done) b[k] = v; }
    else if (open && !b[k]) b[k] = v;
  }
  const now = new Date().toISOString();
  if (!b.p1 && b.installed_at && beforeEnd(b.installed_at)) b.p1 = iso(b.installed_at);
  if (open && !b.p2 && Object.values(profileSteps(m.profile)).every(Boolean)) b.p2 = now;
  if (!b.p3 && (open || startedBeta({ beta: b }))) {
    const s = await socialSteps({ ...m, beta: b });
    if (s.post && s.answer && s.feedback) {
      const t = latest(s.post, s.answer, s.feedback);
      if (open || beforeEnd(t)) b.p3 = t;
    }
  }
  if (!b.done && b.p1 && b.p2 && b.p3) b.done = latest(b.p1, b.p2, b.p3);
  if (JSON.stringify(b) !== JSON.stringify(old)) {
    await updateMember(m.id, { beta: b });
    m.beta = b;
  }
  return b;
}

// Her progress, for the bar on Profile
export async function progressFor(m) {
  if (betaExcluded(m)) return { excluded: true };
  // After the beta, only members who took part still see their card
  if (!betaOpen() && !startedBeta(m)) return { excluded: true, closed: true };
  const b = m.beta || {};
  const pr = profileSteps(m.profile);
  const s = b.p3 ? { post: true, answer: true, feedback: true } : await socialSteps(m);
  let place = null;
  if (b.done) {
    const before = await listMembers(`status=eq.approved&beta->>done=lt.${encodeURIComponent(b.done)}&email=not.in.(${BETA_EXCLUDED.map((e) => `"${e}"`).join(",")})&select=id`);
    place = before.length + 1;
  }
  return {
    excluded: false,
    closed: !betaOpen(),
    phases: [
      { n: 1, title: "Get in", reward: "Beta Tester badge", done: !!b.p1, at: b.p1 || null,
        steps: [{ label: "Open BTGM from the icon on your home screen", done: !!b.installed_at }, { label: "Sign in", done: true }] },
      { n: 2, title: "Set up your profile", reward: `${EXTRA_INVITES} extra invites`, done: !!b.p2, at: b.p2 || null,
        steps: [
          { label: "Add a photo", done: b.p2 ? true : pr.photo },
          { label: "Choose your home region", done: b.p2 ? true : pr.home_region },
          { label: "Pick your fields of work", done: b.p2 ? true : pr.fields },
          { label: "Add one more: training, union, voice, dance, skills, or a reel or resume link", done: b.p2 ? true : pr.more },
          { label: "Choose who can see each one, then Save", done: b.p2 ? true : pr.visibility },
        ] },
      { n: 3, title: "Be social", reward: "Year Ten Pioneer badge", done: !!b.p3, at: b.p3 || null,
        steps: [
          { label: "Make a post in the Feed (any channel)", done: !!s.post },
          { label: "Comment or answer in an audition thread", done: !!s.answer },
          { label: "Send the beta feedback form", done: !!s.feedback },
        ] },
    ],
    done: b.done || null,
    place,
    giftCard: !!place && place <= GIFT_CARDS,
    shoutout: !!b.shoutout,
  };
}

// The team's list: everyone who finished, in finish order, and who is part way.
export async function teamList() {
  const rows = await listAllMembers(`status=eq.approved&select=*`);
  // After the beta, the list keeps only members who took part, not everyone who has joined since
  const testers = rows.filter((m) => !betaExcluded(m) && (betaOpen() || startedBeta(m) || /beta tester/i.test(m.note || "")));
  // Re-check anyone part way, so a post or answer she just made counts without her reopening the app
  const open = testers.filter((m) => m.beta?.p1 && !m.beta?.done).slice(0, 300);
  for (let i = 0; i < open.length; i += 10) {
    await Promise.all(open.slice(i, i + 10).map((m) => checkBeta(m).catch((e) => console.error(e))));
  }
  const done = testers.filter((m) => m.beta?.done).sort((a, b) => a.beta.done.localeCompare(b.beta.done));
  const pick = (m) => ({ name: m.name || m.email, email: m.email, phases: [!!m.beta?.p1, !!m.beta?.p2, !!m.beta?.p3] });
  return {
    counts: {
      testers: testers.length,
      p1: testers.filter((m) => m.beta?.p1).length,
      p2: testers.filter((m) => m.beta?.p2).length,
      p3: testers.filter((m) => m.beta?.p3).length,
      done: done.length,
    },
    giftCards: GIFT_CARDS,
    finished: done.map((m, i) => ({ ...pick(m), place: i + 1, at: m.beta.done, giftCard: i < GIFT_CARDS, shoutout: !!m.beta.shoutout })),
    partWay: testers.filter((m) => !m.beta?.done && (m.beta?.p1 || m.beta?.p2 || m.beta?.p3))
      .map(pick).sort((a, b) => b.phases.filter(Boolean).length - a.phases.filter(Boolean).length),
  };
}
