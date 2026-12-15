// Every 5 minutes: sends the post-show messages that are due (9 AM to 11:30 PM Orlando time).
// Does nothing until texting is fully switched on. Scheduled functions run only on the published site.
import { configured } from "./_members.mjs";
import { flushGame } from "./_msgame.mjs";

export default async () => {
  if (!configured()) return;
  try {
    const r = await flushGame({ budgetMs: 25000 });
    if (r.sent) console.log(`Midnight Static post-show texts sent: ${r.sent}`);
  } catch (err) {
    console.error(err);
  }
};

export const config = { schedule: "*/5 * * * *" };
