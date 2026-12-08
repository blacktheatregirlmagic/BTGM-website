// Comment threads, on Feed posts and on Opportunity Board postings. Members ask, members answer;
// the BTGM team can pin an answer or mark it "Confirmed by BTGM" (see community-mod).
// GET  /api/community/comments?kind=post|posting&id=<id>
// POST /api/community/comments { kind, id, body, media, reply_to }
// POST /api/community/comments { delete: id }     remove her own comment (the team can remove any)
import { json, sameSite, readBody } from "./_members.mjs";
import { notion, text, select } from "./_notion.mjs";
import {
  q, insert, who, canPost, clean, isUuid, toUuid, authors, authorCard, signedUrls, cleanMedia, mediaPaths,
  removeFiles, deliver, followersOf, resolveMentions, plainMentions, THREAD_FILE_DAYS, NO_DATE_FILE_DAYS,
} from "./_community.mjs";
import { blocksFor, notIn } from "./_extras.mjs";

const KINDS = ["post", "posting"];
const first = (name) => (String(name || "").trim().split(/\s+/)[0] || "A member");
const snippet = (s) => (s.length > 70 ? `${s.slice(0, 67)}...` : s);

export async function enrichComments(rows, me) {
  const people = await authors(rows.map((r) => r.member_id));
  const urls = await signedUrls([
    ...mediaPaths(rows.filter((r) => !r.media_cleared)),
    ...[...people.values()].map((m) => m.profile?.photo?.v),
  ]);
  const byId = new Map(rows.map((r) => [r.id, r]));
  return rows.map((r) => ({
    id: r.id,
    at: r.created_at,
    author: authorCard(people.get(r.member_id), urls),
    mine: r.member_id === me.id,
    body: r.body,
    media: r.media_cleared ? [] : (r.media || []).map((m) => ({ ...m, url: urls[m.path] || null })),
    cleared: r.media_cleared,
    replyTo: r.reply_to && byId.get(r.reply_to) ? first(people.get(byId.get(r.reply_to).member_id)?.name) : "",
    confirmed: r.confirmed,
    pinned: r.pinned,
    hidden: r.hidden,
  }));
}

async function postingInfo(id) {
  const page = await notion(`pages/${id}`);
  const p = page.properties || {};
  if (select(p["Status"]) !== "Approved") return null;
  return { title: text(p["Title"]), deadline: p["Deadline"]?.date?.end || p["Deadline"]?.date?.start || "" };
}

