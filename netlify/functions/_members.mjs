// Shared helpers for the member app functions.
// Settings come from Netlify environment variables:
//   SUPABASE_URL               the btgm-members project address
//   SUPABASE_PUBLISHABLE_KEY   public key, used to check a member's own session
//   SUPABASE_SECRET_KEY        server-only key, used to read and write the member list
//   RESEND_API_KEY, BTGM_FROM_EMAIL   for sign-in and welcome emails
//
// The member list is only ever read here, on the server. The browser holds two
// sign-in cookies it cannot read (HttpOnly) and nothing else.

import { timingSafeEqual, createHash } from "node:crypto";

export const INVITES_PER_MEMBER = 3;
export const INVITES_PER_LEADER = 10;
// Founding Leaders (the former Facebook group admins and moderators) get 10 invites.
// Finishing Phase 2 of the beta tester program adds 2 more (see _beta.mjs).
export const BETA_EXTRA_INVITES = 2;
export const inviteLimit = (m) => (m && m.founding_leader ? INVITES_PER_LEADER : INVITES_PER_MEMBER) + (m && m.beta && m.beta.p2 ? BETA_EXTRA_INVITES : 0);
// The label shown on her account: Founding Leader, Founding Member, or none
export const memberLabel = (m) => (m.founding_leader ? "Founding Leader" : m.source === "founding" ? "Founding Member" : "");

// Founding members can claim their place from Dec 21, 2026 (the members' soft launch) through Mar 31, 2027 (Eastern time)
export function foundingLaneOpen(now = new Date()) {
  return now >= new Date("2026-12-21T05:00:00Z") && now < new Date("2027-04-01T04:00:00Z");
}
export const WAIT_HOURS = 48;
const AT = "btgm_at";
const RT = "btgm_rt";

