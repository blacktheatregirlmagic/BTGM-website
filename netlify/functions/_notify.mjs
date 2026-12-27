// Alerts with member notification settings.
// Approved Dec 6, 2026: Notion "BTGM Member App: Notification Settings".
// Every alert is checked against the member's settings on the server before it reaches the bell or her phone.
// Built-in limits that run whatever she picks: busy threads roll up into one alert, no more than
// 2 pushes an hour (extra alerts wait and ride along with the next push), quiet hours, pause, and
// nothing for her own actions.
import { createPrivateKey, sign } from "node:crypto";
import { sb, listMembers, listAllMembers, sbAll } from "./_members.mjs";
import { silencedBy } from "./_extras.mjs";

export const PUSHES_PER_HOUR = 2;
export const PRESETS = ["essentials", "balanced", "everything"];
export const OPP_MODES = ["off", "daily", "now"];
export const CHANNEL_MODES = ["all", "pinned", "off"];
// Work types members can filter new-opportunity alerts by, and what each matches on a posting
export const WORK_TYPES = {
  Theatre: ["Theatre"], Film: ["Film"], TV: ["Television"], "Voice Over": ["Voice Over"], Dance: ["Dance"],
  Industrial: ["Industrial Theatre"], "Commercial and Modeling": ["Commercial", "Modeling"], Music: ["Music"],
  "Live Entertainment": ["Live Entertainment"], Jobs: [],
};

const BASE = {
  preset: "balanced",
  replies: true, threads: true, reactions: false,
  opps: "daily", oppScope: "mine", oppTypes: [], oppUnion: "both", paidOnly: true, oppUpdates: true, bigCalls: true, rsvp: true, deadlines: true,
  registry: false, channels: {},
  quiet: { on: true, start: 0, end: 9 }, bundleHour: 11, tz: "America/New_York", pausedUntil: null,
  team: { mode: "now", quiet: true },
};
export function presetValues(name) {
  if (name === "essentials") return { opps: "off", bigCalls: false, rsvp: false, reactions: false, registry: false, paidOnly: true };
  if (name === "everything") return { opps: "now", bigCalls: true, rsvp: true, reactions: true, registry: true, paidOnly: false };
  return { opps: "daily", bigCalls: true, rsvp: true, reactions: false, registry: false, paidOnly: true };
}
const validTz = (tz) => { try { new Intl.DateTimeFormat("en-US", { timeZone: tz }); return true; } catch { return false; } };

// Big Audition alerts, when her saved settings are older than this choice: off if she
// picked Essentials or turned new postings off herself, on for everyone else
const bigDefault = (p) => (p.preset === "custom" ? p.opps !== "off" : presetValues(p.preset).bigCalls);

// Her settings with every default filled in
export function prefsOf(m) {
  const p = m?.notify_prefs || {};
  const preset = PRESETS.includes(p.preset) || p.preset === "custom" ? p.preset : "balanced";
  const out = { ...BASE, ...(preset !== "custom" ? presetValues(preset) : {}), ...p, preset };
  if (typeof p.bigCalls !== "boolean") out.bigCalls = bigDefault(out);
  out.quiet = { ...BASE.quiet, ...(p.quiet || {}) };
  out.team = { ...BASE.team, ...(p.team || {}) };
  out.channels = { ...(p.channels || {}) };
  if (!validTz(out.tz)) out.tz = BASE.tz;
  return out;
}

