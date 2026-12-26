// Sender (sender.net), the service that holds BTGM's email lists. Uses SENDER_API_TOKEN, already set for the sign-up forms.
// Members live in one Sender group, "BTGM members". Only first name and email are sent.
const API = "https://api.sender.net/v2";
export const MEMBERS_GROUP = "BTGM members";
export const senderOn = () => !!process.env.SENDER_API_TOKEN;

export async function sender(path, method = "GET", body) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { Authorization: `Bearer ${process.env.SENDER_API_TOKEN}`, "Content-Type": "application/json", Accept: "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => null);
  return { ok: res.ok, status: res.status, data };
}
async function must(path, method, body) {
  const r = await sender(path, method, body);
  if (!r.ok || r.data?.success === false) throw new Error(`Sender ${method || "GET"} ${path.split("?")[0]} ${r.status}: ${JSON.stringify(r.data?.message || "").slice(0, 200)}`);
  return r.data;
}
async function all(path) {
  const out = [];
  for (let page = 1; page <= 500; page++) {
    const d = await must(`${path}${path.includes("?") ? "&" : "?"}page=${page}`);
    out.push(...[].concat(d.data || []));
    if (page >= (d.meta?.last_page || 1)) return out;
  }
  throw new Error(`Sender ${path}: too many pages`);
}

export async function membersGroup() {
  const found = (await all("/groups")).find((g) => g.title === MEMBERS_GROUP);
  return found?.id || (await must("/groups", "POST", { title: MEMBERS_GROUP })).data.id;
}

export const campaignNamed = async (title) => (await all("/campaigns?limit=100")).find((c) => c.title === title) || null;

export async function saveDraft({ title, subject, preheader, html, group }) {
  const d = await must("/campaigns", "POST", {
    title, subject, preheader, from: "Black Theatre Girl Magic", reply_to: "info@blacktheatregirlmagic.com",
    content_type: "html", content: html, groups: [group],
  });
  return d.data;
}

// Makes the group match the approved member list. Never starts an automation, and never touches anyone who
// unsubscribed, bounced or reported spam: Sender's page doesn't say whether adding them again would switch
// their emails back on, so they are looked up first and left alone.
// Stops at the time limit; whoever is left is picked up on the next run.
export async function syncMembers(members, { budgetMs = 20000 } = {}) {
  const until = Date.now() + budgetMs;
  const group = await membersGroup();
  const inGroup = new Set((await all(`/groups/${group}/subscribers`)).map((s) => String(s.email).toLowerCase()));
  const want = new Map(members.map((m) => [String(m.email).toLowerCase(), m]));
  const out = { group, approved: want.size, added: 0, removed: 0, optedOut: 0, waiting: 0 };

  const gone = [...inGroup].filter((e) => !want.has(e));
  if (gone.length) {
    await must(`/subscribers/groups/${group}`, "DELETE", { subscribers: gone, trigger_automation: false });
    out.removed = gone.length;
  }

  const missing = [...want.keys()].filter((e) => !inGroup.has(e));
  const addOne = async (email) => {
    const r = await sender(`/subscribers/${encodeURIComponent(email)}`);
    if (r.ok && r.data?.data) {
      if (String(r.data.data.status?.email || "").toLowerCase() !== "active") { out.optedOut++; return; }
      await must(`/subscribers/groups/${group}`, "POST", { subscribers: [email], trigger_automation: false });
    } else if (r.status === 404) {
      const firstname = String(want.get(email).name || "").trim().split(/\s+/)[0].slice(0, 100);
      await must("/subscribers", "POST", { email, firstname, groups: [group], trigger_automation: false });
    } else throw new Error(`Sender lookup ${r.status}`);
    out.added++;
  };
  for (let i = 0; i < missing.length; i += 5) {
    if (Date.now() > until) { out.waiting = missing.length - i; break; }
    await Promise.all(missing.slice(i, i + 5).map(addOne));
  }
  return out;
}
