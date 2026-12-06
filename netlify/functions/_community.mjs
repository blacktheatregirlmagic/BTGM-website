// Shared helpers for the BTGM Community (Feed, channels, posting threads, profiles, alerts).
// Brief: Notion "BTGM Community: Feature Brief (approved Dec 6, 2026)".
// Tables are in supabase/community.sql. Everything goes through the secret key, on the server.
//
// Extra Netlify settings this uses:
//   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY   push alerts (base64url P-256 keys). Without them, alerts
//                                         still appear in the app's bell, there's just no push.
import { createPrivateKey, sign, randomUUID } from "node:crypto";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { sb, signedIn, listMembers } from "./_members.mjs";
import { REGIONS, FIELDS } from "./opportunity-submit.mjs";

export { REGIONS, FIELDS };
export const REACTIONS = ["applause", "crown", "heart"];
export const BGS = ["lavender", "mint", "gold", "night"];
export const BUCKET = "community";
export const MAX_FILE = 10 * 1024 * 1024;
export const FILE_TYPES = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif", "application/pdf": "pdf" };
// Postings open to everyone wherever they live
export const NATIONAL_REGIONS = ["National tour", "Remote"];
export const THREAD_FILE_DAYS = 7; // files in a posting thread clear 7 days after the audition
export const NO_DATE_FILE_DAYS = 30; // when a posting gives no date, 30 days after upload

export const clean = (s, max) => String(s || "").replace(/\r/g, "").replace(/\n{3,}/g, "\n\n").trim().slice(0, max);
export const isUuid = (s) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(s || ""));
export const toUuid = (s) => {
  const h = String(s || "").replace(/[^a-f0-9]/gi, "").toLowerCase();
  return h.length === 32 ? `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}` : "";
};
export const quoteList = (arr) => arr.map((x) => `"${String(x).replace(/["\\]/g, "")}"`).join(",");

// Supabase table call that throws on failure
export async function q(path, opts = {}) {
  const r = await sb(path, opts);
  if (!r.ok) throw new Error(`${opts.method || "GET"} ${path.split("?")[0]} ${r.status}: ${r.data?.message || ""}`);
  return r.data;
}
export const insert = (table, row) => q(`/rest/v1/${table}`, { method: "POST", body: row, headers: { Prefer: "return=representation" } }).then((d) => d?.[0]);
export const patch = (table, filter, row) => q(`/rest/v1/${table}?${filter}`, { method: "PATCH", body: row, headers: { Prefer: "return=representation" } });

// Signed in, approved, and (for anything that writes) agreed to the guidelines and not muted.
export async function who(req) {
  const s = await signedIn(req);
  return s ? { me: s.member, cookies: s.cookies } : null;
}
export const isMuted = (m) => !!m.muted_until && new Date(m.muted_until) > new Date();
export function canPost(m) {
  if (!m.guidelines_at) return "Please read and agree to the community guidelines first.";
  if (isMuted(m)) return "Posting is paused on your account for now. Questions? Email admin@blacktheatregirlmagic.com.";
  return "";
}

// ---- Profiles ---------------------------------------------------------------
// profile = { item: { v, vis } , directory: bool, channels: [ids], show_join_handle: bool }
// vis: "team" (only me and the BTGM team), "regions" (members in my regions), "all" (all members).
export const VIS = ["team", "regions", "all"];
export const PROFILE_ITEMS = {
  photo: { kind: "path", vis: "all" },
  pronouns: { kind: "text", max: 40, vis: "all" },
  home_region: { kind: "region", vis: "all" },
  tour_regions: { kind: "regions", vis: "all" },
  fields: { kind: "fields", vis: "all" },
  unions: { kind: "list", options: ["AEA", "SAG-AFTRA", "AGMA", "AGVA", "AFM", "Other"], vis: "all" },
  voice: { kind: "text", max: 120, vis: "all" },
  dance: { kind: "text", max: 200, vis: "all" },
  skills: { kind: "text", max: 300, vis: "all" },
  training: { kind: "text", max: 400, vis: "all" },
  resume: { kind: "url", vis: "team" },
  website: { kind: "url", vis: "team" },
  reel: { kind: "url", vis: "team" },
  socials: { kind: "text", max: 200, vis: "team" },
  representation: { kind: "text", max: 200, vis: "team" },
  open_to: { kind: "list", options: ["Collaboration", "Mentoring", "Carpools", "Tour roommates"], vis: "all" },
  join_handle: { kind: "derived", vis: "team" },
};
export const regionsOf = (m) => {
  const p = m?.profile || {};
  return [...new Set([p.home_region?.v, ...(p.tour_regions?.v || [])].filter((r) => REGIONS.includes(r)))];
};

