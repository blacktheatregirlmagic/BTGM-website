// The members-only Feed.
// GET  /api/community/feed?channel=all|<id>&scope=mine|others|all|region:<Region>&before=<iso>
//        member posts, newest first, plus (in the All view) Opportunity Board and registry cards.
// GET  /api/community/feed?post=<id>          one post, for alert links
// POST /api/community/feed { channel, body, link, media, bg, reshare_of }   new post
// POST /api/community/feed { delete: id }      remove her own post (the team can remove any)
// POST /api/community/feed { edit: id, body, link, media }   edit her own post (comments and reactions stay)
// POST /api/community/feed { suggest }         suggest a new channel (emails the team)
// GET  /api/community/feed?search=<words>      search the posts she can see, newest first
// A new post can carry a poll { options: [2 to 4 answers], days: 1 | 3 | 7 } and the draft it came from (draft: id).
// Posts from members she muted or blocked (or who blocked her) don't show, except to the BTGM team.
import { json, sameSite, readBody, sendEmail, isEmail, oneLine } from "./_members.mjs";
import {
  q, insert, who, canPost, clean, isUuid, regionsOf, quoteList, authors, authorCard, signedUrls, cleanMedia,
  mediaPaths, removeFiles, linkPreview, firstUrl, REACTIONS, BGS, NATIONAL_REGIONS, REGIONS, deliver,
  resolveMentions, plainMentions, MENTION_RE,
} from "./_community.mjs";
import { notSetUp } from "./_team.mjs";
import { blocksFor, rowsOrNone, notIn } from "./_extras.mjs";
import { alertMembers } from "./_notify.mjs";

// A new or pinned post in a channel alerts members whose setting for that channel allows it:
// "All posts", or "Pinned and BTGM only" when the post is pinned or from the BTGM team.
export async function channelAlert(post, author, pinned, skip = []) {
  try {
    const [ch] = await q(`/rest/v1/community_channels?id=eq.${encodeURIComponent(post.channel_id)}&select=*`);
    if (!ch) return;
    const members = await alertMembers();
    const name = (author.name || "A member").split(" ")[0];
    const plain = plainMentions(post.body);
    const snip = plain ? `: "${plain.length > 70 ? plain.slice(0, 67) + "..." : plain}"` : "";
    const text = pinned ? `Pinned in ${ch.name}${snip}` : `${author.is_team ? "BTGM" : name} posted in ${ch.name}${snip}`;
    await deliver(members.filter((m) => !skip.includes(m.id)).map((m) => ({ memberId: m.id, category: "channel", channel: ch, pinned: pinned || !!author.is_team, text, url: `/members/home#post-${post.id}`, key: `channel:${ch.id}`, rollup: (n) => `${n} new posts in ${ch.name}` })), author.id, { members });
  } catch (err) {
    console.error("channel alert", err);
  }
}
import { loadPostings } from "./opportunities.mjs";
import { INDEXES } from "./member-resources.mjs";

const PAGE = 20;
const CARD_DAYS = 30;
const etDay = (t) => new Date(t).toLocaleDateString("en-CA", { timeZone: "America/New_York" });
const REGIONAL_CHANNELS = ["come-see-me", "classes"];

// Which region view an item belongs in. national items show in every view.
function inScope(regions, national, scope, mine) {
  if (scope === "all") return true;
  if (scope.startsWith("region:")) return national || regions.includes(scope.slice(7));
  const hit = regions.some((r) => mine.includes(r));
  if (scope === "mine") return national || hit || !mine.length;
  if (scope === "others") return !national && !hit;
  return true;
}

