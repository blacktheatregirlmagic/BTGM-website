// GET  /api/opportunities-full            for a signed-in member
// POST /api/opportunities-full { code }   for a member using the shared code, while it is still on
// The whole board as members see it: pay amounts, location, dates, description, what to send and
// answered questions, and member interest counts. The public only gets the teaser from /api/opportunities.
import { json, readBody, memberAccess, sb } from "./_members.mjs";
import { loadPostings } from "./opportunities.mjs";

export default async (req) => {
  if (req.method !== "GET" && req.method !== "POST") return json({ error: "Use GET or POST" }, 405);
  const body = req.method === "POST" ? await readBody(req) : {};
  const access = await memberAccess(req, body.code);
  if (!access.ok) return json({ error: access.error }, 401);
  try {
    const { items, taps } = await loadPostings();
    // What this member has tapped, so her buttons show as on. Code users can't tap.
    const mine = access.member
      ? taps.filter((t) => t.member_id === access.member.id).map((t) => ({ id: t.posting_id, kind: t.kind }))
      : [];
    // Member thread sizes, for the "Member thread" button on each posting
    if (access.member && items.length) {
      try {
        const r = await sb(`/rest/v1/community_comments?target_kind=eq.posting&hidden=eq.false&target_id=in.(${items.map((i) => i.id).join(",")})&select=target_id&limit=5000`);
        if (r.ok) for (const it of items) it.threadCount = r.data.filter((c) => c.target_id.replace(/-/g, "") === it.id.replace(/-/g, "")).length;
      } catch (err) { console.error(err); }
    }
    return json({ items, signedIn: !!access.member, mine }, 200, access.cookies);
  } catch (err) {
    console.error(err);
    return json({ error: "The board is not available right now." }, 503, access.cookies);
  }
};

export const config = { path: "/api/opportunities-full" };
