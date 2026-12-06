// Runs by itself each time Netlify accepts a form submission (spam and honeypot hits never get here).
// Two forms are handled:
//   "future-members": the parent or guardian is added to the Future Members (guardians) group in Sender,
//     which starts the "Welcome to Future Members" automation.
//   "first-in-line": the person is added to the Sender group "First in line (Feb 1)", for the
//     Feb 1, 2027 "BTGM is accepting new members" email. No automation is started.
//
// Guardrails: only the guardian's name and email go to Sender. Student details stay in Netlify Forms,
// and BTGM never emails students.
//
// Netlify environment variables:
//   SENDER_API_TOKEN            the Sender API access token (secret)
//   SENDER_FUTURE_MEMBERS_GROUP optional, the Sender group ID; defaults to Future Members (guardians)
//   SENDER_FIRST_IN_LINE_GROUP  optional, the Sender group ID; defaults to First in line (Feb 1)

const DEFAULT_GROUP = "bYnGPK"; // Sender group "Future Members (guardians)"
const FIRST_IN_LINE_GROUP = "egGvLY"; // Sender group "First in line (Feb 1)"
const isEmail = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);

export default async (req) => {
  let payload;
  try {
    ({ payload } = await req.json());
  } catch {
    return new Response("Bad event", { status: 400 });
  }
  if (payload && payload.form_name === "first-in-line") return firstInLine(payload);
  if (!payload || payload.form_name !== "future-members") return new Response("Not handled");

  const data = payload.data || {};
  const email = String(data["guardian-email"] || payload.email || "").trim().toLowerCase();
  if (!isEmail(email)) {
    console.log("future-members: no valid guardian email, skipped", payload.id);
    return new Response("No email");
  }
  if (String(data["guardian-consent"] || "") !== "Yes") {
    console.log("future-members: consent box not ticked, skipped", payload.id);
    return new Response("No consent");
  }

  const token = Netlify.env.get("SENDER_API_TOKEN");
  if (!token) {
    console.error("future-members: SENDER_API_TOKEN is not set, guardian not added to Sender", payload.id);
    return new Response("Not configured");
  }

  const [firstname = "", ...rest] = String(data["guardian-name"] || "").trim().split(/\s+/);
  const body = {
    email,
    firstname: firstname.slice(0, 100),
    lastname: rest.join(" ").slice(0, 100),
    groups: [Netlify.env.get("SENDER_FUTURE_MEMBERS_GROUP") || DEFAULT_GROUP],
    trigger_automation: true,
  };

  const res = await fetch("https://api.sender.net/v2/subscribers", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    console.error(`future-members: Sender answered ${res.status}`, payload.id, text.slice(0, 500));
    return new Response("Sender error", { status: 502 });
  }
  console.log("future-members: guardian added to Sender", payload.id);
  return new Response("OK");
};

async function firstInLine(payload) {
  const data = payload.data || {};
  const email = String(data.email || payload.email || "").trim().toLowerCase();
  if (!isEmail(email)) return new Response("No email");
  if (String(data.consent || "") !== "Yes") return new Response("No consent");
  const token = Netlify.env.get("SENDER_API_TOKEN");
  const group = Netlify.env.get("SENDER_FIRST_IN_LINE_GROUP") || FIRST_IN_LINE_GROUP;
  if (!token || !group) {
    console.error("first-in-line: SENDER_API_TOKEN is not set, kept in Netlify Forms only", payload.id);
    return new Response("Kept in Netlify Forms");
  }
  const res = await fetch("https://api.sender.net/v2/subscribers", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      email,
      firstname: String(data["first-name"] || "").trim().slice(0, 100),
      groups: [group],
      trigger_automation: false,
    }),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    console.error(`first-in-line: Sender answered ${res.status}`, payload.id, text.slice(0, 500));
    return new Response("Sender error", { status: 502 });
  }
  console.log("first-in-line: added to Sender", payload.id);
  return new Response("OK");
}