// A poll as this member sees it. Votes are anonymous: only counts, and only once she has voted,
// the poll has closed, or it's her own poll.
export function pollView(r, votes, me) {
  const p = r.poll;
  if (!p || !Array.isArray(p.options) || p.options.length < 2) return null;
  const mine = votes.find((v) => v.post_id === r.id && v.member_id === me.id);
  const closed = !!p.closes_at && Date.parse(p.closes_at) <= Date.now();
  const counts = p.options.map((_, i) => votes.filter((v) => v.post_id === r.id && v.choice === i).length);
  const show = !!mine || closed || r.member_id === me.id;
  return {
    options: p.options.map((t, i) => ({ text: t, count: show ? counts[i] : null })),
    total: show ? counts.reduce((a, b) => a + b, 0) : null,
    mine: mine ? mine.choice : null,
    closed,
    closes_at: p.closes_at || null,
  };
}

export async function enrichPosts(rows, me) {
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const pollIds = rows.filter((r) => r.poll).map((r) => r.id);
  const [saves, votes, blocks] = await Promise.all([
    rowsOrNone(`/rest/v1/community_saves?member_id=eq.${me.id}&kind=eq.post&ref=in.(${ids.join(",")})&select=ref`),
    pollIds.length ? rowsOrNone(`/rest/v1/community_poll_votes?post_id=in.(${pollIds.join(",")})&select=post_id,member_id,choice`) : [],
    blocksFor(me),
  ]);
  const savedSet = new Set(saves.map((x) => x.ref));
  const reshareIds = rows.map((r) => r.reshare_of).filter(isUuid);
  const originals = reshareIds.length
    ? await q(`/rest/v1/community_posts?id=in.(${reshareIds.join(",")})&select=*`)
    : [];
  const all = [...rows, ...originals];
  const people = await authors(all.map((r) => r.member_id));
  const [reacts, comments] = await Promise.all([
    q(`/rest/v1/community_reactions?post_id=in.(${ids.join(",")})&select=post_id,member_id,kind`),
    q(`/rest/v1/community_comments?target_kind=eq.post&target_id=in.(${ids.join(",")})&hidden=eq.false&select=target_id`),
  ]);
  const photos = [...people.values()].map((m) => m.profile?.photo?.v);
  const urls = await signedUrls([...mediaPaths(all), ...photos]);
  const shape = (r) => ({
    kind: "post",
    id: r.id,
    channel: r.channel_id,
    at: r.created_at,
    author: authorCard(people.get(r.member_id), urls),
    mine: r.member_id === me.id,
    body: r.body,
    bg: r.bg,
    link: r.link_preview || (r.link_url ? { url: r.link_url, site: "", title: "", image: "" } : null),
    media: (r.media || []).map((m) => ({ ...m, url: urls[m.path] || null })),
    pinned: r.pinned,
    hidden: r.hidden,
    region: r.region,
    edited: r.edited_at || null,
    instagram: r.source_ref && r.source_ref.startsWith("ig:") ? true : undefined,
    instagramBy: (r.source_ref && r.source_ref.startsWith("ig:") && r.link_preview?.by) || undefined, // the artist, on a collab post
    poll: pollView(r, votes, me),
    saved: savedSet.has(r.id),
    authorMode: blocks.mine.get(r.member_id) || null,
  });
  const byId = new Map(originals.map((o) => [o.id, o]));
  return rows.map((r) => {
    const out = shape(r);
    const counts = Object.fromEntries(REACTIONS.map((k) => [k, 0]));
    const mineR = [];
    for (const x of reacts) if (x.post_id === r.id) { counts[x.kind]++; if (x.member_id === me.id) mineR.push(x.kind); }
    out.reactions = counts;
    out.myReactions = mineR;
    out.comments = comments.filter((c) => c.target_id === r.id).length;
    if (r.reshare_of) {
      const o = byId.get(r.reshare_of);
      out.reshare = o && (!o.hidden || me.is_team) && !blocks.hide.has(o.member_id) ? shape(o) : { removed: true };
    }
    return out;
  });
}

