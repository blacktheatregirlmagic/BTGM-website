// Every 15 minutes: sends Midnight Static playtest texts that are due (9 AM to 9 PM Orlando time).
// Does nothing until texting is fully switched on (TWILIO_MESSAGING_SID, after carrier registration).
// Scheduled functions run only on the published site; use Run now in Netlify to run it by hand.
import { configured } from "./_members.mjs";
import { flushMsTexts } from "./_ms.mjs";

export default async () => {
  if (!configured()) return;
  try {
    const r = await flushMsTexts({ budgetMs: 25000 });
    if (r.sent) console.log(`Midnight Static texts sent: ${r.sent}`);
  } catch (err) {
    console.error(err);
  }
};

export const config = { schedule: "*/15 * * * *" };