// Cleans what the settings screen sends
export function cleanPrefs(input, regions) {
  const i = input || {};
  const b = (v, d) => (typeof v === "boolean" ? v : d);
  const hour = (v, d) => (Number.isInteger(+v) && +v >= 0 && +v <= 23 ? +v : d);
  const out = {
    preset: PRESETS.includes(i.preset) || i.preset === "custom" ? i.preset : "balanced",
    replies: b(i.replies, true), threads: b(i.threads, true), reactions: b(i.reactions, false),
    opps: OPP_MODES.includes(i.opps) ? i.opps : "daily",
    oppScope: i.oppScope === "all" ? "all" : "mine",
    oppTypes: (Array.isArray(i.oppTypes) ? i.oppTypes : []).filter((t) => t in WORK_TYPES),
    oppUnion: ["union", "nonunion", "both"].includes(i.oppUnion) ? i.oppUnion : "both",
    paidOnly: b(i.paidOnly, true), oppUpdates: b(i.oppUpdates, true), rsvp: b(i.rsvp, true), deadlines: b(i.deadlines, true), registry: b(i.registry, false),
    channels: {},
    quiet: { on: b(i.quiet?.on, true), start: hour(i.quiet?.start, 0), end: hour(i.quiet?.end, 9) },
    bundleHour: hour(i.bundleHour, 11),
    tz: validTz(i.tz) ? String(i.tz).slice(0, 60) : BASE.tz,
    pausedUntil: i.pausedUntil && Date.parse(i.pausedUntil) > Date.now() ? new Date(Math.min(Date.parse(i.pausedUntil), Date.now() + 8 * 86400000)).toISOString() : null,
    team: { mode: i.team?.mode === "daily" ? "daily" : "now", quiet: b(i.team?.quiet, true) },
  };
  out.bigCalls = b(i.bigCalls, bigDefault(out));
  for (const [k, v] of Object.entries(i.channels || {})) if (/^[a-z0-9-]{2,60}$/.test(k) && CHANNEL_MODES.includes(v)) out.channels[k] = v;
  return out;
}

// all | pinned | off for one channel
export function channelMode(p, m, ch) {
  if (p.channels[ch.id]) return p.channels[ch.id];
  if (ch.id === "announcements") return "all";
  const joined = m.profile?.channels || [];
  if (p.preset === "everything" && (ch.kind === "national" || joined.includes(ch.id))) return "all";
  if (ch.kind === "city" && ch.region && ch.region === m.profile?.home_region?.v) return "pinned";
  return "off";
}

function allowed(p, m, it) {
  switch (it.category) {
    case "account": return true;
    case "team": return !!m.is_team;
    case "reply": return p.replies;
    case "mention": return p.replies;
    case "thread": return p.threads;
    case "reaction": return p.reactions;
    case "oppUpdate": return p.oppUpdates;
    case "rsvp": return p.rsvp;
    case "deadline": return p.deadlines;
    case "registry": return p.registry;
    case "opps": return p.opps !== "off";
    case "big": return p.bigCalls;
    case "channel": { const mode = channelMode(p, m, it.channel); return mode === "all" || (mode === "pinned" && !!it.pinned); }
    default: return false;
  }
}

export function localParts(tz, at = new Date()) {
  const f = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" });
  const o = Object.fromEntries(f.formatToParts(at).map((x) => [x.type, x.value]));
  return { date: `${o.year}-${o.month}-${o.day}`, hour: +o.hour };
}
export function inQuiet(p, at = new Date()) {
  if (!p.quiet.on || p.quiet.start === p.quiet.end) return false;
  const h = localParts(p.tz, at).hour;
  return p.quiet.start < p.quiet.end ? h >= p.quiet.start && h < p.quiet.end : h >= p.quiet.start || h < p.quiet.end;
}
const paused = (p) => !!p.pausedUntil && Date.parse(p.pausedUntil) > Date.now();

async function q(path, opts = {}) {
  const r = await sb(path, opts);
  if (!r.ok) throw new Error(`${opts.method || "GET"} ${path.split("?")[0]} ${r.status}: ${r.data?.message || ""}`);
  return r.data;
}

// ---- push ---------------------------------------------------------------------
const b64url = (buf) => Buffer.from(buf).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export const pushOn = () => !!(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
// The push carries no message: the phone wakes the app, and the app asks the site what's new.
async function pushTo(endpoint) {
  const pub = Buffer.from(process.env.VAPID_PUBLIC_KEY.replace(/-/g, "+").replace(/_/g, "/"), "base64");
  const key = createPrivateKey({
    key: { kty: "EC", crv: "P-256", d: process.env.VAPID_PRIVATE_KEY, x: b64url(pub.subarray(1, 33)), y: b64url(pub.subarray(33, 65)) },
    format: "jwk",
  });
  const head = b64url(JSON.stringify({ typ: "JWT", alg: "ES256" }));
  const body = b64url(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: "mailto:admin@blacktheatregirlmagic.com" }));
  const sig = b64url(sign("sha256", Buffer.from(`${head}.${body}`), { key, dsaEncoding: "ieee-p1363" }));
  const res = await fetch(endpoint, {
    method: "POST",
    headers: { Authorization: `vapid t=${head}.${body}.${sig}, k=${process.env.VAPID_PUBLIC_KEY}`, TTL: "86400", Urgency: "normal", "Content-Length": "0" },
    signal: AbortSignal.timeout(5000),
  });
  return res.status;
}
const weekOf = (d = new Date()) => { const x = new Date(d); x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7)); return x.toISOString().slice(0, 10); };
async function logCapHit(memberId) {
  const week = weekOf();
  const [row] = await q(`/rest/v1/community_cap_hits?member_id=eq.${memberId}&week=eq.${week}&select=hits`);
  await q(`/rest/v1/community_cap_hits?on_conflict=member_id,week`, {
    method: "POST", body: { member_id: memberId, week, hits: (row?.hits || 0) + 1 }, headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
  });
}

