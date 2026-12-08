// Member spotlight. Only members who opt in on their profile, and only the exact words she approved,
// posted only in Announcements. The team drafts; she approves, asks for changes, or says no.
// Changing the words after she approved sends it back to draft, so she always approves what goes up.
//
// Team:
//   GET  /api/community/spotlight                       opted-in members and every spotlight
//   POST { member, body }                                start a draft for an opted-in member
//   POST { update: id, body }                            edit (back to draft if it had been sent or approved)
//   POST { send: id }                                    ask her to review it (she gets an alert)
//   POST { publish: id }                                 post to Announcements, only once she approved these words
//   POST { delete: id }                                  any spotlight not yet published
// Member:
//   GET  /api/community/spotlight                       the spotlights the team sent her
//   POST { respond: id, answer: approve|changes|decline, note? }
import { json, sameSite, readBody, listMembers } from "./_members.mjs";
import { q, who, clean, isUuid, insert, deliver } from "./_community.mjs";
import { notSetUp } from "./_team.mjs";
import { rowsOrNone, SETUP_NOTE } from "./_extras.mjs";
import { enrichPosts, channelAlert } from "./community-feed.mjs";

export const SPOT_CHANNEL = "announcements";
const tagFor = (m) => `@[${String(m.name || "Member").replace(/[\[\]()\n]/g, "").slice(0, 80)}](member:${m.id})`;
export const spotlightText = (body, m) => `${body}\n\n${tagFor(m)}`;

const view = (r, m, forTeam) => ({
  id: r.id, member: m ? { id: m.id, name: m.name || "Member" } : null, body: r.body, status: r.status,
  member_note: r.member_note, sent_at: r.sent_at, answered_at: r.answered_at, created_at: r.created_at, post_id: r.post_id,
  // What the post will look like: her words, then her name tagged
  preview: m ? spotlightText(r.body, m) : r.body,
  ...(forTeam ? { opted_in: !!m?.profile?.spotlight_ok } : {}),
});

