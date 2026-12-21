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
  {
    id: "hair-and-makeup-artists",
    title: "Hair and makeup artists",
    blurb: "Artists who carry our shades and know our hair, for shoots, shows and events.",
    entries: [],
  },
  {
    id: "costume-and-wardrobe",
    title: "Costume and wardrobe stylists",
    blurb: "Designers and stylists for stage, shoots and red carpets.",
    entries: [],
  },
  {
    id: "classes-and-studios",
    title: "Classes and studios",
    blurb: "Dance studios, acting studios and education programs members recommend.",
    entries: [],
  },
  {
    id: "career-coaches",
    title: "Career and business coaches",
    blurb: "Coaches for the business side: careers, money mindset and building your own work.",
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
    id: "agencies",
    title: "Talent agency index",
    blurb: "Talent agencies in Florida, Atlanta, New York and Chicago: how to submit, how long they've been working and union status. Researched by BTGM from public sources, not endorsed.",
    items: [],
    link: { href: "/members/agencies", text: "Open the agency index" },
  },
  {
    id: "salons",
    title: "Black salons by city",
    blurb: "For touring and travel: salons for natural hair, braids, silk press and wigs in 19 cities. Researched by BTGM from public listings, not yet tested by members. Know a better one? Recommend her.",
    items: [],
    link: { href: "/members/salons", text: "Open salons by city" },
  },
  {
    id: "city-channels",
    title: "City channels in the Feed",
    blurb: "A sister in every city: touring members can find local members in the Feed's city channels.",
    items: [],
    link: { href: "/members/home#feed", text: "Open the Feed" },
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
    items: [
      "WHEN A STYLIST CAN'T DO YOUR HAIR. Before: when you're cast, tell the company your hair type and what you need (\"My hair is 4C and I wear it natural / in braids / under a wig. Who on the team works with textured hair?\"). Ask early, in writing, so there's time to fix it.",
      "On the day, if the stylist isn't sure: stay calm and specific. \"I want this to look right on camera too. Can we bring in someone who works with textured hair, or can I come in already done and you finish the look?\"",
      "If you end up doing your own hair, ask whether you will be paid for it and for the extra time. Don't let anyone put heat, chemicals or glue on your hair you didn't agree to.",
      "On a SAG-AFTRA set, productions are expected to have hair and makeup people who can service all performers. If it isn't happening, tell your agent or call SAG-AFTRA. Then tell BTGM, so we can warn the next sister.",
      "PERFORMER TAXES. The W-2 vs 1099 basics, quarterly estimates and an expense checklist are on the public Resources page under Performer Taxes. General information, not tax advice.",
    ],
    link: { href: "/resources#taxes", text: "Read Performer Taxes" },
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
