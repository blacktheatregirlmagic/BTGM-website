// Alerts (the bell), push subscriptions, notification settings and the follow/mute bell on items.
// GET  /api/community/alerts                  latest alerts, unread count, her settings
// GET  /api/community/alerts?latest=1         what the phone notification should say
// GET  /api/community/alerts?follow=post|posting&id=   her bell on one item: follow | mute | auto | ""
// POST /api/community/alerts { subscribe: PushSubscription } | { unsubscribe: endpoint }
// POST /api/community/alerts { read: true }   mark all read
// POST /api/community/alerts { prefs }        save notification settings
// POST /api/community/alerts { pause: "1h" | "tomorrow" | "1w" | "off" }
// POST /api/community/alerts { follow: { kind, id, mode: "follow" | "mute" | "" } }
// POST /api/community/alerts { tz }           her phone's time zone, for quiet hours
import { json, sameSite, readBody, updateMember } from "./_members.mjs";
import { q, who, isUuid, toUuid, regionsOf } from "./_community.mjs";
import { pushOn, prefsOf, cleanPrefs, presetValues, localParts, tryPush, followersOf, WORK_TYPES, PUSHES_PER_HOUR } from "./_notify.mjs";

const PUSH_HOSTS = /(^|\.)(googleapis\.com|mozilla\.com|mozaws\.net|push\.apple\.com|notify\.windows\.com|push\.services\.mozilla\.com)$/i;

function pauseUntil(choice, tz) {
  const now = Date.now();
  if (choice === "1h") return new Date(now + 3600000).toISOString();
  if (choice === "1w") return new Date(now + 7 * 86400000).toISOString();
  if (choice === "tomorrow") {
    // 8 AM tomorrow in her time zone (or the end of her quiet hours if that's the bundle start)
    for (let h = 1; h <= 36; h++) {
      const t = new Date(now + h * 3600000);
      const lp = localParts(tz, t);
      if (lp.hour === 8 && lp.date !== localParts(tz).date) return new Date(Math.floor(t.getTime() / 3600000) * 3600000).toISOString();
    }
  }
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
    const u = new URL(req.url);
    if (req.method === "GET") {
      if (u.searchParams.get("latest")) {
        const rows = await q(`/rest/v1/community_notifications?member_id=eq.${me.id}&read_at=is.null&pushed_at=not.is.null&select=text,url,pushed_at&order=pushed_at.desc,created_at.desc&limit=20`);
        const top = rows[0];
        if (!top) return json({ alert: null }, 200, cookies);
        const more = rows.filter((r) => r.pushed_at === top.pushed_at).length - 1;
        return json({ alert: { text: more > 0 ? `${top.text} (and ${more} more)` : top.text, url: more > 0 ? "/members/home#alerts" : top.url } }, 200, cookies);
      }
      const fk = u.searchParams.get("follow");
      if (fk) {
        const id = fk === "posting" ? toUuid(u.searchParams.get("id")) : u.searchParams.get("id");
        if (!["post", "posting"].includes(fk) || !isUuid(id)) return json({ error: "Bad request" }, 400, cookies);
        const [row] = await q(`/rest/v1/community_follows?member_id=eq.${me.id}&target_kind=eq.${fk}&target_id=eq.${id}&select=mode`);
        if (row?.mode) return json({ mode: row.mode }, 200, cookies);
        // No bell choice: she still follows automatically once she comments, taps Interested or RSVPs
        const { followers } = await followersOf(fk, id);
        return json({ mode: followers.includes(me.id) ? "auto" : "" }, 200, cookies);
      }
      const items = await q(`/rest/v1/community_notifications?member_id=eq.${me.id}&select=id,text,url,read_at,created_at&order=created_at.desc&limit=40`);
      return json({
        items, unread: items.filter((i) => !i.read_at).length,
        pushKey: pushOn() ? process.env.VAPID_PUBLIC_KEY : "",
        prefs: prefsOf(me), presets: { essentials: presetValues("essentials"), balanced: presetValues("balanced"), everything: presetValues("everything") },
        workTypes: Object.keys(WORK_TYPES), pushesPerHour: PUSHES_PER_HOUR, myRegions: regionsOf(me), isTeam: !!me.is_team,
      }, 200, cookies);
    }
    if (req.method !== "POST") return json({ error: "Use GET or POST" }, 405, cookies);
    const f = await readBody(req);

    if (f.read) {
      await q(`/rest/v1/community_notifications?member_id=eq.${me.id}&read_at=is.null`, { method: "PATCH", body: { read_at: new Date().toISOString() } });
      return json({ ok: true }, 200, cookies);
    }
    if (f.prefs && typeof f.prefs === "object") {
      const next = cleanPrefs(f.prefs);
      await updateMember(me.id, { notify_prefs: next });
      return json({ ok: true, prefs: prefsOf({ ...me, notify_prefs: next }) }, 200, cookies);
    }
    if (typeof f.tz === "string") {
      const p = prefsOf(me);
      const next = cleanPrefs({ ...p, tz: f.tz });
      if (next.tz !== p.tz) await updateMember(me.id, { notify_prefs: { ...(me.notify_prefs || {}), tz: next.tz } });
      return json({ ok: true }, 200, cookies);
    }
    if (f.pause) {
      const p = prefsOf(me);
      const until = f.pause === "off" ? null : pauseUntil(f.pause, p.tz);
      await updateMember(me.id, { notify_prefs: { ...(me.notify_prefs || {}), pausedUntil: until } });
      if (!until) { me.notify_prefs = { ...(me.notify_prefs || {}), pausedUntil: null }; await tryPush(me).catch(() => {}); }
      return json({ ok: true, pausedUntil: until }, 200, cookies);
    }
    if (f.follow) {
      const kind = f.follow.kind;
      const id = kind === "posting" ? toUuid(f.follow.id) : f.follow.id;
      if (!["post", "posting"].includes(kind) || !isUuid(id)) return json({ error: "Bad request" }, 400, cookies);
      if (["follow", "mute"].includes(f.follow.mode)) {
        await q(`/rest/v1/community_follows?on_conflict=member_id,target_kind,target_id`, {
          method: "POST", body: { member_id: me.id, target_kind: kind, target_id: id, mode: f.follow.mode },
          headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
        });
      } else {
        await q(`/rest/v1/community_follows?member_id=eq.${me.id}&target_kind=eq.${kind}&target_id=eq.${id}`, { method: "DELETE" });
      }
      return json({ ok: true, mode: ["follow", "mute"].includes(f.follow.mode) ? f.follow.mode : "" }, 200, cookies);
    }
    const endpoint = String(f.subscribe?.endpoint || f.unsubscribe || "");
    let host = "";
    try { const x = new URL(endpoint); if (x.protocol === "https:") host = x.hostname; } catch {}
    if (!host || !PUSH_HOSTS.test(host)) return json({ error: "That browser's alerts aren't supported." }, 400, cookies);
    if (f.subscribe) {
      await q(`/rest/v1/community_push?on_conflict=endpoint`, {
        method: "POST", body: { endpoint, member_id: me.id }, headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
      });
    } else {
      await q(`/rest/v1/community_push?endpoint=eq.${encodeURIComponent(endpoint)}&member_id=eq.${me.id}`, { method: "DELETE" });
    }
    return json({ ok: true }, 200, cookies);
  } catch (err) {
    console.error(err);
    return json({ error: "Alerts aren't available right now." }, 503, cookies);
  }
};

export const config = { path: "/api/community/alerts" };
