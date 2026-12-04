// GET /api/member/resources
// The members-only resource list shown on /members/home. The public list is the static /resources page;
// nothing here is in any public page or script, so only signed-in members (or the shared member code,
// while it is still on) can read it.
//
// To list someone in a registry index: add an entry to that index's `entries` ONLY after the courtesy
// email has gone out and they haven't opted out. Entry shape:
//   { name: "Business or person", what: "One line for members", city: "Orlando, FL", regions: ["Florida"], link: "https://..." }
// Regions must come from REGIONS (the Opportunity Board list).
import { json, readBody, memberAccess } from "./_members.mjs";
import { REGIONS } from "./opportunity-submit.mjs";

const REFER = "/refer";
const APPLY = "/registry/apply";
const REPORT = "/registry/report";

// BTGM resource registry. Built from member recommendations. Nobody is approved for listing yet.
export const INDEXES = [
  {
    id: "headshot-photographers",
    title: "Headshot photographers",
    blurb: "Photographers members recommend, by region, with portfolios that show deep skin tones shot well.",
    entries: [],
  },
  {
    id: "hair-and-wig-stylists",
    title: "Natural hair and wig stylists",
    blurb: "Stylists who know our hair, on set and off.",
    entries: [],
  },
  {
    id: "voice-teachers",
    title: "Voice teachers",
    blurb: "Teachers who know belt, gospel, R&B and pop as well as classical.",
    entries: [],
  },
  {
    id: "audition-coaches",
    title: "Audition coaches",
    blurb: "Coaches for musical theatre, on-camera, voiceover and dance calls.",
    entries: [],
  },
  {
    id: "demo-and-reel-editors",
    title: "Demo producers and reel editors",
    blurb: "Voiceover demo producers and reel editors members trust.",
    entries: [],
  },
];

// Other members-only resources. `items` are plain text lines; `soon` marks what isn't ready yet.
export const MORE = [
  {
    id: "pay-guide",
    title: "Orlando Entertainment Pay Guide",
    blurb: "Starting hourly pay at Central Florida theme parks and entertainment companies, performer rates up top. Every number has a source and a date.",
    items: [],
    link: { href: "/members/pay-guide", text: "Open the pay guide" },
  },
  {
    id: "salons",
    title: "Black salons by city",
    blurb: "For touring and travel. Sourced from members.",
    items: [],
    empty: "No salons listed yet. Tell us your go-to salon in any city through the referral form.",
    link: { href: REFER, text: "Recommend a salon" },
  },
  {
    id: "whatsapp",
    title: "City channels in the BTGM WhatsApp community",
    blurb: "A sister in every city: touring members can find local members.",
    items: [],
    soon: "The city channels are being set up. They'll be listed here.",
  },
  {
    id: "tour-contracts",
    title: "Before you sign a tour contract",
    blurb: "Questions to ask the company.",
    items: ["Where will I live, and who pays for it?", "What is the per diem?", "How are travel days handled and paid?"],
  },
  {
    id: "coaching",
    title: "BTGM audition coaching",
    blurb: "Starting with Future Members. An adult version comes later.",
    items: [],
    link: { href: "mailto:admin@blacktheatregirlmagic.com?subject=Audition%20coaching", text: "Tell us you're interested" },
  },
  {
    id: "guides",
    title: "BTGM guides",
    blurb: "Written by BTGM for members.",
    items: [],
    soon: "Coming soon: performer taxes (W-2 vs 1099, quarterly estimates, tracking expenses; general information, not tax advice) and what to say when a set stylist can't do your hair.",
  },
  {
    id: "modeling-coaches",
    title: "Modeling coaches",
    blurb: "Listed only on referral from an agency BTGM has Verified.",
    items: [],
    empty: "No coaches listed yet.",
  },
];

export default async (req) => {
  if (req.method !== "GET" && req.method !== "POST") return json({ error: "Use GET or POST" }, 405);
  const body = req.method === "POST" ? await readBody(req) : {};
  const access = await memberAccess(req, body.code);
  if (!access.ok) return json({ error: access.error }, 401);
  const indexes = INDEXES.map((ix) => ({
    ...ix,
    entries: ix.entries.filter((e) => e && e.name).map((e) => ({ ...e, regions: (e.regions || []).filter((r) => REGIONS.includes(r)) })),
  }));
  return json({ indexes, more: MORE, regions: REGIONS, links: { refer: REFER, apply: APPLY, report: REPORT } }, 200, access.cookies);
};

export const config = { path: "/api/member/resources" };
