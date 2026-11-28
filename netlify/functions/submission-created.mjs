// Runs by itself each time Netlify accepts a form submission (spam and honeypot hits never get here).
// Only the "future-members" form is handled: the parent or guardian is added to the
// Future Members (guardians) group in Sender, which starts the "Welcome to Future Members" automation.
//
// Guardrails: only the guardian's name and email go to Sender. Student details stay in Netlify Forms,
// and BTGM never emails students.
//
// Netlify environment variables:
//   SENDER_API_TOKEN            the Sender API access token (secret)
//   SENDER_FUTURE_MEMBERS_GROUP optional, the Sender group ID; defaults to Future Members (guardians)

const DEFAULT_GROUP = "bYnGPK"; // Sender group "Future Members (guardians)"
const isEmail = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);

export default async (req) => {
  let payload;
  try {
    ({ payload } = await req.json());
  } catch {
    return new Response("Bad event", { status: 400 });
  }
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
