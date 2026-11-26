// BTGM team only.
// GET  /api/member/questions                           member questions waiting for an answer
// POST /api/member/questions { id, line, answer }      publish: the question and answer go on the posting,
//                                                      and the member who asked gets an email
// POST /api/member/questions { id, line, dismiss: true }   remove the question without answering
// `line` is the waiting question exactly as GET returned it, so two team members cannot answer different things by accident.
import { notion, settings, text, richText } from "./_notion.mjs";
import { json, configured, sameSite, readBody, signedIn, sendEmail, oneLine } from "./_members.mjs";
import { parseQuestions } from "./opportunity-question.mjs";

export default async (req) => {
  if (!configured()) return json({ error: "Not switched on yet." }, 503);
  if (req.method !== "GET" && !sameSite(req)) return json({ error: "Bad request" }, 400);
  try {
    const s = await signedIn(req);
    if (!s) return json({ error: "Please sign in again." }, 401);
    const { member, cookies } = s;
    if (!member.is_team) return json({ error: "Only the BTGM team can answer questions." }, 403, cookies);

    if (req.method === "GET") {
      const { db } = settings();
      const page = await notion(`databases/${db}/query`, "POST", {
        filter: { property: "Open questions", number: { greater_than: 0 } },
        sorts: [{ timestamp: "last_edited_time", direction: "ascending" }],
        page_size: 50,
      });
      const items = [];
      for (const r of page.results) {
        for (const q of parseQuestions(text(r.properties["Question notes"]))) {
          items.push({ id: r.id, title: text(r.properties["Title"]), organization: text(r.properties["Organization"]), ...q });
        }
      }
      return json({ items }, 200, cookies);
    }

    if (req.method !== "POST") return json({ error: "Use GET or POST" }, 405, cookies);
    const f = await readBody(req);
    const id = String(f.id || "").replace(/[^a-f0-9-]/gi, "");
    const dismiss = f.dismiss === true;
    const answer = String(f.answer || "").trim().replace(/\n{2,}/g, "\n").slice(0, 600);
    if (!id || !f.line) return json({ error: "Bad request" }, 400, cookies);
    if (!dismiss && answer.length < 2) return json({ error: "Please write an answer." }, 400, cookies);

    const page = await notion(`pages/${id}`);
    const p = page.properties || {};
    const waiting = parseQuestions(text(p["Question notes"]));
    const q = waiting.find((w) => w.line === f.line);
    if (!q) return json({ error: "That question was already handled." }, 409, cookies);
    const rest = waiting.filter((w) => w !== q).map((w) => w.line);
    const props = { "Open questions": { number: rest.length }, "Question notes": { rich_text: richText(rest.join("\n"), 1900) } };
    if (!dismiss) {
      const qa = [text(p["Questions and answers"]).trim(), `Q: ${q.question}\nA: ${answer}`].filter(Boolean).join("\n\n");
      if (qa.length > 1900) {
        return json({ error: "This posting's questions and answers are full. Shorten the older ones in Notion, then publish this answer." }, 400, cookies);
      }
      props["Questions and answers"] = { rich_text: richText(qa, 1900) };
    }
    await notion(`pages/${id}`, "PATCH", { properties: props });

    let emailed = false;
    if (!dismiss) {
      try {
        const title = oneLine(text(p["Title"]));
        const hello = q.name && q.name !== "Member" ? `Hello ${q.name.split(" ")[0]},` : "Hello,";
        await sendEmail(q.email, `BTGM answered your question: ${title}`.slice(0, 200), [
          hello, "", `You asked about "${title}":`, q.question, "", "BTGM's answer:", answer, "",
          "Your question and this answer now show on the posting, without your name.",
          `${new URL(req.url).origin}/opportunities`, "", "Black Theatre Girl Magic",
        ].join("\n"));
        emailed = true;
      } catch (err) {
        console.error(err);
      }
    }
    return json({ ok: true, emailed }, 200, cookies);
  } catch (err) {
    console.error(err);
    return json({ error: "We couldn't load or save that just now. Please try again in a minute." }, 503);
  }
};

export const config = { path: "/api/member/questions" };