export function json(data, status = 200, cookies = []) {
  const headers = new Headers({ "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  for (const c of cookies) headers.append("Set-Cookie", c);
  return new Response(JSON.stringify(data), { status, headers });
}

export const isEmail = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
export const oneLine = (s) => String(s || "").replace(/[\r\n]+/g, " ").trim();
export const cleanEmail = (s) => oneLine(s).toLowerCase().slice(0, 200);

export function configured() {
  const e = process.env;
  return !!(e.SUPABASE_URL && e.SUPABASE_PUBLISHABLE_KEY && e.SUPABASE_SECRET_KEY && e.RESEND_API_KEY && e.BTGM_FROM_EMAIL);
}

const base = () => process.env.SUPABASE_URL.replace(/\/+$/, "");

// ---- Supabase calls -------------------------------------------------------

export async function sb(path, { method = "GET", body, key, bearer, headers = {} } = {}) {
  const k = key || process.env.SUPABASE_SECRET_KEY;
  const res = await fetch(`${base()}${path}`, {
    method,
    headers: { apikey: k, Authorization: `Bearer ${bearer || k}`, "Content-Type": "application/json", ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => null);
  return { ok: res.ok, status: res.status, data };
}

// Member list (table public.members), always with the secret key
export async function findMember(email) {
  const r = await sb(`/rest/v1/members?email=eq.${encodeURIComponent(email)}&select=*&limit=1`);
  if (!r.ok) throw new Error(`members read ${r.status}`);
  return r.data?.[0] || null;
}
export async function listMembers(query) {
  const r = await sb(`/rest/v1/members?${query}`);
  if (!r.ok) throw new Error(`members list ${r.status}`);
  return r.data || [];
}

// Every matching row, however many there are. Supabase hands back at most 1,000 rows per
// request (its "max rows" setting), so a single read with limit=5000 quietly stops at 1,000.
// This reads page after page until a page comes back empty. `path` must include an order=
// so pages don't overlap; any limit= or offset= in it is replaced.
export async function sbAll(path, { pageSize = 1000, max = 500000 } = {}) {
  const [p, qs = ""] = path.split("?");
  const params = qs.split("&").filter((x) => x && !/^(limit|offset)=/.test(x));
  if (!params.some((x) => x.startsWith("order="))) throw new Error(`sbAll needs an order: ${p}`);
  const out = [];
  while (out.length < max) {
    const r = await sb(`${p}?${[...params, `limit=${pageSize}`, `offset=${out.length}`].join("&")}`);
    if (!r.ok) throw new Error(`${p} read ${r.status}: ${r.data?.message || ""}`);
    const rows = r.data || [];
    if (!rows.length) break;
    out.push(...rows);
  }
  return out;
}
// Every member matching `query` (no row limit). Sorted by id unless the query sorts.
export function listAllMembers(query) {
  const q = query.includes("order=") ? query.replace(/order=([^&]*)/, (_, o) => `order=${o},id.asc`) : `${query}&order=id.asc`;
  return sbAll(`/rest/v1/members?${q}`);
}

// ---- Request limits (supabase/rate-limits.sql) --------------------------------
// The visitor's address as a one-way fingerprint, so raw addresses are never stored.
export function visitorKey(req, context) {
  const ip = context?.ip || req.headers.get("x-nf-client-connection-ip") || req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  return createHash("sha256").update(`${process.env.SUPABASE_SECRET_KEY || ""}|${ip}`).digest("hex").slice(0, 24);
}
// true while `key` is under `max` tries in the current window. Fails open: if the limits
// table isn't set up yet, or Supabase can't be reached, the request goes ahead as before.
export async function underLimit(key, max, windowSeconds = 3600) {
  try {
    const r = await sb(`/rest/v1/rpc/hit_rate_limit`, { method: "POST", body: { p_key: key, p_window_seconds: windowSeconds, p_max: max } });
    if (!r.ok) return true;
    return r.data !== false;
  } catch {
    return true;
  }
}
export const TOO_MANY = "Too many tries from this connection. Please wait an hour and try again, or email admin@blacktheatregirlmagic.com.";
export async function addMember(row) {
  const r = await sb(`/rest/v1/members`, { method: "POST", body: row, headers: { Prefer: "return=representation" } });
  if (!r.ok) throw new Error(`members add ${r.status}: ${r.data?.message || ""}`);
  return r.data?.[0];
}
export async function updateMember(id, patch) {
  const r = await sb(`/rest/v1/members?id=eq.${encodeURIComponent(id)}`, {
    method: "PATCH", body: patch, headers: { Prefer: "return=representation" },
  });
  if (!r.ok) throw new Error(`members update ${r.status}: ${r.data?.message || ""}`);
  return r.data?.[0];
}

// ---- Member interest in postings (table public.posting_interest) ------------
// kind is "interested" (any posting) or "going" (RSVP for an in-person open call).

export const INTEREST_KINDS = ["interested", "going"];
const uuid = (s) => {
  const h = String(s || "").replace(/[^a-f0-9]/gi, "").toLowerCase();
  return h.length === 32 ? `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}` : "";
};
export const postingUuid = uuid;

// Every tap, optionally for one posting. Small: one row per member per posting per kind.
export async function listInterest(postingId) {
  const one = postingId ? `posting_id=eq.${uuid(postingId)}&` : "";
  return sbAll(`/rest/v1/posting_interest?${one}select=posting_id,member_id,kind,created_at&order=created_at.asc,member_id.asc,posting_id.asc,kind.asc`);
}

// { postingId: { interested, going } } from a list of taps
export function countInterest(rows) {
  const out = {};
  for (const row of rows) {
    const c = (out[row.posting_id] ||= { interested: 0, going: 0 });
    if (row.kind in c) c[row.kind]++;
  }
  return out;
}

export async function setInterest(memberId, postingId, kind, on) {
  const pid = uuid(postingId);
  if (!pid || !INTEREST_KINDS.includes(kind)) throw new Error("bad interest");
  const r = on
    ? await sb(`/rest/v1/posting_interest?on_conflict=posting_id,member_id,kind`, {
        method: "POST", body: { posting_id: pid, member_id: memberId, kind },
        headers: { Prefer: "resolution=ignore-duplicates,return=minimal" },
      })
    : await sb(`/rest/v1/posting_interest?posting_id=eq.${pid}&member_id=eq.${memberId}&kind=eq.${kind}`, {
        method: "DELETE", headers: { Prefer: "return=minimal" },
      });
  if (!r.ok) throw new Error(`interest ${on ? "add" : "remove"} ${r.status}`);
}

// One-time sign-in link for an email. Returns the pieces the confirm page needs.
export async function makeSignInToken(email) {
  const r = await sb(`/auth/v1/admin/generate_link`, { method: "POST", body: { type: "magiclink", email } });
  const token = r.data?.hashed_token || r.data?.properties?.hashed_token;
  const type = r.data?.verification_type || r.data?.properties?.verification_type || "magiclink";
  // The same request also returns a short code (8 digits in the btgm-members project) that can be typed in instead of tapping the link
  const code = r.data?.email_otp || r.data?.properties?.email_otp || "";
  if (!r.ok || !token) throw new Error(`sign-in link ${r.status}: ${r.data?.msg || r.data?.message || ""}`);
  return { token, type, code };
}
// Trades an emailed sign-in code (typed in by the member) for a session.
// Using either the code or the link uses up both.
export async function redeemSignInCode(email, code) {
  const r = await sb(`/auth/v1/verify`, {
    method: "POST", key: process.env.SUPABASE_PUBLISHABLE_KEY, body: { type: "email", email, token: code },
  });
  return r.ok && r.data?.access_token ? r.data : null;
}
export async function redeemSignInToken(token, type) {
  const r = await sb(`/auth/v1/verify`, {
    method: "POST", key: process.env.SUPABASE_PUBLISHABLE_KEY, body: { type, token_hash: token },
  });
  return r.ok && r.data?.access_token ? r.data : null;
}
async function userFor(accessToken) {
  const r = await sb(`/auth/v1/user`, { key: process.env.SUPABASE_PUBLISHABLE_KEY, bearer: accessToken });
  return r.ok && r.data?.email ? r.data : null;
}
async function refresh(refreshToken) {
  const r = await sb(`/auth/v1/token?grant_type=refresh_token`, {
    method: "POST", key: process.env.SUPABASE_PUBLISHABLE_KEY, body: { refresh_token: refreshToken },
  });
  return r.ok && r.data?.access_token ? r.data : null;
}
export async function endSession(accessToken) {
  if (!accessToken) return;
  await sb(`/auth/v1/logout?scope=local`, {
    method: "POST", key: process.env.SUPABASE_PUBLISHABLE_KEY, bearer: accessToken,
  }).catch(() => {});
}

// ---- Cookies and sessions -------------------------------------------------

function readCookies(req) {
  const out = {};
  for (const part of (req.headers.get("cookie") || "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
const cookie = (name, value, maxAge) =>
  `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;

export function sessionCookies(session) {
  return [
    cookie(AT, session.access_token, Math.max(60, (session.expires_in || 3600) - 60)),
    cookie(RT, session.refresh_token, 60 * 60 * 24 * 60),
  ];
}
export const clearCookies = () => [cookie(AT, "", 0), cookie(RT, "", 0)];
export const accessTokenOf = (req) => readCookies(req)[AT] || "";

// Who is signed in? Returns { member, cookies } for an approved member, or null.
// `cookies` must be passed to json() so a renewed session reaches the browser.
// A return visit on a saved sign-in renews the session (about once an hour of
// use), and that renewal is recorded as a visit in last_seen_at, the same column
// a fresh sign-in sets in member-verify. The team's member activity reads it.
export async function signedIn(req) {
  const c = readCookies(req);
  let cookies = [];
  let renewed = false;
  let user = c[AT] ? await userFor(c[AT]) : null;
  if (!user && c[RT]) {
    const fresh = await refresh(c[RT]);
    if (fresh) {
      user = fresh.user?.email ? fresh.user : await userFor(fresh.access_token);
      cookies = sessionCookies(fresh);
      renewed = true;
    }
  }
  if (!user) return null;
  const member = await findMember(cleanEmail(user.email));
  if (!member || member.status !== "approved") return null;
  if (renewed) await recordVisit(member);
  return { member, cookies };
}

// Best effort: a visit that can't be recorded never blocks the member.
async function recordVisit(member) {
  const at = new Date().toISOString();
  try {
    await updateMember(member.id, { last_seen_at: at });
    member.last_seen_at = at;
  } catch (err) {
    console.error(err);
  }
}

// Forms must be sent from this site itself
export function sameSite(req) {
  const origin = req.headers.get("origin");
  if (!origin) return true;
  try {
    return new URL(origin).host === new URL(req.url).host;
  } catch {
    return false;
  }
}

export async function readBody(req) {
  try {
    const b = await req.json();
    return b && typeof b === "object" ? b : {};
  } catch {
    return {};
  }
}

// ---- Email ----------------------------------------------------------------

export async function sendEmail(to, subject, text, replyTo) {
  const msg = { from: process.env.BTGM_FROM_EMAIL, to: [to], subject, text };
  if (replyTo) msg.reply_to = replyTo;
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify(msg),
  });
  if (!res.ok) throw new Error(`Email ${res.status}: ${await res.text().catch(() => "")}`);
}

const FOOT = [
  "",
  "Black Theatre Girl Magic is a network for Black and Brown women in the performing arts.",
  "If you didn't ask for this email, you can ignore it.",
].join("\n");

// Emails a one-time sign-in link. `intro` is the opening line or lines.
export async function sendSignInLink(req, member, subject, intro) {
  const { token, type, code } = await makeSignInToken(member.email);
  const link = `${new URL(req.url).origin}/members/confirm?t=${encodeURIComponent(token)}&k=${encodeURIComponent(type)}`;
  const hello = member.name ? `Hello ${member.name.split(" ")[0]},` : "Hello,";
  const lines = [hello, "", intro, "", link, ""];
  if (code) {
    lines.push(
      "Using the BTGM app on your home screen? Type this code on its sign-in screen instead:",
      "", code, "",
      "The link and the code work once and expire in an hour."
    );
  } else {
    lines.push("The link works once and expires in an hour.");
  }
  const text = [...lines, FOOT].join("\n");
  await sendEmail(member.email, subject, text);
  await updateMember(member.id, { last_link_at: new Date().toISOString() });
}

// A member can ask for a new link once a minute
export const linkTooSoon = (member) =>
  !!member.last_link_at && Date.now() - new Date(member.last_link_at).getTime() < 60_000;

// What the browser is allowed to know about a member
export const publicMember = (m) => ({ id: m.id, name: m.name, email: m.email, isTeam: !!m.is_team, source: m.source, label: memberLabel(m) });

// The email sent when BTGM can't confirm a request (approved copy, Nov 27, 2026).
// Replies go to admin@ so she can answer it.
export async function sendCantConfirm(member) {
  const first = (member.name || "").trim().split(/\s+/)[0];
  const text = [
    first ? `Hi ${first},` : "Hi,",
    "",
    "Thank you for your interest in Black Theatre Girl Magic. We review every request by hand to keep the space safe for our members, and we weren't able to confirm your identity or eligibility from the information we received, so we can't approve this request right now.",
    "",
    "If you think we got this wrong, please send a message to @blacktheatregirlmagic on Instagram from the account you listed, or reply to this email and we can set up a short Zoom call to confirm who you are. We're glad to take another look.",
    "",
    "With care,",
    "The Black Theatre Girl Magic team",
  ].join("\n");
  await sendEmail(member.email, "Your request to join Black Theatre Girl Magic", text, "admin@blacktheatregirlmagic.com");
}

// ---- Members-only parts of the Opportunity Board ---------------------------

// The shared member code still works for as long as BTGM_MEMBER_CODE is set in Netlify.
// Delete that variable to retire the code and make sign-in the only way in.
export const codeOn = () => !!(process.env.BTGM_MEMBER_CODE || "").trim();
function codeMatches(given) {
  const real = (process.env.BTGM_MEMBER_CODE || "").trim().toLowerCase();
  if (!real) return false;
  const a = Buffer.from(String(given || "").trim().toLowerCase());
  const b = Buffer.from(real);
  return a.length === b.length && timingSafeEqual(a, b);
}

// A signed-in member gets in. So does anyone with the member code, while the code is on.
// Returns { ok, member, cookies, error }. `member` is null when the code was used.
export async function memberAccess(req, code) {
  if (configured() && /btgm_(at|rt)=/.test(req.headers.get("cookie") || "")) {
    try {
      const s = await signedIn(req);
      if (s) return { ok: true, member: s.member, cookies: s.cookies };
    } catch (err) {
      console.error(err);
    }
  }
  if (codeMatches(code)) return { ok: true, member: null, cookies: [] };
  const error = String(code || "").trim()
    ? "That member code didn't work. Sign in instead, or get the current code from BTGM."
    : "This part is for BTGM members. Please sign in.";
  return { ok: false, member: null, cookies: [], error };
}
