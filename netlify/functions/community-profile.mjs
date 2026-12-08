// Member profiles. Never public: only signed-in members, and each item shows only to the people
// its owner chose (only me and the BTGM team, members in my regions, or all members).
// GET  /api/community/profile               her own profile, to edit
// GET  /api/community/profile?id=<member>   another member's profile, as this viewer may see it
// GET  /api/community/profile?directory=1   members who opted in to the directory
// POST /api/community/profile { profile }   save her profile
// POST /api/community/profile { agree: true }        she agreed to the community guidelines
// POST /api/community/profile { channels: [ids] }    city channels she follows
import { json, sameSite, readBody, listMembers, updateMember } from "./_members.mjs";
import { checkBeta } from "./_beta.mjs";
import {
  q, who, agreed, isUuid, clean, profileFor, signedUrls, authorCard, cleanContact, PROFILE_ITEMS, VIS, REGIONS, FIELDS, regionsOf,
} from "./_community.mjs";
import { blocksFor } from "./_extras.mjs";

const url = (s) => {
  const v = clean(s, 500);
  if (!v) return "";
  const withScheme = /^https?:\/\//i.test(v) ? v : `https://${v}`;
  try { const u = new URL(withScheme); return /^https?:$/.test(u.protocol) ? u.href : ""; } catch { return ""; }
};

function cleanProfile(input, old, memberId) {
  const out = { ...old };
  for (const [k, def] of Object.entries(PROFILE_ITEMS)) {
    if (k === "join_handle") {
      const it = input.join_handle || {};
      out.join_handle = { vis: VIS.includes(it.vis) ? it.vis : "team" };
      continue;
    }
    if (!(k in input)) continue;
    const it = input[k] || {};
    const vis = VIS.includes(it.vis) ? it.vis : def.vis;
    let v;
    switch (def.kind) {
      case "text": v = clean(it.v, def.max); break;
      case "url": v = url(it.v); break;
      case "region": v = REGIONS.includes(it.v) ? it.v : ""; break;
      case "regions": v = (Array.isArray(it.v) ? it.v : []).filter((r) => REGIONS.includes(r)).slice(0, 11); break;
      case "fields": v = (Array.isArray(it.v) ? it.v : []).filter((r) => FIELDS.includes(r)); break;
      case "list": v = (Array.isArray(it.v) ? it.v : []).filter((r) => def.options.includes(r)); break;
      case "contact": v = cleanContact(it.v); break;
      case "path": v = typeof it.v === "string" && it.v.startsWith(`m/${memberId}/`) && /^[a-z0-9/._-]+$/i.test(it.v) ? it.v : ""; break;
      default: v = "";
    }
    out[k] = { v, vis };
  }
  out.show_join_handle = !!input.show_join_handle;
  out.directory = !!input.directory;
  out.no_tags = !!input.no_tags;
  // Member spotlight: off unless she turns it on. Even then, nothing is featured until she approves the words.
  out.spotlight_ok = !!input.spotlight_ok;
  return out;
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
      const u = new URL(req.url);
      // People she can @mention: approved members who allow tagging, by name
      if (u.searchParams.has("mention")) {
        const term = String(u.searchParams.get("mention") || "").replace(/[^\p{L}\p{M}' .-]/gu, "").trim().slice(0, 40);
        if (!term) return json({ items: [] }, 200, cookies);
        const rows = await listMembers(`status=eq.approved&id=neq.${me.id}&name=ilike.${encodeURIComponent(`*${term.replace(/[*.]/g, " ").trim()}*`)}&select=id,name,is_team,profile&order=name.asc&limit=20`);
        const { blocked } = await blocksFor(me);
        const allowed = rows.filter((r) => !r.profile?.no_tags && !blocked.has(r.id)).slice(0, 8);
        const urls = await signedUrls(allowed.map((r) => (r.profile?.photo?.vis === "team" ? "" : r.profile?.photo?.v)));
        return json({ items: allowed.map((r) => authorCard(r, urls)) }, 200, cookies);
      }
      if (u.searchParams.get("directory")) {
        const rows = await listMembers(`status=eq.approved&profile->>directory=eq.true&select=id,name,email,is_team,founding_leader,source,social_handle,profile,beta&order=name.asc&limit=3000`);
        const urls = await signedUrls(rows.map((r) => (r.profile?.photo?.vis === "team" ? "" : r.profile?.photo?.v)));
        const items = rows.map((r) => profileFor(r, me, urls)).map((p) => ({
          id: p.id, name: p.name, label: p.label, photo: p.photo || null, pronouns: p.pronouns || "",
          home_region: p.home_region || "", fields: p.fields || [],
        }));
        return json({ items }, 200, cookies);
      }
      const id = u.searchParams.get("id");
      if (id && id !== me.id) {
        if (!isUuid(id)) return json({ error: "Not found" }, 404, cookies);
        const [owner] = await listMembers(`id=eq.${id}&status=eq.approved&select=id,name,email,is_team,founding_leader,source,social_handle,profile,beta`);
        if (!owner) return json({ error: "This member isn't in the network right now." }, 404, cookies);
        // Across a block, profiles don't open (the team still sees everything)
        const bl = await blocksFor(me);
        if (!me.is_team && !owner.is_team && bl.blocked.has(owner.id)) return json({ error: "This profile isn't available." }, 404, cookies);
        const urls = await signedUrls([owner.profile?.photo?.v]);
        return json({ profile: profileFor(owner, me, urls), blockMode: bl.mine.get(owner.id) || null }, 200, cookies);
      }
      const urls = await signedUrls([me.profile?.photo?.v]);
      const channels = await q(`/rest/v1/community_channels?select=id,name,blurb,kind,region,team_only&order=sort.asc`);
      return json({
        profile: profileFor(me, me, urls),
        socialHandle: me.social_handle || "",
        guidelines: agreed(me),
        muted: me.muted_until && new Date(me.muted_until) > new Date() ? me.muted_until : null,
        myRegions: regionsOf(me),
        channels,
        options: { regions: REGIONS, fields: FIELDS, unions: PROFILE_ITEMS.unions.options, openTo: PROFILE_ITEMS.open_to.options, vis: VIS },
      }, 200, cookies);
    }

    if (req.method !== "POST") return json({ error: "Use GET or POST" }, 405, cookies);
    const f = await readBody(req);
    if (f.agree === true) {
      if (f.pledge !== true) return json({ error: "Please check the pledge box first." }, 400, cookies);
      const now = new Date().toISOString();
      await updateMember(me.id, { guidelines_at: now, profile: { ...(me.profile || {}), pledge_at: now } });
      return json({ ok: true }, 200, cookies);
    }
    if (Array.isArray(f.channels)) {
      const real = await q(`/rest/v1/community_channels?kind=eq.city&select=id`);
      const ids = f.channels.filter((c) => real.some((r) => r.id === c)).slice(0, 50);
      await updateMember(me.id, { profile: { ...(me.profile || {}), channels: ids } });
      return json({ ok: true, channels: ids }, 200, cookies);
    }
    if (f.profile && typeof f.profile === "object") {
      const next = cleanProfile(f.profile, me.profile || {}, me.id);
      await updateMember(me.id, { profile: next });
      // Beta Phase 2 is stamped the moment her profile is complete
      await checkBeta({ ...me, profile: next }).catch((err) => console.error(err));
      return json({ ok: true }, 200, cookies);
    }
    return json({ error: "Bad request" }, 400, cookies);
  } catch (err) {
    console.error(err);
    return json({ error: "Profiles aren't available right now. Please try again in a minute." }, 503, cookies);
  }
};

export const config = { path: "/api/community/profile" };