// Sends one push covering every alert still waiting for her, if her settings and the limits allow it now.
// `bundle` is the daily bundle moment: team alerts set to "bundled daily" ride along then.
export async function tryPush(m, { bundle = false } = {}) {
  const p = prefsOf(m);
  const waiting = await q(`/rest/v1/community_notifications?member_id=eq.${m.id}&pushed_at=is.null&read_at=is.null&select=id,category`);
  const ready = waiting.filter((n) => n.category !== "team" || p.team.mode === "now" || bundle);
  if (!ready.length) return false;
  const teamOnly = ready.every((n) => n.category === "team");
  if (paused(p)) return false;
  if (inQuiet(p) && (!teamOnly || p.team.quiet)) return false;
  const state = m.notify_state || {};
  const recent = (state.pushes || []).filter((t) => Date.now() - Date.parse(t) < 3600000);
  if (recent.length >= PUSHES_PER_HOUR) {
    const hour = new Date().toISOString().slice(0, 13);
    if (state.capHour !== hour) {
      await logCapHit(m.id).catch((err) => console.error(err));
      await q(`/rest/v1/members?id=eq.${m.id}`, { method: "PATCH", body: { notify_state: { ...state, capHour: hour } } });
      m.notify_state = { ...state, capHour: hour };
    }
    return false;
  }
  const subs = pushOn() ? await q(`/rest/v1/community_push?member_id=eq.${m.id}&select=endpoint`) : [];
  const at = new Date().toISOString();
  let sent = 0;
  for (const s of subs) {
    try {
      const status = await pushTo(s.endpoint);
      if (status === 404 || status === 410) await q(`/rest/v1/community_push?endpoint=eq.${encodeURIComponent(s.endpoint)}`, { method: "DELETE" });
      else if (status < 300) sent++;
    } catch (err) { console.error("push", err.message); }
  }
  // Marked as delivered either way: without push she still sees them in the bell
  await q(`/rest/v1/community_notifications?id=in.(${ready.map((n) => n.id).join(",")})`, { method: "PATCH", body: { pushed_at: at } });
  if (sent) {
    const next = { ...state, pushes: [...recent, at].slice(-5) };
    await q(`/rest/v1/members?id=eq.${m.id}`, { method: "PATCH", body: { notify_state: next } });
    m.notify_state = next;
  }
  return sent > 0;
}

const MEMBER_COLS = "id,name,is_team,status,profile,notify_prefs,notify_state";
export const alertMembers = (filter) => listAllMembers(`status=eq.approved${filter ? `&${filter}` : ""}&select=${MEMBER_COLS}`);

// Runs fn on each item, `n` at a time. With `until` (a time in ms), stops starting new items
// once that time has passed and returns how many were left; alerts left this way stay waiting
// and the alert job sends them on its next run.
export async function eachLimited(items, n, fn, { until } = {}) {
  let i = 0, left = 0;
  const worker = async () => {
    while (i < items.length) {
      if (until && Date.now() > until) { left = items.length - i; i = items.length; return; }
      const it = items[i++];
      try { await fn(it); } catch (err) { console.error(err.message || err); }
    }
  };
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, worker));
  return left;
}
const PUSH_AT_ONCE = 16;

