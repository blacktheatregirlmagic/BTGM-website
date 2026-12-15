// Conrad's receiver (the punch card's QR opens /midnight-static/receiver?s=SHOW).
// POST /api/midnight-static/receiver
//   { action: "tune", show, ticket }                 -> { token } one guest, one relay (nearest that is still up)
//   { action: "ping", token, lat, lng }              -> { bearing, strength, inRange, locked }
//   { action: "hold", token, lat, lng }              -> { holding, seconds, locked, count } (hold for HOLD_SECONDS in range)
//   { action: "release", token, lat, lng }           -> lets go; the next hold starts over
// The relay's position never leaves the server: the phone only ever learns a bearing and a strength.
import { json, sameSite, readBody } from "./_members.mjs";
import { q, newToken, logEvent, loadCopy, onRelayDown, flushGame, distanceM, bearingDeg, strengthOf, HOLD_SECONDS } from "./_msgame.mjs";

const one = async (path) => (await q(path))[0] || null;
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : null);

export default async (req) => {
  if (req.method !== "POST" || !sameSite(req)) return json({ error: "Bad request" }, 400);
  try {
    const f = await readBody(req);
    if (f.action === "tune") {
      if (!/^[0-9a-f-]{36}$/i.test(String(f.show || ""))) return json({ error: "This receiver isn't set for tonight." }, 400);
      const show = await one(`/rest/v1/ms_shows?id=eq.${f.show}&select=id,status,closed_at`);
      if (!show || show.status === "setup") return json({ error: "No signal yet. Try again after the show." }, 400);
      if (show.closed_at && Date.now() - Date.parse(show.closed_at) > 6 * 3600000) return json({ error: "The signal has gone quiet." }, 400);
      const p = await one(`/rest/v1/ms_patrons?show_id=eq.${show.id}&ticket=eq.${parseInt(f.ticket, 10) || 0}&select=id,ticket,paths`);
      if (!p) return json({ error: "That claim ticket isn't on tonight's list." }, 404);
      const had = await one(`/rest/v1/ms_tunes?patron_id=eq.${p.id}&select=token`);
      if (had) return json({ token: had.token });
      // Relays nobody else is hunting right now
      const [relays, taken] = await Promise.all([
        q(`/rest/v1/ms_relays?status=eq.up&select=id,lat,lng`),
        q(`/rest/v1/ms_tunes?show_id=eq.${show.id}&locked_at=is.null&select=relay_id`),
      ]);
      const busy = new Set(taken.map((t) => t.relay_id));
      const free = relays.filter((r) => !busy.has(r.id));
      const pick = (free.length ? free : relays)[Math.floor(Math.random() * Math.max(1, (free.length ? free : relays).length))];
      if (!pick) return json({ error: "No signal tonight. Every relay is already down." }, 409);
      const token = newToken();
      await q(`/rest/v1/ms_tunes`, { method: "POST", body: { token, show_id: show.id, patron_id: p.id, relay_id: pick.id }, headers: { Prefer: "return=minimal" } });
      await q(`/rest/v1/ms_patrons?id=eq.${p.id}`, { method: "PATCH", body: { paths: { ...(p.paths || {}), crew: true } } });
      await logEvent(show.id, p.id, "receiver_tuned", { relay: pick.id });
      return json({ token });
    }

    const tok = String(f.token || "").replace(/[^A-Za-z0-9_-]/g, "");
    const t = tok.length >= 20 ? await one(`/rest/v1/ms_tunes?token=eq.${tok}&select=*`) : null;
    if (!t) return json({ error: "The receiver lost its tuning. Scan the card again." }, 404);
    const relay = t.relay_id ? await one(`/rest/v1/ms_relays?id=eq.${t.relay_id}&select=*`) : null;
    if (t.locked_at) return json({ locked: true, bearing: 0, strength: 100 });
    if (!relay || relay.status !== "up") return json({ error: "This relay went quiet. Scan the card again to retune." }, 409);
    const at = { lat: num(f.lat), lng: num(f.lng) };
    if (at.lat == null || at.lng == null) return json({ error: "The receiver needs your location." }, 400);
    const d = distanceM(at, relay);
    const inRange = d <= relay.radius_m;
    const reading = { bearing: Math.round(bearingDeg(at, relay)), strength: strengthOf(d, relay.radius_m), inRange };

    if (f.action === "release") {
      if (t.hold_started_at) await q(`/rest/v1/ms_tunes?token=eq.${tok}`, { method: "PATCH", body: { hold_started_at: null } });
      return json({ ...reading, holding: false, locked: false });
    }
    if (f.action === "ping") {
      if (!inRange && t.hold_started_at) await q(`/rest/v1/ms_tunes?token=eq.${tok}`, { method: "PATCH", body: { hold_started_at: null } });
      return json({ ...reading, locked: false });
    }
    if (f.action === "hold") {
      if (!inRange) {
        if (t.hold_started_at) await q(`/rest/v1/ms_tunes?token=eq.${tok}`, { method: "PATCH", body: { hold_started_at: null } });
        return json({ ...reading, holding: false, seconds: 0, locked: false });
      }
      if (!t.hold_started_at) {
        await q(`/rest/v1/ms_tunes?token=eq.${tok}`, { method: "PATCH", body: { hold_started_at: new Date().toISOString() } });
        return json({ ...reading, holding: true, seconds: 0, need: HOLD_SECONDS, locked: false });
      }
      const seconds = (Date.now() - Date.parse(t.hold_started_at)) / 1000;
      if (seconds < HOLD_SECONDS) return json({ ...reading, holding: true, seconds: Math.floor(seconds), need: HOLD_SECONDS, locked: false });
      // Lock: the relay goes down and stays down
      const now = new Date().toISOString();
      const downed = await q(`/rest/v1/ms_relays?id=eq.${relay.id}&status=eq.up`, { method: "PATCH", body: { status: "down", downed_show: t.show_id, downed_patron: t.patron_id, downed_at: now }, headers: { Prefer: "return=representation" } });
      await q(`/rest/v1/ms_tunes?token=eq.${tok}`, { method: "PATCH", body: { locked_at: now } });
      const p = await one(`/rest/v1/ms_patrons?id=eq.${t.patron_id}&select=*`);
      const paths = { ...(p.paths || {}), crew: true, relayDown: true };
      await q(`/rest/v1/ms_patrons?id=eq.${p.id}`, { method: "PATCH", body: { paths } });
      const count = (await q(`/rest/v1/ms_relays?status=eq.down&select=id`)).length;
      await logEvent(t.show_id, p.id, "relay_down", { relay: relay.id, label: relay.label, count, already: !downed.length });
      const show = await one(`/rest/v1/ms_shows?id=eq.${t.show_id}&select=*`);
      await onRelayDown(show, { ...p, paths }, await loadCopy(), count);
      await flushGame({ showId: show.id, budgetMs: 5000 }).catch((e) => console.error(e));
      return json({ ...reading, holding: false, locked: true, count });
    }
    return json({ error: "Bad request" }, 400);
  } catch (err) {
    console.error(err);
    return json({ error: "Static on the line. Try again in a moment." }, 503);
  }
};

export const config = { path: "/api/midnight-static/receiver" };