export default async (req) => {
  if (req.method !== "GET" && !sameSite(req)) return json({ error: "Bad request" }, 400);
  let cookies = [];
  try {
    const s = await who(req);
    if (!s) return json({ error: "Please sign in again." }, 401);
    const { me } = s;
    cookies = s.cookies;

    if (req.method === "GET") {
      const u = new URL(req.url);
      const kind = u.searchParams.get("kind");
      const id = kind === "posting" ? toUuid(u.searchParams.get("id")) : u.searchParams.get("id");
      if (!KINDS.includes(kind) || !isUuid(id)) return json({ error: "Bad request" }, 400, cookies);
      // Comments from members she muted or blocked (or who blocked her) don't show
      const { hide } = await blocksFor(me);
      const rows = await q(`/rest/v1/community_comments?target_kind=eq.${kind}&target_id=eq.${id}${me.is_team ? "" : "&hidden=eq.false"}${notIn("member_id", hide)}&select=*&order=created_at.asc&limit=500`);
      const items = await enrichComments(rows, me);
      items.sort((a, b) => (b.pinned - a.pinned) || (b.confirmed - a.confirmed) || (Date.parse(a.at) - Date.parse(b.at)));
      return json({ items }, 200, cookies);
    }

    if (req.method !== "POST") return json({ error: "Use GET or POST" }, 405, cookies);
    const f = await readBody(req);

    if (f.delete) {
      if (!isUuid(f.delete)) return json({ error: "Bad request" }, 400, cookies);
      const [row] = await q(`/rest/v1/community_comments?id=eq.${f.delete}&select=id,member_id,media,media_cleared`);
      if (!row) return json({ ok: true }, 200, cookies);
      if (row.member_id !== me.id && !me.is_team) return json({ error: "You can only remove your own comments." }, 403, cookies);
      if (!row.media_cleared) await removeFiles(mediaPaths([row])).catch((err) => console.error(err));
      await q(`/rest/v1/community_comments?id=eq.${row.id}`, { method: "DELETE" });
      return json({ ok: true }, 200, cookies);
    }

    const blocked = canPost(me);
    if (blocked) return json({ error: blocked }, 403, cookies);
    const kind = f.kind;
    const id = kind === "posting" ? toUuid(f.id) : f.id;
    if (!KINDS.includes(kind) || !isUuid(id)) return json({ error: "Bad request" }, 400, cookies);
    const tagged = await resolveMentions(clean(f.body, 2000), me);
    const body = tagged.body;
    const media = cleanMedia(f.media, me.id);
    if (!body && !media.length) return json({ error: "Write your comment first." }, 400, cookies);
    const replyTo = isUuid(f.reply_to) ? f.reply_to : null;

    let alerts = [];
    let expires = null;
    const priors = await q(`/rest/v1/community_comments?target_kind=eq.${kind}&target_id=eq.${id}&select=id,member_id`);
    if (replyTo && !priors.some((p) => p.id === replyTo)) return json({ error: "That comment is gone." }, 404, cookies);
    // Across a block, neither can comment on the other's post or reply to the other
    const { blocked: blockedSet } = await blocksFor(me);
    if (blockedSet.size && replyTo && blockedSet.has(priors.find((p) => p.id === replyTo).member_id)) return json({ error: "You can't reply to this comment." }, 403, cookies);
    const said = snippet(plainMentions(body) || "a file");
    const key = `thread:${kind}:${id}`;
    if (kind === "post") {
      const [post] = await q(`/rest/v1/community_posts?id=eq.${id}&hidden=eq.false&select=id,member_id,body`);
      if (!post) return json({ error: "That post isn't available." }, 404, cookies);
      if (blockedSet.has(post.member_id)) return json({ error: "You can't comment on this post." }, 403, cookies);
      const url = `/members/home#post-${id}`;
      const what = post.body ? `"${snippet(plainMentions(post.body))}"` : "a post";
      // Tagged members hear first, even if they muted the thread
      for (const t of tagged.ids) alerts.push({ memberId: t, category: "mention", text: `${first(me.name)} mentioned you in a comment: "${said}"`, url, key: `mention:${kind}:${id}`, rollup: (n) => `${n} mentions on ${what}` });
      const rollup = (n) => `${n} new replies on ${what}`;
      alerts.push({ memberId: post.member_id, category: "reply", text: `${first(me.name)} commented on your post: "${said}"`, url, key, rollup });
      if (replyTo) alerts.push({ memberId: priors.find((p) => p.id === replyTo).member_id, category: "reply", text: `${first(me.name)} replied to you: "${said}"`, url, key, rollup });
      const { followers, muted } = await followersOf("post", id);
      alerts = alerts.filter((a) => a.category === "mention" || !muted.has(a.memberId));
      for (const f of followers) alerts.push({ memberId: f, category: "thread", text: `${first(me.name)} commented on ${what}: "${said}"`, url, key, rollup });
    } else {
      const info = await postingInfo(id);
      if (!info) return json({ error: "That posting is no longer on the board." }, 404, cookies);
      if (media.length) {
        const base = info.deadline ? Date.parse(`${info.deadline}T23:59:00-05:00`) : Date.now();
        expires = new Date(base + (info.deadline ? THREAD_FILE_DAYS : NO_DATE_FILE_DAYS) * 86400000).toISOString();
      }
      const url = `/members/home#posting-${id.replace(/-/g, "")}`;
      const rollup = (n) => `${n} new replies on "${snippet(info.title)}"`;
      for (const t of tagged.ids) alerts.push({ memberId: t, category: "mention", text: `${first(me.name)} mentioned you on "${snippet(info.title)}": "${said}"`, url, key: `mention:${kind}:${id}`, rollup: (n) => `${n} mentions on "${snippet(info.title)}"` });
      if (replyTo) alerts.push({ memberId: priors.find((p) => p.id === replyTo).member_id, category: "reply", text: `${first(me.name)} replied to you on "${snippet(info.title)}": "${said}"`, url, key, rollup });
      // Postings stop alerting once their date has passed
      const expired = info.deadline && Date.parse(`${info.deadline}T23:59:00-05:00`) < Date.now();
      const { followers, muted } = await followersOf("posting", id);
      alerts = alerts.filter((a) => a.category === "mention" || !muted.has(a.memberId));
      if (!expired) for (const f of followers) alerts.push({ memberId: f, category: "thread", text: `${first(me.name)} in the thread for "${snippet(info.title)}": "${said}"`, url, key, rollup });
    }
    const row = await insert("community_comments", { target_kind: kind, target_id: id, member_id: me.id, reply_to: replyTo, body, media, expires_at: expires });
    await deliver(alerts, me.id);
    const [item] = await enrichComments([row], me);
    return json({ ok: true, item }, 200, cookies);
  } catch (err) {
    console.error(err);
    return json({ error: "Comments aren't available right now. Please try again in a minute." }, 503, cookies);
  }
};

export const config = { path: "/api/community/comments" };
