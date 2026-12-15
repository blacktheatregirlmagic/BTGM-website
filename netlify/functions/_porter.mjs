// Santos's porter: the text conversation a carrier starts after the show by texting her dossier's codename.
// Script: three checks in the porter's mouth (codename, then a document detail, then the memory question).
// Santos herself answers once, later, with the telegram (onCarrierResult), never in this conversation.
//
// Scoring: the codename is the gate. Then the document detail and the memory answer each count once:
// both = success, one = partial, none = failure. Three wrong codenames from a storefront carrier = failure.
// The memory answer counts when it says something specific (at least settings.memoryMinWords words, default 8).
// The gamemaker sees every answer in the console and can change the result before Santos's telegram goes.
import { q, logEvent, pathsOf, onCarrierResult } from "./_msgame.mjs";

export const MAX_TRIES = 3;
export const STOP_WORDS = ["STOP", "STOPALL", "UNSUBSCRIBE", "CANCEL", "END", "QUIT", "REVOKE", "OPTOUT"];
export const START_WORDS = ["START", "UNSTOP", "YES"];

export const squash = (s) => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
export const words = (s) => String(s || "").trim().split(/\s+/).filter((w) => /[A-Za-z0-9]/.test(w)).length;
export const detailMatches = (reply, answers) => {
  const r = squash(reply);
  return !!r && (answers || []).some((a) => squash(a) && r.includes(squash(a)));
};
export const scoreOf = (detailOk, memoryOk) => (detailOk && memoryOk ? "success" : detailOk || memoryOk ? "partial" : "failure");
const fill = (t, question) => String(t).replace("{question}", question || "").replace(/\s+/g, " ").trim();

const one = async (path) => (await q(path))[0] || null;
const save = (patronId, body) =>
  q(`/rest/v1/ms_porter?patron_id=eq.${patronId}`, { method: "PATCH", body: { ...body, updated_at: new Date().toISOString() } });

async function finish(show, p, copy, convo, result) {
  await save(p.id, { step: "done", result });
  const paths = { ...(p.paths || {}), carrier: true, carrierResult: result };
  await q(`/rest/v1/ms_patrons?id=eq.${p.id}`, { method: "PATCH", body: { paths } });
  await logEvent(show.id, p.id, "carrier_result", { result, by: "porter" });
  await onCarrierResult(show, { ...p, paths }, copy, result);
}

// One text in from a guest. Returns the porter's reply, or "" for no reply.
export async function porterTurn(show, p, copy, text) {
  let convo = await one(`/rest/v1/ms_porter?patron_id=eq.${p.id}&select=*`);
  if (!convo) {
    convo = (await q(`/rest/v1/ms_porter`, { method: "POST", body: { patron_id: p.id, show_id: show.id }, headers: { Prefer: "return=representation" } }))[0];
  }
  if (convo.step === "done") return "";

  if (convo.step === "codename") {
    const dossiers = await q(`/rest/v1/ms_dossiers?active=eq.true&select=id,codename,detail_q`);
    const hit = dossiers.find((d) => d.codename && squash(d.codename) === squash(text));
    if (hit) {
      await save(p.id, { dossier_id: hit.id, step: "detail" });
      await logEvent(show.id, p.id, "porter_codename", { dossier: hit.id });
      return fill(copy.porter_detail, hit.detail_q);
    }
    const tries = convo.tries + 1;
    if (tries < MAX_TRIES) { await save(p.id, { tries }); return copy.porter_wrong; }
    // The line closes. Only a storefront carrier's dossier counts as lost; anyone else just hears the line close.
    if (pathsOf(p).carrier) { await save(p.id, { tries }); await finish(show, p, copy, convo, "failure"); }
    else await save(p.id, { tries, step: "done" });
    return copy.porter_lost;
  }

  const dossier = convo.dossier_id ? await one(`/rest/v1/ms_dossiers?id=eq.${convo.dossier_id}&select=*`) : null;
  if (convo.step === "detail") {
    const ok = detailMatches(text, dossier?.detail_answers);
    await save(p.id, { detail_ok: ok, step: "memory" });
    return fill(copy.porter_memory, dossier?.memory_q || "What does memory mean to you?");
  }
  if (convo.step === "memory") {
    const min = show.settings?.memoryMinWords ?? 8;
    const ok = words(text) >= min;
    await save(p.id, { memory_answer: String(text).slice(0, 1000), memory_ok: ok });
    await finish(show, p, copy, convo, scoreOf(convo.detail_ok, ok));
    return copy.porter_received;
  }
  return "";
}
