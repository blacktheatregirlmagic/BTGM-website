// The Monday email: picks the week's calls from the live board and writes the email.
// Nothing here sends anything. monday-email-run.mjs saves it as a draft in Sender for the team to check.
// Member posts are never quoted (what's shared in BTGM stays in BTGM), and how to apply stays in the app.

const SITE = "https://blacktheatregirlmagic.com";
export const PICKS = 5;
export const CLOSING_MAX = 5;

const day = (iso) => String(iso || "").slice(0, 10);
export const addDays = (date, n) => new Date(Date.parse(`${date}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
export const niceDay = (iso, opts = { weekday: "short", month: "short", day: "numeric" }) =>
  new Date(`${day(iso)}T12:00:00Z`).toLocaleDateString("en-US", { ...opts, timeZone: "UTC" });

// "$1,440/week", "$1,400 a week", "$1,320 per week" -> the first weekly rate
export function weeklyPay(s) {
  const m = String(s || "").match(/\$([\d,]+(?:\.\d+)?)(?:\s*(?:\/|an? |per )\s*week)/i);
  return m ? +m[1].replace(/,/g, "") : 0;
}

const WRITTEN_FOR_US = /\bBlack (?:women|woman|or African|or biracial|performers|artists)\b|\bAfrican[- ]American\b/i;
const isPractice = (it) => /^\s*(practice|test)\b/i.test(it.title);

function score(it, monday) {
  let n = { Broadway: 60, "National tour": 50, "Large production": 40 }[it.scale] || 0;
  if (it.featured) n += 30;
  if (WRITTEN_FOR_US.test(`${it.title} ${it.description}`)) n += 25;
  n += Math.min(weeklyPay(it.payDetails) / 50, 50);
  if ((it.regions || []).includes("Remote")) n += 10; // open to members anywhere
  if (it.deadline && day(it.deadline) <= addDays(monday, 14)) n += 5;
  return n;
}

// Paid work with the pay listed, still open after Monday, one per company.
// Four calls to perform or submit for, plus one job, so stage managers, crew and teachers see something too.
// `closing` is other paid work whose deadline falls before the next Monday email.
export function pickCalls(items, monday) {
  const open = items
    .filter((it) => it.compensation === "Paid" && String(it.payDetails || "").trim() && !isPractice(it))
    .filter((it) => !it.deadline || day(it.deadline) > monday);
  const ranked = open.map((it) => ({ it, n: score(it, monday) })).sort((a, b) => b.n - a.n).map((x) => x.it);
  const picks = [], orgs = new Set();
  const take = (list, upTo) => {
    for (const it of list) {
      if (picks.length >= upTo) return;
      const org = String(it.organization || it.id).toLowerCase();
      if (picks.includes(it) || orgs.has(org)) continue;
      picks.push(it); orgs.add(org);
    }
  };
  take(ranked.filter((it) => it.type !== "Job"), PICKS - 1);
  take(ranked.filter((it) => it.type === "Job"), PICKS);
  take(ranked, PICKS); // no jobs this week: fill up with calls
  const closing = open
    .filter((it) => it.deadline && day(it.deadline) <= addDays(monday, 7) && !picks.includes(it))
    .sort((a, b) => day(a.deadline).localeCompare(day(b.deadline)))
    .slice(0, CLOSING_MAX);
  return { picks, closing, total: open.length };
}

const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")
  .replace(/\{/g, "&#123;").replace(/\}/g, "&#125;"); // braces are Sender's merge tags
const cut = (s, n) => (s.length > n ? `${s.slice(0, n - 3).replace(/\s+\S*$/, "")}...` : s);
const tidy = (s) => String(s || "").replace(/\s*\([^)]*\)/g, "").replace(/\s+/g, " ").trim();
export function shortPay(s) {
  const t = String(s || "").replace(/\s+/g, " ").trim().replace(/\.$/, "");
  return t.length <= 90 ? t : cut(t.split(/;|\. |, plus /)[0], 90);
}
const linkTo = (it) => `${SITE}/members/home#posting-${it.id.replace(/-/g, "")}`;
const by = (it) => (it.deadline ? `By ${niceDay(it.deadline)}` : "Open until filled");
const n2w = (n) => ["No", "One", "Two", "Three", "Four", "Five"][n] || String(n);

export function buildDigest(items, monday) {
  const { picks, closing, total } = pickCalls(items, monday);
  if (!picks.length) return null;
  const count = picks.length === 1 ? "One paid call" : `${n2w(picks.length)} paid calls`;
  const subject = `${count} for your week`;
  const top = Math.max(...picks.map((it) => weeklyPay(it.payDetails)));
  const preheader = [
    top ? `Pay up to $${Math.floor(top).toLocaleString("en-US")} a week.` : "Pay is listed on every one.",
    closing.length ? `Plus ${closing.length} more closing soon.` : "",
  ].filter(Boolean).join(" ");
  const intro = `${count} we picked for you this week. Tap one to see the details and how to apply.`;
  const signIn = "Go to blacktheatregirlmagic.com/members and enter the email address this came to. We'll send you a sign-in link and an 8-digit code. There's no password.";

  const p = (html, style = "") => `<p style="margin:0 0 16px;${style}">${html}</p>`;
  const h2 = (t) => `<h2 style="margin:32px 0 4px;font-family:Georgia,'Times New Roman',serif;font-size:22px;line-height:1.3;color:#15120F;">${esc(t)}</h2>`;
  const call = (it) => `<tr><td style="padding:18px 0;border-bottom:1px solid #D9D2C7;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#15120F;">
<a href="${linkTo(it)}" style="font-size:17px;font-weight:bold;color:#15120F;text-decoration:underline;">${esc(it.title)}</a><br>
<span style="color:#5E554A;">${esc([tidy(it.organization), cut(tidy(it.location), 90)].filter(Boolean).join(" · "))}</span><br>
<b>${esc(shortPay(it.payDetails))}</b><br>${esc(by(it))}
</td></tr>`;
  const line = (it) => `<tr><td style="padding:10px 0;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#15120F;"><b>${esc(niceDay(it.deadline))}:</b> <a href="${linkTo(it)}" style="color:#15120F;text-decoration:underline;">${esc(it.title)}</a>, ${esc(tidy(it.organization))}</td></tr>`;
  const table = (rows) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows.join("\n")}</table>`;

  const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:#F4EFE6;">
<div style="display:none;max-height:0;overflow:hidden;">${esc(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#F4EFE6" style="background:#F4EFE6;"><tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;">
<tr><td bgcolor="#15120F" align="center" style="background:#15120F;padding:32px 28px;">
<img src="${SITE}/assets/app/icon-192.png" width="72" height="72" alt="Black Theatre Girl Magic crown" style="display:block;border:0;width:72px;height:72px;margin:0 auto 18px;">
<p style="margin:0 0 10px;font-family:Arial,Helvetica,sans-serif;font-size:13px;letter-spacing:3px;font-weight:bold;color:#ECBF31;text-transform:uppercase;">Black Theatre Girl Magic</p>
<h1 style="margin:0;font-family:Georgia,'Times New Roman',serif;font-size:32px;line-height:1.2;color:#FFFFFF;">${esc(subject)}</h1>
<p style="margin:10px 0 0;font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#D9D2C7;">${esc(niceDay(monday, { weekday: "long", month: "long", day: "numeric" }))}</p>
</td></tr>
<tr><td bgcolor="#FFFFFF" style="background:#FFFFFF;padding:32px 28px;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.6;color:#15120F;">
${p("Hello,")}
${p(esc(intro), "margin-bottom:4px;")}
${table(picks.map(call))}
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:28px 0;"><tr><td bgcolor="#15120F" style="background:#15120F;border-radius:6px;">
<a href="${SITE}/members/home#board" style="display:inline-block;padding:14px 28px;font-family:Arial,Helvetica,sans-serif;font-size:16px;font-weight:bold;color:#ECBF31;text-decoration:none;">See all ${total} paid postings</a>
</td></tr></table>
${closing.length ? `${h2("Also closing this week")}\n${table(closing.map(line))}` : ""}
${h2("New to the app?")}
${p(esc(signIn).replace("blacktheatregirlmagic.com/members", `<a href="${SITE}/members" style="color:#15120F;">blacktheatregirlmagic.com/members</a>`), "margin-top:8px;")}
${p("Questions? Just reply to this email.")}
<p style="margin:0;">With love,<br>Mandi Jo<br>Executive Director, Black Theatre Girl Magic</p>
</td></tr>
<tr><td style="padding:24px 28px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.6;color:#5E554A;text-align:center;">
<p style="margin:0 0 8px;">You're getting this Monday email because you're a BTGM member.</p>
<p style="margin:0 0 8px;">Black Theatre Girl Magic, Inc. · 200 E Robinson St, Suite 1120-K91, Orlando, FL 32801</p>
<p style="margin:0;"><a href="{$unsubscribe_link}" style="color:#5E554A;text-decoration:underline;">Unsubscribe</a></p>
</td></tr>
</table></td></tr></table></body></html>
`;
  const summary = [
    ...picks.map((it) => `- ${it.title} (${tidy(it.organization)}). ${shortPay(it.payDetails)}. ${by(it)}.`),
    ...(closing.length ? ["", "Also closing this week:", ...closing.map((it) => `- ${niceDay(it.deadline)}: ${it.title} (${tidy(it.organization)})`)] : []),
  ].join("\n");
  return { subject, preheader, html, summary, picks, closing, total };
}