// Deliver alerts. items: [{ memberId, category, text, url, key?, rollup?, channel?, pinned? }]
// key: a thread key. While she has an unread alert with the same key, new activity updates that
// alert ("6 new replies on ...") instead of pushing again, until she opens it.
// pushBy (a time in ms): stop pushing at that time and leave the rest for the alert job's next run.
export async function deliver(items, actorId, { members, pushBy } = {}) {
  try {
    const seen = new Set();
    let list = items.filter((it) => it.memberId && it.memberId !== actorId && !seen.has(it.memberId) && seen.add(it.memberId));
    // A member who muted or blocked the actor gets no alerts from her (team and account notices still arrive)
    if (actorId && list.length) {
      const { silenced } = await silencedBy(actorId, list.map((it) => it.memberId));
      if (silenced.size) list = list.filter((it) => it.category === "account" || it.category === "team" || !silenced.has(it.memberId));
    }
    if (!list.length) return;
    const ids = list.map((it) => it.memberId);
    let rows = members;
    if (!rows) {
      rows = [];
      for (let i = 0; i < ids.length; i += 200) rows.push(...await listMembers(`id=in.(${ids.slice(i, i + 200).join(",")})&status=eq.approved&select=${MEMBER_COLS}`));
    }
    const byId = new Map(rows.map((m) => [m.id, m]));
    const keys = [...new Set(list.map((it) => it.key).filter(Boolean))];
    const open = [];
    if (keys.length) for (let i = 0; i < ids.length; i += 200) {
      open.push(...await q(`/rest/v1/community_notifications?member_id=in.(${ids.slice(i, i + 200).join(",")})&read_at=is.null&thread_key=in.(${keys.map((k) => `"${k}"`).join(",")})&select=id,member_id,thread_key,count`));
    }
    const fresh = [];
    for (const it of list) {
      const m = byId.get(it.memberId);
      if (!m || !allowed(prefsOf(m), m, it)) continue;
      const prior = it.key && open.find((o) => o.member_id === m.id && o.thread_key === it.key);
      if (prior) {
        const count = prior.count + 1;
        await q(`/rest/v1/community_notifications?id=eq.${prior.id}`, { method: "PATCH", body: { count, text: (it.rollup ? it.rollup(count) : it.text).slice(0, 240), url: it.url, created_at: new Date().toISOString() } });
        continue;
      }
      fresh.push({ member_id: m.id, text: it.text.slice(0, 240), url: it.url || "", category: it.category, thread_key: it.key || null });
    }
    if (!fresh.length) return;
    for (let i = 0; i < fresh.length; i += 500) {
      await q(`/rest/v1/community_notifications`, { method: "POST", body: fresh.slice(i, i + 500), headers: { Prefer: "return=minimal" } });
    }
    const to = [...new Set(fresh.map((f) => f.member_id))].map((id) => byId.get(id));
    await eachLimited(to, PUSH_AT_ONCE, (m) => tryPush(m), { until: pushBy });
  } catch (err) {
    console.error("deliver", err);
  }
}

// Everyone following a posting or post: thread commenters, (for postings) Interested and RSVP taps,
// and anyone who tapped the bell to follow, minus anyone who muted it.
export async function followersOf(kind, id) {
  const [coms, follows] = await Promise.all([
    q(`/rest/v1/community_comments?target_kind=eq.${kind}&target_id=eq.${id}&select=member_id`),
    q(`/rest/v1/community_follows?target_kind=eq.${kind}&target_id=eq.${id}&select=member_id,mode`),
  ]);
  const taps = kind === "posting" ? await q(`/rest/v1/posting_interest?posting_id=eq.${id}&select=member_id`) : [];
  const muted = new Set(follows.filter((f) => f.mode === "mute").map((f) => f.member_id));
  const all = [...coms, ...taps, ...follows.filter((f) => f.mode === "follow")].map((r) => r.member_id);
  return { followers: [...new Set(all)].filter((x) => !muted.has(x)), muted };
}

// Team alerts: review queue, reports, corrections
export async function teamAlert(text, url) {
  try {
    const team = await alertMembers("is_team=eq.true");
    await deliver(team.map((m) => ({ memberId: m.id, category: "team", text, url, key: "team" , rollup: (n) => `${n} team items are waiting for review` })), null, { members: team });
  } catch (err) {
    console.error("team alert", err);
  }
}