// What `viewer` may see of `owner`'s profile.
export function profileFor(owner, viewer, urls = {}) {
  const p = owner.profile || {};
  const self = viewer && viewer.id === owner.id;
  const team = !!viewer?.is_team;
  const shared = regionsOf(owner).some((r) => regionsOf(viewer).includes(r));
  const ok = (vis) => self || team || vis === "all" || (vis === "regions" && shared);
  const out = { id: owner.id, name: owner.name || "Member", label: owner.founding_leader ? "Founding Leader" : owner.source === "founding" ? "Founding Member" : owner.is_team ? "BTGM team" : "" };
  for (const [k, def] of Object.entries(PROFILE_ITEMS)) {
    if (k === "join_handle") {
      if (owner.social_handle && (self || team || (p.show_join_handle && ok(p.join_handle?.vis || "all")))) out.join_handle = owner.social_handle;
      continue;
    }
    const item = p[k];
    if (!item || item.v == null || item.v === "" || (Array.isArray(item.v) && !item.v.length)) continue;
    if (!ok(item.vis || def.vis)) continue;
    out[k] = k === "photo" ? urls[item.v] || null : item.v;
  }
  if (self) out.mine = p;
  return out;
}

// Name and photo for a set of member ids, for post and comment headers.
export async function authors(ids) {
  const list = [...new Set(ids)].filter(isUuid);
  if (!list.length) return new Map();
  const rows = await listMembers(`id=in.(${list.join(",")})&select=id,name,is_team,founding_leader,source,profile`);
  return new Map(rows.map((r) => [r.id, r]));
}
export const authorCard = (m, urls) => m
  ? { id: m.id, name: m.name || "Member", team: !!m.is_team, photo: (m.profile?.photo?.vis === "team" ? null : urls[m.profile?.photo?.v]) || null }
  : { id: null, name: "Former member", team: false, photo: null };

// ---- Files --------------------------------------------------------------------
// Upload: the browser asks for a one-time signed upload address and sends the file straight to storage.
export async function signedUpload(path) {
  const d = await q(`/storage/v1/object/upload/sign/${BUCKET}/${path}`, { method: "POST", body: {} });
  const url = d?.url || "";
  if (!url) throw new Error("no upload url");
  return `${process.env.SUPABASE_URL.replace(/\/+$/, "")}/storage/v1${url.startsWith("/") ? url : `/${url}`}`;
}
// Viewing: signed addresses good for 2 hours, for many files at once. Returns { path: url }.
export async function signedUrls(paths) {
  const list = [...new Set(paths.filter(Boolean))];
  if (!list.length) return {};
  const d = await q(`/storage/v1/object/sign/${BUCKET}`, { method: "POST", body: { expiresIn: 7200, paths: list } });
  const base = `${process.env.SUPABASE_URL.replace(/\/+$/, "")}/storage/v1`;
  const out = {};
  for (const x of d || []) if (x.signedURL && x.path) out[x.path] = base + x.signedURL;
  return out;
}
export async function removeFiles(paths) {
  if (!paths.length) return;
  await q(`/storage/v1/object/${BUCKET}`, { method: "DELETE", body: { prefixes: paths } });
}
// A member may only attach files she uploaded herself.
export function cleanMedia(list, memberId) {
  if (!Array.isArray(list)) return [];
  return list.slice(0, 6).map((x) => ({
    path: String(x?.path || ""),
    type: String(x?.type || ""),
    name: clean(x?.name, 120),
    w: Math.max(0, Math.min(10000, +x?.w || 0)),
    h: Math.max(0, Math.min(10000, +x?.h || 0)),
  })).filter((x) => x.path.startsWith(`m/${memberId}/`) && /^[a-z0-9/._-]+$/i.test(x.path) && FILE_TYPES[x.type]);
}
export const newPath = (memberId, type) => `m/${memberId}/${randomUUID()}.${FILE_TYPES[type]}`;
export const mediaPaths = (rows) => rows.flatMap((r) => (r.media || []).map((m) => m.path));

