// POST /api/community/upload { type, size }
// Hands back a one-time address the member's phone sends one file to, straight into private storage.
// Photos and PDFs only, 10 MB each. Files are only shown to signed-in members, through short-lived links.
import { json, sameSite, readBody } from "./_members.mjs";
import { who, canPost, signedUpload, newPath, FILE_TYPES, MAX_FILE } from "./_community.mjs";

export default async (req) => {
  if (req.method !== "POST" || !sameSite(req)) return json({ error: "Bad request" }, 400);
  let cookies = [];
  try {
    const s = await who(req);
    if (!s) return json({ error: "Please sign in again." }, 401);
    const { me } = s;
    cookies = s.cookies;
    const f = await readBody(req);
    if (!f.profilePhoto) {
      const blocked = canPost(me);
      if (blocked) return json({ error: blocked }, 403, cookies);
    }
    if (!FILE_TYPES[f.type]) return json({ error: "Photos (JPG, PNG, WebP, GIF) and PDFs only." }, 400, cookies);
    if (!(+f.size > 0) || +f.size > MAX_FILE) return json({ error: "Each file can be up to 10 MB." }, 400, cookies);
    const path = newPath(me.id, f.type);
    const url = await signedUpload(path);
    return json({ path, url, apikey: process.env.SUPABASE_PUBLISHABLE_KEY }, 200, cookies);
  } catch (err) {
    console.error(err);
    return json({ error: "Uploads aren't available right now. Please try again in a minute." }, 503, cookies);
  }
};

export const config = { path: "/api/community/upload" };
