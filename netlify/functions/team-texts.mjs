// Event texts from the BTGM team. Superadmins only (Mandi Jo and anyone she names), because a text
// reaches members' phones and costs money.
// GET  /api/team/texts                        { textsOn, canSend, reach, recent: [{ body, recipients, sent, failed, waiting, at, by }] }
// POST /api/team/texts { body, reach }        queues the text for every member who turned event texts on,
//                                             then starts sending. `reach` must match the count the screen showed,
//                                             so nothing goes out to a number of people she didn't see.
// Members in quiet hours or on pause get it when that ends. Nobody gets more than 3 texts a day.
// At most 2 event texts a day from the team, so members never feel spammed.
import { json, sameSite, readBody, signedIn, listMembers, listAllMembers } from "./_members.mjs";
import { canRemove } from "./_team.mjs";
import { textsOn, wantsText, queueTexts, flushTexts, MAX_EVENT_TEXT } from "./_texts.mjs";
import { sb } from "./_members.mjs";

const BLASTS_PER_DAY = 2;

async function q(path, opts = {}) {
  const r = await sb(path, opts);
  if (!r.ok) throw new Error(`${opts.method || "GET"} ${path.split("?")[0]} ${r.status}: ${r.data?.message || ""}`);
  return r.data;
}
async function audience() {
  const all = await listAllMembers(`status=eq.approved&phone=not.is.null&phone_verified_at=not.is.null&select=id,name,status,phone,phone_verified_at,sms,notify_prefs`);
  return all.filter((m) => wantsText(m, "event"));
}

export default async (req) => {
  if (req.method !== "GET" && !sameSite(req)) return json({ error: "Bad request" }, 400);
  let cookies = [];
  try {
    const s = await signedIn(req);
    if (!s) return json({ error: "Please sign in again." }, 401);
    const me = s.member;
    cookies = s.cookies;
    if (!me.is_team) return json({ error: "Only the BTGM team can do this." }, 403, cookies);
    const canSend = canRemove(me);

    if (req.method === "GET") {
      if (!textsOn()) return json({ textsOn: false, canSend }, 200, cookies);
      const [people, blasts] = await Promise.all([audience(), q(`/rest/v1/text_blasts?select=id,body,recipients,created_at,sent_by&order=created_at.desc&limit=10`)]);
      const ids = blasts.map((b) => b.id);
      const rows = ids.length ? await q(`/rest/v1/member_texts?blast_id=in.(${ids.join(",")})&select=blast_id,status`) : [];
      const by = [...new Set(blasts.map((b) => b.sent_by).filter(Boolean))];
      const names = by.length ? new Map((await listMembers(`id=in.(${by.join(",")})&select=id,name`)).map((m) => [m.id, m.name])) : new Map();
      const recent = blasts.map((b) => {
        const mine = rows.filter((r) => r.blast_id === b.id);
        const n = (st) => mine.filter((r) => r.status === st).length;
        return { body: b.body, recipients: b.recipients, sent: n("sent"), failed: n("failed") + n("skipped"), waiting: n("waiting"), at: b.created_at, by: names.get(b.sent_by) || "" };
      });
      return json({ textsOn: true, canSend, reach: people.length, maxLength: MAX_EVENT_TEXT, recent }, 200, cookies);
    }

    if (!canSend) return json({ error: "Only superadmins can text members." }, 403, cookies);
    if (!textsOn()) return json({ error: "Texts aren't switched on yet." }, 503, cookies);
    const f = await readBody(req);
    const body = String(f.body || "").replace(/\s+/g, " ").trim();
    if (body.length < 10) return json({ error: "Write a little more first." }, 400, cookies);
    if (body.length > MAX_EVENT_TEXT) return json({ error: `Keep it to ${MAX_EVENT_TEXT} characters.` }, 400, cookies);
    const today = await q(`/rest/v1/text_blasts?created_at=gte.${new Date(Date.now() - 86400000).toISOString()}&select=id`);
    if (today.length >= BLASTS_PER_DAY) return json({ error: `The team can send ${BLASTS_PER_DAY} event texts a day. Try again tomorrow.` }, 429, cookies);
    const people = await audience();
    if (!people.length) return json({ error: "No members have event texts turned on yet." }, 400, cookies);
    if (Number(f.reach) !== people.length) return json({ error: "The number of members changed. Check the new count and send again.", reach: people.length }, 409, cookies);
    const [blast] = await q(`/rest/v1/text_blasts`, { method: "POST", body: { sent_by: me.id, body, recipients: people.length }, headers: { Prefer: "return=representation" } });
    await queueTexts(people.map((m) => ({ member: m, kind: "event", body, blastId: blast.id })));
    const { sent, left } = await flushTexts({ budgetMs: 6000, blastId: blast.id });
    return json({ ok: true, recipients: people.length, sent, waiting: left }, 200, cookies);
  } catch (err) {
    console.error(err);
    return json({ error: "That didn't go through just now. Please try again in a minute." }, 503, cookies);
  }
};

export const config = { path: "/api/team/texts" };