// ---- Link previews ---------------------------------------------------------------
function privateAddress(ip) {
  if (isIP(ip) === 6) {
    const v = ip.toLowerCase();
    if (v === "::1" || v === "::" || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe80")) return true;
    const m = v.match(/::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    return m ? privateAddress(m[1]) : false;
  }
  const [a, b] = ip.split(".").map(Number);
  return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
}
async function safeUrl(raw) {
  let u;
  try { u = new URL(raw); } catch { return null; }
  if (!/^https?:$/.test(u.protocol) || u.username || u.password) return null;
  if (u.port && !["80", "443"].includes(u.port)) return null;
  try {
    const addrs = await lookup(u.hostname, { all: true });
    if (!addrs.length || addrs.some((a) => privateAddress(a.address))) return null;
  } catch { return null; }
  return u;
}
const decode = (s) => String(s || "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\s+/g, " ").trim();
function metaTag(html, names) {
  for (const n of names) {
    const re1 = new RegExp(`<meta[^>]+(?:property|name)=["']${n}["'][^>]*content=["']([^"']*)["']`, "i");
    const re2 = new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${n}["']`, "i");
    const m = html.match(re1) || html.match(re2);
    if (m && m[1].trim()) return decode(m[1]);
  }
  return "";
}
// Known video sites play right in the Feed
export function videoOf(url) {
  let u;
  try { u = new URL(url); } catch { return null; }
  const h = u.hostname.replace(/^www\.|^m\./, "");
  let id;
  if (h === "youtu.be") id = u.pathname.slice(1).split("/")[0];
  else if (h === "youtube.com") id = u.searchParams.get("v") || (u.pathname.match(/^\/(?:shorts|embed|live)\/([\w-]{6,})/) || [])[1];
  if (id && /^[\w-]{6,20}$/.test(id)) {
    return { provider: "YouTube", embed: `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&playsinline=1`, image: `https://i.ytimg.com/vi/${id}/hqdefault.jpg` };
  }
  if (h === "vimeo.com" && /^\/\d+/.test(u.pathname)) return { provider: "Vimeo", embed: `https://player.vimeo.com/video/${u.pathname.split("/")[1]}?autoplay=1` };
  const tt = h.endsWith("tiktok.com") && u.pathname.match(/\/video\/(\d{8,})/);
  if (tt) return { provider: "TikTok", embed: `https://www.tiktok.com/embed/v2/${tt[1]}` };
  const ig = h === "instagram.com" && u.pathname.match(/^\/(?:[\w.]+\/)?(p|reel|tv)\/([\w-]+)/);
  if (ig) return { provider: "Instagram", embed: `https://www.instagram.com/${ig[1]}/${ig[2]}/embed` };
  return null;
}
export async function linkPreview(raw) {
  const first = await safeUrl(String(raw || "").trim());
  if (!first) return null;
  const video = videoOf(first.href);
  const out = { url: first.href, site: first.hostname.replace(/^www\./, ""), title: "", description: "", image: video?.image || "", video };
  let url = first;
  try {
    for (let hop = 0; hop < 4; hop++) {
      const res = await fetch(url.href, {
        redirect: "manual",
        signal: AbortSignal.timeout(4500),
        headers: { "User-Agent": "Mozilla/5.0 (compatible; BTGMLinkPreview/1.0; +https://blacktheatregirlmagic.com)", Accept: "text/html" },
      });
      if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
        url = await safeUrl(new URL(res.headers.get("location"), url).href);
        if (!url) return out;
        continue;
      }
      if (!res.ok || !/html/i.test(res.headers.get("content-type") || "")) return out;
      const reader = res.body.getReader();
      let html = "", got = 0;
      while (got < 400_000) {
        const { done, value } = await reader.read();
        if (done) break;
        got += value.length;
        html += Buffer.from(value).toString("utf8");
        if (/<\/head>/i.test(html)) break;
      }
      reader.cancel().catch(() => {});
      out.title = metaTag(html, ["og:title", "twitter:title"]) || decode((html.match(/<title[^>]*>([^<]*)/i) || [])[1]);
      out.description = metaTag(html, ["og:description", "twitter:description", "description"]).slice(0, 300);
      out.site = metaTag(html, ["og:site_name"]) || out.site;
      const img = metaTag(html, ["og:image:secure_url", "og:image", "twitter:image", "twitter:image:src"]);
      if (img && !out.image) {
        try { const iu = new URL(img, url); if (/^https?:$/.test(iu.protocol)) out.image = iu.href.replace(/^http:/, "https:"); } catch {}
      }
      break;
    }
  } catch (err) {
    console.error("preview", err.message);
  }
  out.title = out.title.slice(0, 200);
  out.site = out.site.slice(0, 80);
  return out;
}
export const firstUrl = (s) => (String(s || "").match(/https?:\/\/[^\s<>"']+/i) || [""])[0].replace(/[),.;!?]+$/, "");

// ---- Alerts -----------------------------------------------------------------------
const b64url = (buf) => Buffer.from(buf).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromB64url = (s) => Buffer.from(String(s).replace(/-/g, "+").replace(/_/g, "/"), "base64");
export const pushOn = () => !!(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);

// Push carries no message body: the phone wakes the app, and the app asks the site what's new.
// That keeps member content off the push services entirely.
async function pushTo(endpoint) {
  const pub = fromB64url(process.env.VAPID_PUBLIC_KEY);
  const key = createPrivateKey({
    key: { kty: "EC", crv: "P-256", d: process.env.VAPID_PRIVATE_KEY, x: b64url(pub.subarray(1, 33)), y: b64url(pub.subarray(33, 65)) },
    format: "jwk",
  });
  const aud = new URL(endpoint).origin;
  const head = b64url(JSON.stringify({ typ: "JWT", alg: "ES256" }));
  const body = b64url(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: "mailto:admin@blacktheatregirlmagic.com" }));
  const sig = b64url(sign("sha256", Buffer.from(`${head}.${body}`), { key, dsaEncoding: "ieee-p1363" }));
  const res = await fetch(endpoint, {
    method: "POST",
    headers: { Authorization: `vapid t=${head}.${body}.${sig}, k=${process.env.VAPID_PUBLIC_KEY}`, TTL: "86400", Urgency: "normal", "Content-Length": "0" },
    signal: AbortSignal.timeout(5000),
  });
  return res.status;
}

// One alert for each member in `ids` (minus the person who acted). Best effort: never blocks a post.
export async function notify(ids, actorId, text, url) {
  const to = [...new Set(ids)].filter((id) => isUuid(id) && id !== actorId);
  if (!to.length) return;
  try {
    await q(`/rest/v1/community_notifications`, { method: "POST", body: to.map((member_id) => ({ member_id, text: text.slice(0, 240), url })), headers: { Prefer: "return=minimal" } });
    if (!pushOn()) return;
    const subs = await q(`/rest/v1/community_push?member_id=in.(${to.join(",")})&select=endpoint`);
    await Promise.all((subs || []).map(async (s) => {
      try {
        const status = await pushTo(s.endpoint);
        if (status === 404 || status === 410) await q(`/rest/v1/community_push?endpoint=eq.${encodeURIComponent(s.endpoint)}`, { method: "DELETE" });
      } catch (err) { console.error("push", err.message); }
    }));
  } catch (err) {
    console.error("notify", err);
  }
}