function postingCard(it) {
  return {
    kind: "posting", id: it.id, at: it.posted, title: it.title, organization: it.organization, type: it.type,
    pay: [it.compensation && it.compensation !== "Not stated" ? it.compensation : "", it.payDetails].filter(Boolean).join(", "),
    badges: it.badges || [], regions: it.regions || [], deadline: it.deadline || "", featured: !!it.featured,
    paid: it.compensation === "Paid",
  };
}

async function cards(scope, mine, before, after) {
  const since = Date.now() - CARD_DAYS * 86400000;
  const inWindow = (t) => {
    const ms = Date.parse(t);
    return ms >= since && (!before || ms < Date.parse(before)) && (!after || ms >= Date.parse(after));
  };
  const out = [];
  try {
    const { items } = await loadPostings();
    const list = items.filter((it) => it.posted && inWindow(it.posted)).filter((it) => {
      const regions = it.regions || [];
      const national = !regions.length || regions.some((r) => NATIONAL_REGIONS.includes(r)) || it.type === "Submission";
      return inScope(regions, national, scope, mine);
    });
    // Several landing the same day in the same region become one stacked card. Paid work leads.
    const groups = new Map();
    for (const it of list) {
      const key = `${etDay(it.posted)}|${(it.regions || [])[0] || "National"}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(postingCard(it));
    }
    for (const [key, g] of groups) {
      g.sort((a, b) => (b.paid - a.paid) || (b.featured - a.featured));
      if (g.length === 1) out.push(g[0]);
      else {
        const region = key.split("|")[1];
        out.push({ kind: "postings", id: `g-${key}`, at: g.map((x) => x.at).sort().pop(), region, items: g });
      }
    }
  } catch (err) {
    console.error("feed postings", err.message);
  }
  for (const ix of INDEXES) {
    for (const e of ix.entries || []) {
      if (!e.added || !inWindow(`${e.added}T12:00:00-05:00`)) continue;
      const regions = e.regions || [];
      if (!inScope(regions, !regions.length, scope, mine)) continue;
      out.push({ kind: "registry", id: `r-${ix.id}-${e.name}`, at: `${e.added}T12:00:00-05:00`, index: ix.title, indexId: ix.id, name: e.name, what: e.what || "", city: e.city || "", regions });
    }
  }
  return out;
}

// Search words: letters, numbers and a few marks only, so nothing in them can change the query.
export function searchWords(raw) {
  return [...new Set(String(raw || "").toLowerCase().replace(/[^\p{L}\p{N}'&-]+/gu, " ").split(" ").filter((w) => w.length >= 2))].slice(0, 5);
}

// A poll: 2 to 4 different answers, open 1, 3 or 7 days (3 if not said).
export function cleanPoll(p) {
  if (!p || typeof p !== "object") return null;
  const seen = new Set();
  const options = (Array.isArray(p.options) ? p.options : []).map((x) => clean(x, 80).replace(/\n/g, " ")).filter((x) => x && !seen.has(x.toLowerCase()) && seen.add(x.toLowerCase()));
  if (options.length < 2 || options.length > 4) return null;
  const days = [1, 3, 7].includes(+p.days) ? +p.days : 3;
  return { options, closes_at: new Date(Date.now() + days * 86400000).toISOString() };
}

// Edit her own post. Only she can: the team's moderation (hide, pin, remove) stays separate.
// Comments and reactions stay. No alert goes out for an edit, except to someone newly @mentioned.
// An open report keeps the words as they were when reported (community_reports.snapshot).
async function editPost(f, me) {
  if (!isUuid(f.edit)) return [{ error: "Bad request" }, 400];
  const [row] = await q(`/rest/v1/community_posts?id=eq.${f.edit}&select=*`);
  if (!row) return [{ error: "That post isn't here anymore." }, 404];
  if (row.member_id !== me.id) return [{ error: "You can only edit your own posts." }, 403];
  if (row.hidden && !me.is_team) return [{ error: "The BTGM team hid this post, so it can't be edited." }, 403];
  const blocked = canPost(me);
  if (blocked) return [{ error: blocked }, 403];
  const tagged = await resolveMentions(clean(f.body, 3000), me);
  const body = tagged.body;
  const before = (row.media || []).map((m) => m.path);
  // She can take photos off and add her own new ones; nothing else.
  const media = Array.isArray(f.media) ? cleanMedia(f.media, me.id) : row.media || [];
  // A post from Instagram keeps its link to the original.
  const link = row.reshare_of ? "" : firstUrl(f.link) || firstUrl(body) || (row.source_ref ? row.link_url || "" : "");
  if (!body && !media.length && !link && !row.reshare_of) return [{ error: "Write something, or add a photo or link." }, 400];
  const preview = !link ? null : link === row.link_url && row.link_preview ? row.link_preview : await linkPreview(link);
  const bg = row.bg && plainMentions(body).length <= 130 && !media.length && !link ? row.bg : null;

  const open = await q(`/rest/v1/community_reports?target_kind=eq.post&target_id=eq.${row.id}&resolved_at=is.null&select=id`);
  if (open.length) {
    const was = [plainMentions(row.body), row.link_url].filter(Boolean).join("\n");
    await q(`/rest/v1/community_reports?target_kind=eq.post&target_id=eq.${row.id}&resolved_at=is.null&snapshot=is.null`, { method: "PATCH", body: { snapshot: was } })
      .catch((err) => { if (!notSetUp(err)) throw err; });
  }

  const change = { body, media, bg, link_url: preview ? preview.url : null, link_preview: preview, edited_at: new Date().toISOString() };
  let saved;
  try {
    [saved] = await q(`/rest/v1/community_posts?id=eq.${row.id}`, { method: "PATCH", body: change, headers: { Prefer: "return=representation" } });
  } catch (err) {
    if (!notSetUp(err)) throw err;
    delete change.edited_at; // the "Edited" label waits for supabase/team-tools.sql
    [saved] = await q(`/rest/v1/community_posts?id=eq.${row.id}`, { method: "PATCH", body: change, headers: { Prefer: "return=representation" } });
  }
  // Photos she took off are deleted, unless a report is open on the post: the team still needs to see them.
  const keep = new Set(media.map((m) => m.path));
  const gone = before.filter((pth) => !keep.has(pth));
  if (gone.length && !open.length) await removeFiles(gone).catch((err) => console.error(err));

  const had = new Set([...String(row.body || "").matchAll(MENTION_RE)].map((m) => m[2].toLowerCase()));
  const fresh = tagged.ids.filter((id) => !had.has(id));
  if (fresh.length && !saved.hidden) {
    const plain = plainMentions(body);
    const said = plain.length > 70 ? `${plain.slice(0, 67)}...` : plain;
    const who1 = (me.name || "A member").split(" ")[0];
    await deliver(fresh.map((t) => ({ memberId: t, category: "mention", text: `${who1} mentioned you in a post: "${said}"`, url: `/members/home#post-${row.id}`, key: `mention:post:${row.id}` })), me.id);
  }
  const [item] = await enrichPosts([saved], me);
  return [{ ok: true, item }, 200];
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
      const channels = await q(`/rest/v1/community_channels?select=id,name,blurb,kind,region,team_only&order=sort.asc`);
      const blocks = await blocksFor(me);
      const hiddenF = (me.is_team ? "" : "&hidden=eq.false") + notIn("member_id", blocks.hide);
      const single = u.searchParams.get("post");
      if (single) {
        if (!isUuid(single)) return json({ error: "Not found" }, 404, cookies);
        const rows = await q(`/rest/v1/community_posts?id=eq.${single}${hiddenF}&select=*`);
        return json({ channels, items: await enrichPosts(rows, me) }, 200, cookies);
      }
      if (u.searchParams.has("search")) {
        const words = searchWords(u.searchParams.get("search"));
        if (!words.length) return json({ channels, items: [] }, 200, cookies);
        const filt = words.map((w) => `&body=ilike.${encodeURIComponent(`*${w}*`)}`).join("");
        const rows = await q(`/rest/v1/community_posts?${filt.slice(1)}${hiddenF}&select=*&order=created_at.desc&limit=30`);
        return json({ channels, items: await enrichPosts(rows, me), words }, 200, cookies);
      }
      const channel = u.searchParams.get("channel") || "all";
      const scope = u.searchParams.get("scope") || "all";
      const before = u.searchParams.get("before") || "";
      if (before && Number.isNaN(Date.parse(before))) return json({ error: "Bad request" }, 400, cookies);
      const mine = regionsOf(me);
      let f = hiddenF;
      if (channel !== "all") {
        if (!channels.some((c) => c.id === channel)) return json({ error: "No such channel" }, 404, cookies);
        f += `&channel_id=eq.${encodeURIComponent(channel)}`;
      }
      if (scope === "mine" && mine.length) f += `&or=(region.is.null,region.in.(${encodeURIComponent(quoteList(mine))}))`;
      else if (scope === "others") f += mine.length ? `&region=not.is.null&region=not.in.(${encodeURIComponent(quoteList(mine))})` : "&region=not.is.null";
      else if (scope.startsWith("region:") && REGIONS.includes(scope.slice(7))) f += `&or=(region.is.null,region.eq.${encodeURIComponent(quoteList([scope.slice(7)]))})`;
      const firstPage = !before && scope !== "others";
      const pinned = firstPage ? await q(`/rest/v1/community_posts?pinned=eq.true${f}&select=*&order=created_at.desc&limit=5`) : [];
      const rows = await q(`/rest/v1/community_posts?pinned=eq.false${f}${before ? `&created_at=lt.${encodeURIComponent(before)}` : ""}&select=*&order=created_at.desc&limit=${PAGE + 1}`);
      const more = rows.length > PAGE;
      const page = rows.slice(0, PAGE);
      let items = await enrichPosts([...pinned, ...page], me);
      if (channel === "all") {
        const after = more ? page[page.length - 1].created_at : "";
        const extra = await cards(scope, mine, before, after);
        const pins = items.filter((x) => x.pinned);
        items = [...pins, ...[...items.filter((x) => !x.pinned), ...extra].sort((a, b) => Date.parse(b.at) - Date.parse(a.at))];
      }
      const next = more ? page[page.length - 1].created_at : "";
      return json({ channels, items, next, myRegions: mine }, 200, cookies);
    }

    if (req.method !== "POST") return json({ error: "Use GET or POST" }, 405, cookies);
    const f = await readBody(req);

    if (f.suggest) {
      const idea = clean(f.suggest, 300);
      if (idea.length < 3) return json({ error: "Tell us the channel you'd like." }, 400, cookies);
      const team = (process.env.BTGM_TEAM_EMAIL || "admin@blacktheatregirlmagic.com").trim();
      if (isEmail(team)) await sendEmail(team, "Channel suggestion from a BTGM member", `${oneLine(me.name) || me.email} suggested a Feed channel:\n\n${idea}\n\nAdd it in the Team tab if it's a yes.`, me.email);
      return json({ ok: true }, 200, cookies);
    }

    if (f.delete) {
      if (!isUuid(f.delete)) return json({ error: "Bad request" }, 400, cookies);
      const [row] = await q(`/rest/v1/community_posts?id=eq.${f.delete}&select=id,member_id,media`);
      if (!row) return json({ ok: true }, 200, cookies);
      if (row.member_id !== me.id && !me.is_team) return json({ error: "You can only remove your own posts." }, 403, cookies);
      const kids = await q(`/rest/v1/community_comments?target_kind=eq.post&target_id=eq.${row.id}&select=media`);
      await removeFiles([...mediaPaths([row]), ...mediaPaths(kids)]).catch((err) => console.error(err));
      await q(`/rest/v1/community_comments?target_kind=eq.post&target_id=eq.${row.id}`, { method: "DELETE" });
      await q(`/rest/v1/community_posts?id=eq.${row.id}`, { method: "DELETE" });
      return json({ ok: true }, 200, cookies);
    }

    if (f.edit) {
      const [out, status] = await editPost(f, me);
      return json(out, status, cookies);
    }

    const blocked = canPost(me);
    if (blocked) return json({ error: blocked }, 403, cookies);
    const [ch] = await q(`/rest/v1/community_channels?id=eq.${encodeURIComponent(String(f.channel || ""))}&select=*`);
    if (!ch) return json({ error: "Pick a channel for your post." }, 400, cookies);
    if (ch.team_only && !me.is_team) return json({ error: "Only the BTGM team posts in Announcements." }, 403, cookies);
    const tagged = await resolveMentions(clean(f.body, 3000), me);
    const body = tagged.body;
    const media = cleanMedia(f.media, me.id);
    const reshare = isUuid(f.reshare_of) ? f.reshare_of : null;
    const poll = cleanPoll(f.poll);
    if (f.poll && !poll) return json({ error: "A poll needs 2 to 4 different answers." }, 400, cookies);
    if (reshare) {
      const [o] = await q(`/rest/v1/community_posts?id=eq.${reshare}&hidden=eq.false&select=id,reshare_of`);
      if (!o) return json({ error: "That post isn't available to share." }, 404, cookies);
      if (o.reshare_of) return json({ error: "Share the original post instead." }, 400, cookies);
    }
    const link = !reshare ? firstUrl(f.link) || firstUrl(body) : "";
    if (!body && !media.length && !link && !reshare) return json({ error: "Write something, or add a photo or link." }, 400, cookies);
    if (poll && !body) return json({ error: "Write the question for your poll." }, 400, cookies);
    const preview = link ? await linkPreview(link) : null;
    const bg = BGS.includes(f.bg) && plainMentions(body).length <= 130 && !media.length && !link && !reshare ? f.bg : null;
    let region = null;
    if (ch.kind === "city") region = ch.region;
    else if (REGIONAL_CHANNELS.includes(ch.id)) region = me.profile?.home_region?.v || null;
    const fields = {
      channel_id: ch.id, member_id: me.id, body, bg: poll ? null : bg, media, region, reshare_of: reshare,
      link_url: preview ? preview.url : null, link_preview: preview,
    };
    let row;
    try {
      row = await insert("community_posts", poll ? { ...fields, poll } : fields);
    } catch (err) {
      if (!poll || !notSetUp(err)) throw err;
      return json({ error: "Polls switch on once the BTGM team finishes setting them up. Post it without the poll for now." }, 400, cookies);
    }
    // Posted from a draft: the draft goes (its photos now belong to the post)
    if (isUuid(f.draft)) await q(`/rest/v1/community_drafts?id=eq.${f.draft}&member_id=eq.${me.id}`, { method: "DELETE" }).catch((err) => { if (!notSetUp(err)) console.error(err); });
    if (tagged.ids.length) {
      const plain = plainMentions(body);
      const said = plain.length > 70 ? `${plain.slice(0, 67)}...` : plain;
      const who1 = (me.name || "A member").split(" ")[0];
      await deliver(tagged.ids.map((t) => ({ memberId: t, category: "mention", text: `${who1} mentioned you in a post: "${said}"`, url: `/members/home#post-${row.id}`, key: `mention:post:${row.id}` })), me.id);
    }
    await channelAlert(row, me, false, tagged.ids);
    const [item] = await enrichPosts([row], me);
    return json({ ok: true, item }, 200, cookies);
  } catch (err) {
    console.error(err);
    return json({ error: "The Feed isn't available right now. Please try again in a minute." }, 503, cookies);
  }
};

export const config = { path: "/api/community/feed" };
