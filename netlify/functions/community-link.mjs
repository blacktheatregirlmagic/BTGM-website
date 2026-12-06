// GET /api/community/link?url=   a title and image card for a link, before the member posts it
import { json } from "./_members.mjs";
import { who, linkPreview } from "./_community.mjs";

export default async (req) => {
  let cookies = [];
  try {
    const s = await who(req);
    if (!s) return json({ error: "Please sign in again." }, 401);
    cookies = s.cookies;
    const preview = await linkPreview(new URL(req.url).searchParams.get("url"));
    if (!preview) return json({ error: "That link can't be previewed." }, 400, cookies);
    return json({ preview }, 200, cookies);
  } catch (err) {
    console.error(err);
    return json({ error: "No preview right now." }, 503, cookies);
  }
};

export const config = { path: "/api/community/link" };
