// Shared helpers for the BTGM Community (Feed, channels, posting threads, profiles, alerts).
// Brief: Notion "BTGM Community: Feature Brief (approved Dec 6, 2026)".
// Tables are in supabase/community.sql. Everything goes through the secret key, on the server.
//
// Extra Netlify settings this uses:
//   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY   push alerts (base64url P-256 keys). Without them, alerts
//                                         still appear in the app's bell, there's just no push.
import { randomUUID } from "node:crypto";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { sb, signedIn, listMembers } from "./_members.mjs";
import { badgesOf } from "./_beta.mjs";
import { silencedBy } from "./_extras.mjs";
import { REGIONS, FIELDS } from "./opportunity-submit.mjs";

export { REGIONS, FIELDS };
export const REACTIONS = ["applause", "crown", "heart"];
export const BGS = ["lavender", "mint", "gold", "night"];
export const BUCKET = "community";
export const MAX_FILE = 10 * 1024 * 1024; // photos and PDFs
export const MAX_AV_FILE = 50 * 1024 * 1024; // videos and audio (Supabase's own per-file ceiling on this plan)
export const MAX_MEDIA = 20; // photos and files on one post, draft, scheduled post or comment
export const FILE_TYPES = {
  "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif", "application/pdf": "pdf",
  "video/mp4": "mp4", "video/quicktime": "mov", "video/webm": "webm",
  "audio/mpeg": "mp3", "audio/mp4": "m4a", "audio/x-m4a": "m4a", "audio/aac": "aac", "audio/wav": "wav", "audio/x-wav": "wav",
};
export const isAV = (type) => /^(video|audio)\//.test(String(type || ""));
export const maxFor = (type) => (isAV(type) ? MAX_AV_FILE : MAX_FILE);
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
// Agreed means the guidelines and the "stays in BTGM" pledge (added Dec 2026; everyone takes it once, including earlier agreers).
export const agreed = (m) => !!m.guidelines_at && !!m.profile?.pledge_at;
export function canPost(m) {
  if (!agreed(m)) return "Please read and agree to the community guidelines first.";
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
  contact: { kind: "contact", vis: "team" },
  join_handle: { kind: "derived", vis: "team" },
};
// "Contact me": up to 5 handles or links plus a short note. Never email or phone (brief section 14).
const EMAIL_RE = /[^\s@<>()]+@[^\s@<>()]+\.[a-z]{2,}/gi;
const PHONE_RE = /\+?\d[\d\s().-]{6,}\d/g;
const noContactInfo = (s) => String(s || "").replace(EMAIL_RE, "").replace(PHONE_RE, "").replace(/\s{2,}/g, " ").trim();
export function cleanContact(v) {
  const raw = v && typeof v === "object" ? v : {};
  const links = (Array.isArray(raw.links) ? raw.links : []).map((x) => clean(x, 120).replace(/\s+/g, ""))
    .filter((x) => x && !/^mailto:|^tel:/i.test(x) && !new RegExp(`^${EMAIL_RE.source}$`, "i").test(x) && !/^\+?[\d().-]{7,}$/.test(x)).slice(0, 5);
  const note = noContactInfo(clean(raw.note, 160));
  return links.length || note ? { links, note } : "";
}

// @mentions are stored in text as @[Name](member:<id>). The server checks every one before saving.
export const MENTION_RE = /@\[([^\]\n]{1,80})\]\(member:([0-9a-f-]{36})\)/gi;
export const plainMentions = (s) => String(s || "").replace(MENTION_RE, (all, name) => `@${name}`);
const tagName = (n) => String(n || "Member").replace(/[\[\]()\n]/g, "").trim().slice(0, 80) || "Member";
// Keeps tags for approved members who allow tagging (and the author herself); other tags become plain text.
// Returns the cleaned text and who should be alerted (never the author).
export async function resolveMentions(body, me) {
  const ids = [...new Set([...String(body || "").matchAll(MENTION_RE)].map((m) => m[2].toLowerCase()))].filter(isUuid).slice(0, 10);
  if (!ids.length) return { body: plainMentions(body), ids: [] };
  const rows = await listMembers(`id=in.(${ids.join(",")})&status=eq.approved&select=id,name,profile`);
  const { blocked } = await silencedBy(me.id, rows.map((r) => r.id));
  const ok = new Map(rows.filter((r) => r.id === me.id || (!r.profile?.no_tags && !blocked.has(r.id))).map((r) => [r.id, r]));
  const out = String(body).replace(MENTION_RE, (all, name, id) => {
    const r = ok.get(id.toLowerCase());
    return r ? `@[${tagName(r.name)}](member:${r.id})` : `@${tagName(name)}`;
  });
  return { body: out, ids: [...ok.keys()].filter((id) => id !== me.id) };
}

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
  const out = { id: owner.id, name: owner.name || "Member", label: owner.founding_leader ? "Founding Leader" : owner.source === "founding" ? "Founding Member" : owner.is_team ? "BTGM team" : "", badges: badgesOf(owner) };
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
  const base = `${process.env.SUPABASE_URL.replace(/\/+$/, "")}/storage/v1`;
  const out = {};
  // In batches, so a long list (every member's photo) stays a reasonable size per request
  for (let i = 0; i < list.length; i += 500) {
    const d = await q(`/storage/v1/object/sign/${BUCKET}`, { method: "POST", body: { expiresIn: 7200, paths: list.slice(i, i + 500) } });
    for (const x of d || []) if (x.signedURL && x.path) out[x.path] = base + x.signedURL;
  }
  return out;
}
export async function removeFiles(paths) {
  if (!paths.length) return;
  await q(`/storage/v1/object/${BUCKET}`, { method: "DELETE", body: { prefixes: paths } });
}
// A member may only attach files she uploaded herself.
export function cleanMedia(list, memberId) {
  if (!Array.isArray(list)) return [];
  return list.slice(0, MAX_MEDIA).map((x) => ({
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
  // YouTube and Vimeo block plain page fetches but answer oEmbed with the title
  if (video) {
    const oe = /vimeo/i.test(video.provider || "") ? `https://vimeo.com/api/oembed.json?url=${encodeURIComponent(first.href)}`
      : /youtube/i.test(video.provider || "") ? `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(first.href)}` : "";
    if (oe) {
      try {
        const r = await fetch(oe, { signal: AbortSignal.timeout(4000) });
        if (r.ok) { const d = await r.json(); out.title = decode(d.title || ""); out.site = d.provider_name || out.site; if (!out.image && d.thumbnail_url) out.image = d.thumbnail_url; }
      } catch {}
      if (out.title) return { ...out, title: out.title.slice(0, 200) };
    }
  }
  try {
    for (let hop = 0; hop < 4; hop++) {
      const res = await fetch(url.href, {
        redirect: "manual",
        signal: AbortSignal.timeout(4500),
        headers: {
          "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 BTGMLinkPreview/1.1",
          Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          "Accept-Language": "en-US,en;q=0.9",
        },
      });
      if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
        url = await safeUrl(new URL(res.headers.get("location"), url).href);
        if (!url) return out;
        continue;
      }
      if (!res.ok || !/html/i.test(res.headers.get("content-type") || "")) { console.error("preview", url.hostname, res.status, res.headers.get("content-type")); break; }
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

// ---- Alerts: see _notify.mjs (member notification settings) ----
export { deliver, followersOf, teamAlert, pushOn } from "./_notify.mjs";
