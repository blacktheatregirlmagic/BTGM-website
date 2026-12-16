// The Midnight Static gamemaker console (BTGM team only): track, override, change and analyze the post-show games.
// GET  /api/gm?show=ID   { shows, show, waves, informant, patrons, comms, relays, copy, copyLabels, events, stats, textsOn }
// POST /api/gm { action, ... }  see ACTIONS below. Every change is logged in ms_events with who made it.
import { json, sameSite, readBody, signedIn } from "./_members.mjs";
import { textsOn, cleanPhone, maskPhone } from "./_texts.mjs";
import { WAVES, INFORMANT, CARRIER_RESULTS, COPY, COPY_LABELS, q, loadCopy, logEvent, pathsOf, finalBody,
  onPickup, onInformant, onCarrierResult, onClose, flushGame, PICTURES, pictureUrl } from "./_msgame.mjs";
import { squash, porterTurn } from "./_porter.mjs";

const uuidOk = (s) => /^[0-9a-f-]{36}$/i.test(String(s || ""));
const one = async (path) => (await q(path))[0] || null;
const showOf = (id) => (uuidOk(id) ? one(`/rest/v1/ms_shows?id=eq.${id}&select=*`) : null);
const patronOf = (showId, ticket) => one(`/rest/v1/ms_patrons?show_id=eq.${showId}&ticket=eq.${parseInt(ticket, 10) || 0}&select=*`);
const patchPatron = async (id, body) => (await q(`/rest/v1/ms_patrons?id=eq.${id}`, { method: "PATCH", body, headers: { Prefer: "return=representation" } }))[0];

function stats(patrons, comms, relays, showId) {
  const by = (f) => patrons.reduce((a, p) => { const k = f(p) || "none"; a[k] = (a[k] || 0) + 1; return a; }, {});
  const paths = patrons.map(pathsOf);
  return {
    checkedIn: patrons.length,
    pickedUp: patrons.filter((p) => p.picked_up_at).length,
    textable: patrons.filter((p) => p.phone && p.consent && !p.opted_out_at).length,
    waves: by((p) => p.wave),
    informants: by((p) => p.informant),
    cardholders: paths.filter((x) => x.cardholder).length,
    carriers: by((p) => (pathsOf(p).carrier ? pathsOf(p).carrierResult || "pending" : null)),
    relaysDownTonight: relays.filter((r) => r.downed_show === showId).length,
    relaysDownTotal: relays.filter((r) => r.status === "down").length,
    relaysUp: relays.filter((r) => r.status === "up").length,
    comms: comms.reduce((a, c) => { a[c.status] = (a[c.status] || 0) + 1; return a; }, {}),
  };
}

async function view(showId) {
  const [shows, relays, copy, dossiers] = await Promise.all([
    q(`/rest/v1/ms_shows?select=id,date,label,status&order=date.desc`),
    q(`/rest/v1/ms_relays?select=*&order=created_at.asc`),
    loadCopy(),
    q(`/rest/v1/ms_dossiers?select=*&order=created_at.asc`),
  ]);
  const pictures = Object.fromEntries(Object.keys(PICTURES).map((k) => [k, { url: pictureUrl(k, { _edited: new Set() }), used: !!pictureUrl(k, copy) }]));
  const out = { shows, relays, copy, copyDefaults: COPY, copyLabels: COPY_LABELS, waves: WAVES, informant: INFORMANT, carrierResults: CARRIER_RESULTS,
    dossiers, pictures, textsOn: textsOn(), inboundOn: !!(process.env.TWILIO_AUTH_TOKEN || "").trim() };
  const show = showId ? await showOf(showId) : null;
  if (!show) return out;
  const [patrons, comms, events, porter, texts] = await Promise.all([
    q(`/rest/v1/ms_patrons?show_id=eq.${show.id}&select=*&order=ticket.asc`),
    q(`/rest/v1/ms_comms?show_id=eq.${show.id}&select=id,patron_id,msg,body,media_url,send_at,status,error,sent_at&order=send_at.asc`),
    q(`/rest/v1/ms_events?show_id=eq.${show.id}&kind=not.in.(text_in,text_out)&select=kind,data,patron_id,at&order=at.desc&limit=60`),
    q(`/rest/v1/ms_porter?show_id=eq.${show.id}&select=*&order=updated_at.desc`),
    q(`/rest/v1/ms_events?show_id=eq.${show.id}&kind=in.(text_in,text_out)&select=kind,data,patron_id,at&order=at.asc&limit=500`),
  ]);
  const ticketOf = new Map(patrons.map((p) => [p.id, p.ticket]));
  return Object.assign(out, {
    show,
    patrons: patrons.map((p) => ({ ...p, phone: maskPhone(p.phone), paths: pathsOf(p), finalPreview: finalBody(p, copy) })),
    comms: comms.map((c) => ({ ...c, ticket: ticketOf.get(c.patron_id) })),
    events: events.map((e) => ({ ...e, ticket: ticketOf.get(e.patron_id) })),
    porter: porter.map((c) => ({ ...c, ticket: ticketOf.get(c.patron_id),
      texts: texts.filter((t) => t.patron_id === c.patron_id).map((t) => ({ dir: t.kind === "text_in" ? "in" : "out", text: t.data?.text || "", at: t.at })) })),
    stats: stats(patrons, comms, relays, show.id),
  });
}

