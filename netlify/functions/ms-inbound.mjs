// Texts coming in to the BTGM number (Twilio Messaging Service "incoming message" webhook).
// POST /api/midnight-static/inbound   (form fields from Twilio; answers with TwiML)
//
// Off until TWILIO_AUTH_TOKEN is set in Netlify: every request must carry Twilio's signature, made with that token.
// If Netlify's address differs from the one set in Twilio, set TWILIO_INBOUND_URL to the exact address in Twilio.
//
// What it does:
//  - STOP and its cousins: marks the guest opted out of the show's texts (Twilio itself sends the opt-out reply).
//    START: clears it. HELP: Twilio answers.
//  - A guest from a show that is live, or closed within settings.porterHours (default 48): the porter conversation.
//  - Anyone else (members answering a BTGM text, strangers): no reply.
import { createHmac, timingSafeEqual } from "node:crypto";
import { q, loadCopy, logEvent } from "./_msgame.mjs";
import { porterTurn, STOP_WORDS, START_WORDS, squash } from "./_porter.mjs";

const env = (k) => (process.env[k] || "").trim();
const xml = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const twiml = (reply) =>
  new Response(`<?xml version="1.0" encoding="UTF-8"?><Response>${reply ? `<Message>${xml(reply)}</Message>` : ""}</Response>`,
    { status: 200, headers: { "Content-Type": "text/xml" } });

// Twilio's signature: HMAC-SHA1 of the full URL plus every POST field (sorted by name, name then value), base64.
export function signatureOk(url, params, signature, token) {
  if (!token || !signature) return false;
  const data = url + Object.keys(params).sort().map((k) => k + params[k]).join("");
  const want = createHmac("sha1", token).update(Buffer.from(data, "utf-8")).digest();
  const got = Buffer.from(String(signature), "base64");
  return got.length === want.length && timingSafeEqual(got, want);
}

export default async (req) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const token = env("TWILIO_AUTH_TOKEN");
  if (!token) return new Response("Incoming texts are off.", { status: 503 });
  const params = Object.fromEntries(new URLSearchParams(await req.text()));
  if (!signatureOk(env("TWILIO_INBOUND_URL") || req.url, params, req.headers.get("x-twilio-signature"), token))
    return new Response("Forbidden", { status: 403 });

  try {
    const from = String(params.From || "");
    const text = String(params.Body || "").slice(0, 1600);
    if (!/^\+1\d{10}$/.test(from)) return twiml("");
    const word = squash(text);

    if (STOP_WORDS.includes(word)) {
      await q(`/rest/v1/ms_patrons?phone=eq.${encodeURIComponent(from)}&opted_out_at=is.null`, { method: "PATCH", body: { opted_out_at: new Date().toISOString() } });
      return twiml("");
    }
    if (START_WORDS.includes(word)) {
      await q(`/rest/v1/ms_patrons?phone=eq.${encodeURIComponent(from)}`, { method: "PATCH", body: { opted_out_at: null } });
      return twiml("");
    }
    if (word === "HELP" || word === "INFO") return twiml("");

    // Her most recent show that is still open to the porter
    const rows = await q(`/rest/v1/ms_patrons?phone=eq.${encodeURIComponent(from)}&select=*,ms_shows(*)&order=created_at.desc&limit=5`);
    const now = Date.now();
    const hit = rows.find((r) => {
      const s = r.ms_shows;
      if (!s || r.opted_out_at) return false;
      if (s.status === "live") return true;
      const hours = s.settings?.porterHours ?? 48;
      return s.status === "closed" && s.closed_at && now - Date.parse(s.closed_at) < hours * 3600000;
    });
    if (!hit) return twiml("");
    const { ms_shows: show, ...p } = hit;
    await logEvent(show.id, p.id, "text_in", { text: text.slice(0, 500) });
    const reply = await porterTurn(show, p, await loadCopy(), text);
    if (reply) await logEvent(show.id, p.id, "text_out", { text: reply });
    return twiml(reply);
  } catch (err) {
    console.error(err);
    return twiml(""); // never let Twilio retry into a half-finished conversation
  }
};

export const config = { path: "/api/midnight-static/inbound" };
