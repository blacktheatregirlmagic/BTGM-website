// POST /api/opportunity-question  { id, question }
// A signed-in member asks BTGM a question about a posting. There are no open comments:
// the question waits privately on the posting in Notion ("Question notes"), BTGM answers it
// from the member home page, and only then do the question and answer show on the posting.
// The member's name is never shown on the board.
import { notion, text, select, richText } from "./_notion.mjs";
import { json, readBody, sameSite, oneLine, isEmail, configured, signedIn, sendEmail } from "./_members.mjs";

const MAX_OPEN = 5;
// One waiting question is one line: [when] Name <email>: question
export const questionLine = (when, m, q) => `[${when}] ${m.name || "Member"} <${m.email}>: ${q}`;
export function parseQuestions(notes) {
  return String(notes || "").split("\n").map((line) => {
    const m = line.match(/^\[(.+?)\] (.*) <([^>]+)>: (.+)$/);
    return m ? { line, when: m[1], name: m[2], email: m[3], question: m[4] } : null;
  }).filter(Boolean);
}

export default async (req) => {
  if (req.method !== "POST") return json({ error: "Use POST" }, 405);
  if (!sameSite(req)) return json({ error: "Bad request" }, 400);
  if (!configured()) return json({ error: "Questions aren't switched on yet." }, 503);
  try {
    const s = await signedIn(req);
    if (!s) return json({ error: "Please sign in to ask BTGM a question." }, 401);
    const { member, cookies } = s;
    const f = await readBody(req);
    const question = oneLine(f.question).slice(0, 300);
    if (question.length < 10) return json({ error: "Please write your question, in a sentence." }, 400, cookies);
    const id = String(f.id || "").replace(/[^a-f0-9-]/gi, "");
    if (!id) return json({ error: "Missing posting" }, 400, cookies);

    const page = await notion(`pages/${id}`);
    const p = page.properties || {};
    if (select(p["Status"]) !== "Approved") return json({ error: "Posting not found" }, 404, cookies);
    const waiting = parseQuestions(text(p["Question notes"]));
    if (waiting.some((w) => w.email === member.email && w.question.toLowerCase() === question.toLowerCase())) {
      return json({ ok: true }, 200, cookies); // she already asked exactly this
    }
    if (waiting.length >= MAX_OPEN) {
      return json({ error: "BTGM is already answering several questions on this posting. Please check back soon." }, 429, cookies);
    }
    const when = new Date().toLocaleString("en-US", { timeZone: "America/New_York", dateStyle: "medium", timeStyle: "short" });
    const lines = [...waiting.map((w) => w.line), questionLine(when, member, question)];
    await notion(`pages/${id}`, "PATCH", {
      properties: { "Open questions": { number: lines.length }, "Question notes": { rich_text: richText(lines.join("\n"), 1900) } },
    });
    const team = (process.env.BTGM_TEAM_EMAIL || "").trim();
    if (team && isEmail(team)) {
      const title = oneLine(text(p["Title"]));
      await sendEmail(team, `Member question: ${title}`.slice(0, 200), [`${member.name || member.email} asked about "${title}":`, "", question, "", "Answer it on the member home page."].join("\n")).catch((err) => console.error(err));
    }
    return json({ ok: true }, 200, cookies);
  } catch (err) {
    console.error(err);
    return json({ error: "We couldn't save your question just now. Please try again in a minute." }, 503);
  }
};

export const config = { path: "/api/opportunity-question" };