export default async (req) => {
  if (req.method !== "GET" && !sameSite(req)) return json({ error: "Bad request" }, 400);
  let cookies = [];
  try {
    const s = await signedIn(req);
    if (!s) return json({ error: "Please sign in again." }, 401);
    cookies = s.cookies;
    const me = s.member;
    if (!me.is_team) return json({ error: "Only the BTGM team can open the gamemaker console." }, 403, cookies);
    if (req.method === "GET") return json(await view(new URL(req.url).searchParams.get("show")), 200, cookies);

    const f = await readBody(req);
    const bad = (error) => json({ error }, 400, cookies);
    const done = async (showId) => json(await view(showId), 200, cookies);
    const copy = await loadCopy();

    if (f.action === "create_show") {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(f.date || "")) return bad("Pick a date.");
      const [row] = await q(`/rest/v1/ms_shows`, { method: "POST", body: { date: f.date, label: String(f.label || "Midnight Static").slice(0, 80) }, headers: { Prefer: "return=representation" } });
      await logEvent(row.id, null, "show_created", { date: f.date }, me.id);
      return done(row.id);
    }
    if (f.action === "copy") {
      if (!(f.key in COPY)) return bad("Unknown message.");
      if (f.body == null || !String(f.body).trim()) await q(`/rest/v1/ms_copy?key=eq.${f.key}`, { method: "DELETE" });
      else await q(`/rest/v1/ms_copy?on_conflict=key`, { method: "POST", body: { key: f.key, body: String(f.body).slice(0, 1200), updated_by: me.id, updated_at: new Date().toISOString() }, headers: { Prefer: "resolution=merge-duplicates,return=minimal" } });
      await logEvent(uuidOk(f.show) ? f.show : null, null, "copy_changed", { key: f.key }, me.id);
      return done(f.show);
    }
    if (f.action === "relay") {
      const lat = Number(f.lat), lng = Number(f.lng);
      const body = { label: String(f.label || "Relay").slice(0, 80), radius_m: Math.max(5, Math.min(100, parseInt(f.radius_m, 10) || 15)), notes: String(f.notes || "").slice(0, 300) };
      if (Number.isFinite(lat) && Number.isFinite(lng)) Object.assign(body, { lat, lng });
      if (["up", "down", "retired"].includes(f.status)) Object.assign(body, { status: f.status }, f.status === "up" ? { downed_show: null, downed_patron: null, downed_at: null } : {});
      if (uuidOk(f.id)) await q(`/rest/v1/ms_relays?id=eq.${f.id}`, { method: "PATCH", body });
      else { if (body.lat == null) return bad("A new relay needs a latitude and longitude."); await q(`/rest/v1/ms_relays`, { method: "POST", body, headers: { Prefer: "return=minimal" } }); }
      await logEvent(uuidOk(f.show) ? f.show : null, null, "relay_changed", { id: f.id || "new", ...body }, me.id);
      return done(f.show);
    }
    if (f.action === "comm") {
      if (!uuidOk(f.id)) return bad("Unknown message.");
      const c = await one(`/rest/v1/ms_comms?id=eq.${f.id}&select=*`);
      if (!c) return bad("Unknown message.");
      const patch = { hold: { status: "held" }, release: { status: "waiting" }, skip: { status: "skipped", error: "skipped by gamemaker" },
        send_now: { status: "waiting", send_at: new Date().toISOString() }, edit: { body: String(f.body || c.body).slice(0, 1200), media_url: null } }[f.do];
      if (!patch) return bad("Unknown action.");
      if (c.status === "sent" && f.do !== "edit") return bad("That message already went out.");
      await q(`/rest/v1/ms_comms?id=eq.${c.id}`, { method: "PATCH", body: patch });
      await logEvent(c.show_id, c.patron_id, `comm_${f.do}`, { msg: c.msg }, me.id);
      if (f.do === "send_now") await flushGame({ showId: c.show_id, budgetMs: 6000 }).catch((e) => console.error(e));
      return done(c.show_id);
    }

    if (f.action === "dossier") {
      const list = (v) => (Array.isArray(v) ? v : String(v || "").split(/[\n,]/)).map((x) => String(x).trim()).filter(Boolean).slice(0, 12);
      const body = {};
      if ("entity" in f) body.entity = String(f.entity || "").slice(0, 120);
      if ("codename" in f) body.codename = String(f.codename || "").trim().slice(0, 60) || null;
      if ("detail_q" in f) body.detail_q = String(f.detail_q || "").slice(0, 300);
      if ("detail_answers" in f) body.detail_answers = list(f.detail_answers).map((x) => x.slice(0, 80));
      if ("memory_q" in f) body.memory_q = String(f.memory_q || "").slice(0, 300) || "What does memory mean to you?";
      if ("active" in f) body.active = f.active === true;
      const cur = uuidOk(f.id) ? await one(`/rest/v1/ms_dossiers?id=eq.${f.id}&select=*`) : null;
      const next = { ...(cur || {}), ...body };
      if (!next.entity) return bad("Name the Greenwood entity the dossier is about.");
      if (next.active && !(next.codename && next.detail_q && next.detail_answers?.length)) return bad("A dossier needs a codename, a document question and at least one answer before it goes live.");
      if (next.codename) {
        const others = await q(`/rest/v1/ms_dossiers?select=id,codename`);
        if (others.some((d) => d.id !== cur?.id && d.codename && squash(d.codename) === squash(next.codename))) return bad("Another dossier already uses that codename.");
      }
      if (cur) await q(`/rest/v1/ms_dossiers?id=eq.${cur.id}`, { method: "PATCH", body });
      else await q(`/rest/v1/ms_dossiers`, { method: "POST", body: next, headers: { Prefer: "return=minimal" } });
      await logEvent(uuidOk(f.show) ? f.show : null, null, "dossier_changed", { id: cur?.id || "new", entity: next.entity }, me.id);
      return done(f.show);
    }

    // Everything below works on one show
    const show = await showOf(f.show);
    if (!show) return bad("Pick a show first.");

    if (f.action === "status") {
      if (!["setup", "live"].includes(f.status)) return bad("Use Close the show to close it.");
      await q(`/rest/v1/ms_shows?id=eq.${show.id}`, { method: "PATCH", body: { status: f.status } });
      await logEvent(show.id, null, "status", { status: f.status }, me.id);
      return done(show.id);
    }
    if (f.action === "settings") {
      const settings = { ...(show.settings || {}) };
      if (f.pocket && typeof f.pocket === "object") settings.pocket = Object.fromEntries(Object.keys(WAVES).map((w) => [w, f.pocket[w] in COPY && !/^(final|porter)_/.test(String(f.pocket[w])) ? f.pocket[w] : null]));
      if (f.santosDelayMin != null) settings.santosDelayMin = Math.max(0, Math.min(240, parseInt(f.santosDelayMin, 10) || 0));
      if (f.memoryMinWords != null) settings.memoryMinWords = Math.max(1, Math.min(60, parseInt(f.memoryMinWords, 10) || 8));
      if (f.porterHours != null) settings.porterHours = Math.max(1, Math.min(168, parseInt(f.porterHours, 10) || 48));
      await q(`/rest/v1/ms_shows?id=eq.${show.id}`, { method: "PATCH", body: { settings } });
      await logEvent(show.id, null, "settings", settings, me.id);
      return done(show.id);
    }
    if (f.action === "station") {
      if (!["main", "storefront"].includes(f.station) || !(f.wave in WAVES || f.wave === null)) return bad("Pick a station and a wave.");
      const stations = { ...(show.stations || {}), [f.station]: f.wave };
      await q(`/rest/v1/ms_shows?id=eq.${show.id}`, { method: "PATCH", body: { stations } });
      await logEvent(show.id, null, "station", { station: f.station, wave: f.wave }, me.id);
      return done(show.id);
    }
    if (f.action === "checkin") {
      const ticket = parseInt(f.ticket, 10);
      if (!(ticket > 0)) return bad("Enter the claim ticket number.");
      const phone = f.phone ? cleanPhone(f.phone) : "";
      if (f.phone && !phone) return bad("That doesn't look like a US mobile number.");
      if (await patronOf(show.id, ticket)) return bad(`Ticket ${ticket} is already checked in.`);
      const consent = f.consent === true && !!phone;
      const [p] = await q(`/rest/v1/ms_patrons`, { method: "POST", body: { show_id: show.id, ticket, name: String(f.name || "").slice(0, 120), phone: phone || null, consent, consent_at: consent ? new Date().toISOString() : null }, headers: { Prefer: "return=representation" } });
      await logEvent(show.id, p.id, "checkin", { ticket, consent }, me.id);
      return done(show.id);
    }

    if (f.action === "close") {
      const patrons = await q(`/rest/v1/ms_patrons?show_id=eq.${show.id}&select=*`);
      const n = await onClose(show, patrons, copy);
      await q(`/rest/v1/ms_shows?id=eq.${show.id}`, { method: "PATCH", body: { status: "closed", closed_at: new Date().toISOString() } });
      await logEvent(show.id, null, "close", { queued: n }, me.id);
      return done(show.id);
    }
    const p = await patronOf(show.id, f.ticket);
    if (!p) return bad(`No guest with ticket ${f.ticket || "?"} at this show.`);

    if (f.action === "pickup") {
      const wave = f.wave in WAVES ? f.wave : show.stations?.[f.station];
      if (!(wave in WAVES)) return bad("Set the wave this station is releasing first.");
      if (p.picked_up_at) return bad(`Ticket ${p.ticket} already collected (${WAVES[p.wave] || p.wave}). Use an override to change it.`);
      const row = await patchPatron(p.id, { wave, picked_up_at: new Date().toISOString() });
      await logEvent(show.id, p.id, "pickup", { wave, station: f.station || null }, me.id);
      await onPickup(show, row, copy);
      await flushGame({ showId: show.id, budgetMs: 6000 }).catch((e) => console.error(e));
      return done(show.id);
    }
    if (f.action === "informant") {
      if (!(f.kind in INFORMANT || f.kind === null)) return bad("Pick Real, Lee or False.");
      const row = await patchPatron(p.id, { informant: f.kind });
      await logEvent(show.id, p.id, "informant", { kind: f.kind }, me.id);
      await onInformant(show, row, copy);
      return done(show.id);
    }
    if (f.action === "carrier") {
      if (!CARRIER_RESULTS.includes(f.result)) return bad("Pick success, partial or failure.");
      const row = await patchPatron(p.id, { paths: { ...(p.paths || {}), carrier: true, carrierResult: f.result } });
      await logEvent(show.id, p.id, "carrier_result", { result: f.result, by: "console" }, me.id);
      await onCarrierResult(show, row, copy, f.result);
      return done(show.id);
    }
    // Try the porter from the console, as if the guest had texted. Nothing is sent, and any message it queues
    // (Santos's telegram) is held so a test never reaches a phone.
    if (f.action === "porter_try") {
      const text = String(f.text || "").slice(0, 500);
      if (!text.trim()) return bad("Type what the guest would text.");
      await logEvent(show.id, p.id, "text_in", { text, test: true }, me.id);
      const reply = await porterTurn(show, p, copy, text);
      await logEvent(show.id, p.id, "text_out", { text: reply || "(no reply)", test: true }, me.id);
      await q(`/rest/v1/ms_comms?patron_id=eq.${p.id}&status=eq.waiting`, { method: "PATCH", body: { status: "held", error: "from a porter test: release only if you mean it" } });
      return done(show.id);
    }
    if (f.action === "porter_reset") {
      await q(`/rest/v1/ms_porter?patron_id=eq.${p.id}`, { method: "DELETE" });
      await logEvent(show.id, p.id, "porter_reset", {}, me.id);
      return done(show.id);
    }
    if (f.action === "override") {
      const patch = {};
      if ("wave" in f) { if (!(f.wave in WAVES || f.wave === null)) return bad("Unknown wave."); patch.wave = f.wave; }
      if ("informant" in f) { if (!(f.informant in INFORMANT || f.informant === null)) return bad("Unknown informant tap."); patch.informant = f.informant; }
      if (f.paths && typeof f.paths === "object") {
        const allowed = ["cardholder", "carrier", "crew", "relayDown"];
        const next = { ...(p.paths || {}) };
        for (const k of allowed) if (k in f.paths) next[k] = f.paths[k] === null ? undefined : !!f.paths[k];
        patch.paths = JSON.parse(JSON.stringify(next));
      }
      if ("consent" in f) { patch.consent = f.consent === true && !!p.phone; patch.consent_at = patch.consent ? new Date().toISOString() : null; }
      if (!Object.keys(patch).length) return bad("Nothing to change.");
      await patchPatron(p.id, patch);
      await logEvent(show.id, p.id, "override", patch, me.id);
      return done(show.id);
    }
    return bad("Unknown action.");
  } catch (err) {
    console.error(err);
    return json({ error: "That didn't go through just now. Please try again." }, 503, cookies);
  }
};

export const config = { path: "/api/gm" };