export default async (req) => {
  if (req.method !== "GET" && !sameSite(req)) return json({ error: "Bad request" }, 400);
  let cookies = [];
  try {
    const s = await who(req);
    if (!s) return json({ error: "Please sign in again." }, 401);
    const { me } = s;
    cookies = s.cookies;

    if (req.method === "GET") {
      if (me.is_team) {
        const [rows, opted] = await Promise.all([
          rowsOrNone(`/rest/v1/community_spotlights?select=*&order=created_at.desc&limit=100`),
          listMembers(`status=eq.approved&is_team=eq.false&profile->>spotlight_ok=eq.true&select=id,name&order=name.asc&limit=500`).catch(() => []),
        ]);
        const people = rows.length ? await listMembers(`id=in.(${[...new Set(rows.map((r) => r.member_id))].join(",")})&select=id,name,profile`) : [];
        const byId = new Map(people.map((p) => [p.id, p]));
        return json({ team: true, items: rows.map((r) => view(r, byId.get(r.member_id), true)), optedIn: opted }, 200, cookies);
      }
      const rows = await rowsOrNone(`/rest/v1/community_spotlights?member_id=eq.${me.id}&status=neq.draft&select=*&order=created_at.desc&limit=20`);
      return json({ team: false, optedIn: !!me.profile?.spotlight_ok, items: rows.map((r) => view(r, me, false)) }, 200, cookies);
    }

    if (req.method !== "POST") return json({ error: "Use GET or POST" }, 405, cookies);
    const f = await readBody(req);
    try {
      // ---- Member answers ----
      if (f.respond) {
        if (!isUuid(f.respond) || !["approve", "changes", "decline"].includes(f.answer)) return json({ error: "Bad request" }, 400, cookies);
        const note = clean(f.note, 600);
        if (f.answer === "changes" && note.length < 3) return json({ error: "Tell the team what you'd like changed." }, 400, cookies);
        const status = { approve: "approved", changes: "changes", decline: "declined" }[f.answer];
        const out = await q(`/rest/v1/community_spotlights?id=eq.${f.respond}&member_id=eq.${me.id}&status=eq.sent`, { method: "PATCH", body: { status, member_note: note, answered_at: new Date().toISOString() }, headers: { Prefer: "return=representation" } });
        if (!out?.[0]) return json({ error: "This spotlight changed since you opened it. Refresh to see the latest." }, 409, cookies);
        const team = await listMembers(`is_team=eq.true&status=eq.approved&select=id`);
        const first = (me.name || "A member").split(" ")[0];
        const said = { approved: `${first} approved her spotlight. It's ready to post.`, changes: `${first} asked for changes to her spotlight.`, declined: `${first} would rather not be spotlighted right now.` }[status];
        await deliver(team.map((t) => ({ memberId: t.id, category: "team", text: said, url: "/members/home#team" })), null);
        return json({ ok: true, item: view(out[0], me, false) }, 200, cookies);
      }

      if (!me.is_team) return json({ error: "Only the BTGM team writes spotlights." }, 403, cookies);

      const load = async (id) => {
        if (!isUuid(id)) return [];
        const [row] = await q(`/rest/v1/community_spotlights?id=eq.${id}&select=*`);
        if (!row) return [];
        const [m] = await listMembers(`id=eq.${row.member_id}&select=id,name,status,profile`);
        return [row, m];
      };

      if (f.delete) {
        const [row] = await load(f.delete);
        if (!row) return json({ ok: true }, 200, cookies);
        if (row.status === "published") return json({ error: "This one is already posted. Remove the post from the Feed instead." }, 400, cookies);
        await q(`/rest/v1/community_spotlights?id=eq.${row.id}`, { method: "DELETE" });
        return json({ ok: true }, 200, cookies);
      }

      if (f.update) {
        const body = clean(f.body, 2000);
        if (body.length < 20) return json({ error: "Write a little more about her first." }, 400, cookies);
        const [row, m] = await load(f.update);
        if (!row) return json({ error: "That spotlight is gone." }, 404, cookies);
        if (row.status === "published") return json({ error: "This one is already posted." }, 400, cookies);
        if (row.status === "declined") return json({ error: "She said no to this one. Start a new one only if she asks." }, 400, cookies);
        // Any edit goes back to draft: she approves the exact words that go up
        const out = await q(`/rest/v1/community_spotlights?id=eq.${row.id}`, { method: "PATCH", body: { body, status: "draft" }, headers: { Prefer: "return=representation" } });
        return json({ ok: true, item: view(out[0], m, true) }, 200, cookies);
      }

      if (f.send) {
        const [row, m] = await load(f.send);
        if (!row) return json({ error: "That spotlight is gone." }, 404, cookies);
        if (!["draft", "changes"].includes(row.status)) return json({ error: "This one isn't a draft." }, 400, cookies);
        if (!m || m.status !== "approved" || !m.profile?.spotlight_ok) return json({ error: "She has turned spotlights off on her profile, so it can't be sent." }, 400, cookies);
        const out = await q(`/rest/v1/community_spotlights?id=eq.${row.id}`, { method: "PATCH", body: { status: "sent", sent_at: new Date().toISOString(), member_note: "" }, headers: { Prefer: "return=representation" } });
        await deliver([{ memberId: m.id, category: "account", text: "The BTGM team wrote a spotlight about you. Take a look and tell us if it's OK to post.", url: `/members/home#spotlight-${row.id}` }], null);
        return json({ ok: true, item: view(out[0], m, true) }, 200, cookies);
      }

      if (f.publish) {
        const [row, m] = await load(f.publish);
        if (!row) return json({ error: "That spotlight is gone." }, 404, cookies);
        if (row.status !== "approved") return json({ error: "It can go up only after she approves these words." }, 400, cookies);
        if (!m || m.status !== "approved" || !m.profile?.spotlight_ok) return json({ error: "She has turned spotlights off on her profile, so it won't be posted." }, 400, cookies);
        // Claim it first so two people pressing Post at once can't post it twice
        const claim = await q(`/rest/v1/community_spotlights?id=eq.${row.id}&status=eq.approved`, { method: "PATCH", body: { status: "published" }, headers: { Prefer: "return=representation" } });
        if (!claim?.[0]) return json({ error: "Someone on the team already posted it." }, 409, cookies);
        let post;
        try {
          const text = m.profile?.no_tags ? `${row.body}\n\n${String(m.name || "").replace(/\n/g, " ")}` : spotlightText(row.body, m);
          post = await insert("community_posts", { channel_id: SPOT_CHANNEL, member_id: me.id, body: text, media: [] });
        } catch (err) {
          await q(`/rest/v1/community_spotlights?id=eq.${row.id}`, { method: "PATCH", body: { status: "approved" } }).catch(() => {});
          throw err;
        }
        await q(`/rest/v1/community_spotlights?id=eq.${row.id}`, { method: "PATCH", body: { post_id: post.id } });
        await deliver([{ memberId: m.id, category: "account", text: "Your spotlight is up in Announcements.", url: `/members/home#post-${post.id}` }], null);
        await channelAlert(post, me, false, [m.id]).catch((err) => console.error(err));
        const [item] = await enrichPosts([post], me);
        return json({ ok: true, post: item }, 200, cookies);
      }

      // New draft
      if (!isUuid(f.member)) return json({ error: "Pick a member." }, 400, cookies);
      const [m] = await listMembers(`id=eq.${f.member}&select=id,name,status,is_team,profile`);
      if (!m || m.status !== "approved") return json({ error: "This member isn't in the network right now." }, 404, cookies);
      if (!m.profile?.spotlight_ok) return json({ error: "Only members who turned on spotlights in their profile can be featured." }, 400, cookies);
      const body = clean(f.body, 2000);
      if (body.length < 20) return json({ error: "Write a little more about her first." }, 400, cookies);
      const out = await q(`/rest/v1/community_spotlights`, { method: "POST", body: { member_id: m.id, body, created_by: me.id }, headers: { Prefer: "return=representation" } });
      return json({ ok: true, item: view(out[0], m, true) }, 200, cookies);
    } catch (err) {
      if (notSetUp(err)) return json({ error: SETUP_NOTE }, 503, cookies);
      throw err;
    }
  } catch (err) {
    console.error(err);
    return json({ error: "Spotlights aren't available right now. Please try again in a minute." }, 503, cookies);
  }
};

export const config = { path: "/api/community/spotlight" };
