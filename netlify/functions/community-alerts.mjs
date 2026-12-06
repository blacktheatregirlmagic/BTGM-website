// Alerts (the bell) and push subscriptions.
// GET  /api/community/alerts              her latest alerts and the unread count
// GET  /api/community/alerts?latest=1     newest unread alert, for the phone's notification
// POST /api/community/alerts { subscribe: PushSubscription }   turn on push for this phone or browser
// POST /api/community/alerts { unsubscribe: endpoint }
// POST /api/community/alerts { read: true }                     mark all read
import { json, sameSite, readBody } from "./_members.mjs";
import { q, who, pushOn } from "./_community.mjs";

const PUSH_HOSTS = /(^|\.)(googleapis\.com|mozilla\.com|mozaws\.net|push\.apple\.com|notify\.windows\.com|push\.services\.mozilla\.com)$/i;

export default async (req) => {
  if (req.method !== "GET" && !sameSite(req)) return json({ error: "Bad request" }, 400);
  let cookies = [];
  try {
    const s = await who(req);
    if (!s) return json({ error: "Please sign in again." }, 401);
    const { me } = s;
    cookies = s.cookies;
    if (req.method === "GET") {
      if (new URL(req.url).searchParams.get("latest")) {
        const [n] = await q(`/rest/v1/community_notifications?member_id=eq.${me.id}&read_at=is.null&select=text,url,created_at&order=created_at.desc&limit=1`);
        return json({ alert: n || null }, 200, cookies);
      }
      const items = await q(`/rest/v1/community_notifications?member_id=eq.${me.id}&select=id,text,url,read_at,created_at&order=created_at.desc&limit=40`);
      return json({ items, unread: items.filter((i) => !i.read_at).length, pushKey: pushOn() ? process.env.VAPID_PUBLIC_KEY : "" }, 200, cookies);
    }
    if (req.method !== "POST") return json({ error: "Use GET or POST" }, 405, cookies);
    const f = await readBody(req);
    if (f.read) {
      await q(`/rest/v1/community_notifications?member_id=eq.${me.id}&read_at=is.null`, { method: "PATCH", body: { read_at: new Date().toISOString() } });
      return json({ ok: true }, 200, cookies);
    }
    const endpoint = String(f.subscribe?.endpoint || f.unsubscribe || "");
    let host = "";
    try { const u = new URL(endpoint); if (u.protocol === "https:") host = u.hostname; } catch {}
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
