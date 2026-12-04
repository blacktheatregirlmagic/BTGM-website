// Orlando Entertainment Pay Guide: the data behind /members/pay-guide.
// Source of truth is the Notion page "Orlando Entertainment Pay Guide (member resource)" under BTGM Refresh
// (database "Orlando Starting Pay Rates"). This file is a snapshot of it. When a rate changes in Notion,
// change the same row here and update UPDATED. Nothing here is in a public page or script: only
// /api/member/pay-guide (members only) sends it.
//
// Row shape: [company, role, category, low, high, display, status, asOf (YYYY-MM-DD), seasonal, note, source]
// category: performer | frontline | food | skilled
// status: official | statement | board | aggregator | reported | outdated

export const UPDATED = "2026-12-02";

export const BENCHMARKS = {
  minimum: { rate: 15.0, label: "Florida minimum wage", since: "2026-09-30", note: "Next change: an inflation adjustment effective Jan 1, 2028." },
  tipped: { rate: 11.98, label: "Florida tipped cash wage", since: "2026-09-30" },
  source: "https://www.lowndes-law.com/newsroom/insights/floridas-minimum-wage-reaches-15-00-on-september-30-2026",
};

const DISNEY_SHEET = "https://disneyexperiences.com/app/uploads/sites/2/2026/10/2026_WaltDisneyWorld_Employment_Experience_Fact_Sheet_OCT.pdf";

const ROWS = [
  // Walt Disney World
  ["Walt Disney World", "Equity performers (contract minimums, all levels)", "performer", 21.3, 23, "$21.30 to $23.00 (Equity minimums)", "reported", "2026-12-03", false, "From Actors' Equity's own undated comparison chart. It doesn't say which level gets which rate. Leads and coach/captains get $5.75/hr more; stunts $17.50 more per show.", "https://cdn.actorsequity.org/pages/magic/magic-united-disney-equity-difference-chart.pdf"],
  ["Walt Disney World", "Ride and Show Technician", "skilled", 33.4, 33.4, "$33.40", "official", "2026-10-01", false, "", DISNEY_SHEET],
  ["Walt Disney World", "Electrician", "skilled", 29.59, 29.59, "$29.59", "official", "2026-10-01", false, "", DISNEY_SHEET],
  ["Walt Disney World", "Culinary", "food", 24, 24, "$24.00", "official", "2026-10-01", false, "", DISNEY_SHEET],
  ["Walt Disney World", "Housekeeping", "frontline", 24, 24, "$24.00", "official", "2026-10-01", false, "", DISNEY_SHEET],
  ["Walt Disney World", "Security", "frontline", 23, 23, "$23.00", "official", "2026-10-01", false, "", DISNEY_SHEET],
  ["Walt Disney World", "Guest Relations", "frontline", 22.1, 22.1, "$22.10", "official", "2026-10-01", false, "", DISNEY_SHEET],
  ["Walt Disney World", "Attractions", "frontline", 20, 20, "$20.00", "official", "2026-10-01", false, "", DISNEY_SHEET],
  ["Walt Disney World", "Merchandise", "frontline", 20, 20, "$20.00", "official", "2026-10-01", false, "", DISNEY_SHEET],
  ["Walt Disney World", "Disney College Program", "frontline", 18, 18, "$18.00", "official", "2026-12-02", false, "Participants pay a program fee and housing costs.", "https://www.disneycareers.com/en/job/%E5%A5%A7%E8%98%AD%E5%A4%9A/disney-college-program/391/90787407600"],

  // Gaylord Palms (Marriott)
  ["Gaylord Palms (Marriott)", "ICE! Musician Performer", "performer", 25, 25, "$25.00", "official", "2026-12-02", true, "Part time, tip eligible.", "https://careers.marriott.com/ice-christmas-seasonal-musician-performer/job/26549F639EAED45B13C1F648C8409B7D"],
  ["Gaylord Palms (Marriott)", "ICE! Mainstage Actor", "performer", 22.25, 22.25, "$22.25", "official", "2026-12-02", true, "Part time, tip eligible.", "https://careers.marriott.com/ice-christmas-seasonal-mainstage-actor/job/C0A643691AAF7FB39631C3C794AF9256"],
  ["Gaylord Palms (Marriott)", "ICE! Costumed Character Performer", "performer", 19.5, 19.5, "$19.50", "official", "2026-12-02", true, "CPR and First Aid certification required.", "https://careers.marriott.com/ice-christmas-seasonal-costumed-character-performer/job/FA72DB05FDF013C252D9EB9A7D95423F"],
  ["Gaylord Palms (Marriott)", "ICE! Character Escort", "performer", 19, 19, "$19.00", "board", "2026-12-02", true, "Seen on a job board; not yet on Marriott's site.", "https://www.indeed.com/q-performer-l-universal-orlando-resort,-fl-jobs.html"],
  ["Gaylord Palms (Marriott)", "Housekeeper or Room Attendant", "frontline", 23, 23, "$23.00", "official", "2026-12-02", false, "", "https://careers.marriott.com/brands/gaylord-hotels/jobs/page/11"],
  ["Gaylord Palms (Marriott)", "Bartender (MOOR Restaurant), tipped", "food", 11.48, 11.48, "$11.48 plus tips", "outdated", "2026-12-02", false, "Below the $11.98 tipped minimum in effect since Sept 30, 2026; likely posted before the increase.", "https://careers.marriott.com/brands/gaylord-hotels/jobs/page/2"],

  // Kennedy Space Center (Delaware North)
  ["Kennedy Space Center (Delaware North)", "Edutainer", "performer", 24.88, 24.88, "$24.88", "official", "2026-12-02", false, "Education and presentation role; 4-week paid training.", "https://careers.delawarenorth.com/job/22511769"],
  ["Kennedy Space Center (Delaware North)", "Commentator Tour Escort", "performer", 19.11, 19.11, "$19.11", "official", "2026-12-02", false, "Drives tour buses with live commentary. Florida Class B CDL with passenger endorsement required.", "https://careers.delawarenorth.com/job/21421030/commentator-tour-escort-kennedy-space-center-merritt-island-fl"],
  ["Kennedy Space Center (Delaware North)", "Cook Crew Member", "food", 16.23, 16.23, "$16.23", "board", "2026-08-04", false, "", "https://www.hcareers.com/jobs/4358941-cook-crew-member"],

  // Busch Gardens Tampa
  ["Busch Gardens Tampa", "Scare Actor (Howl-O-Scream)", "performer", 15, 15.5, "$15.00 first year, $15.50 returning", "board", "2026-09-01", true, "2026 season. Plus $1/hr after 6 PM on event nights.", "https://www.mediabistro.com/jobs/3542518421-seasonal-scare-actor"],
  ["Busch Gardens Tampa", "Senior Cook", "food", 17.25, 17.25, "$17.25 plus tip pool", "board", "2026-12-02", false, "", "https://www.ihire.com/jobs/view/512159992"],
  ["Busch Gardens Tampa", "Tram Driver", "frontline", 17, 17, "$17.00", "aggregator", "2026-12-02", false, "", "https://www.ziprecruiter.com/Jobs/Busch-Garden"],

  // Crayola Experience
  ["Crayola Experience", "Entertainment Team Member", "performer", 16.5, 16.5, "$16.50", "board", "2026-12-02", false, "Pay marked as provided by the employer. Part time.", "https://www.snagajob.com/jobs/1215737572"],
  ["Crayola Experience", "Safety and EMT", "skilled", 17.5, 17.5, "$17.50", "board", "2025-02-22", false, "Older posting; confirm before relying on it.", "https://diversityjobs.com/career/10887013/Safety-Emt-Florida-Orlando"],
  ["Crayola Experience", "Custodial Team Member", "frontline", 15, 15, "$15.00", "board", "2026-06-13", false, "", "https://www.career.com/job/crayola-experience/assistant-manager-revenue-crayola-experience/j202606121519139307027"],

  // Gatorland
  ["Gatorland", "Gator Spot Entertainer", "performer", 14, 14, "$14.00", "outdated", "2026-04-01", false, "Posted April 2026, before the Sept 30 increase. The rate now has to be at least $15.", "https://www.mediabistro.com/jobs/3540030306-gator-spot-entertainer-part-time"],
  ["Gatorland", "Facilities Worker", "frontline", 15, 15, "$15.00", "board", "2026-04-01", false, "", "https://www.career.com/job/godwins-gatorland-inc/gator-spot-entertainer-part-time/j202407211931306197437"],

  // LEGOLAND Florida
  ["LEGOLAND Florida", "Landscape Specialist", "skilled", 17, 17, "$17.00", "official", "2026-12-02", false, "", "https://hourlycareers-na-merlinentertainments.icims.com/jobs/12585/landscape-specialist/job"],
  ["LEGOLAND Florida", "Lifeguard", "frontline", 15, 15, "$15.00", "official", "2026-12-02", true, "", "https://careers-na-merlinentertainments.icims.com/jobs/12031/lifeguard/job"],
  ["LEGOLAND Florida", "Careers page \"pay rates starting at\"", "frontline", 13.5, 13.5, "$13.50 (page out of date)", "outdated", "2026-12-02", false, "Below the current $15 minimum, so the page is out of date.", "https://www.legoland.com/florida/our-company/jobs/"],

  // Fun Spot America
  ["Fun Spot America", "Ride Mechanic", "skilled", 18, 24, "$18.00 to $24.00", "board", "2026-12-02", false, "", "https://www.ziprecruiter.com/Jobs/Fun-Spot/2"],
  ["Fun Spot America", "Rides, Arcade, and Food and Beverage Attendant", "frontline", 14, 16, "$14.00 to $16.00", "official", "2026-12-02", false, "The bottom of the posted range is below the $15 minimum; the range likely predates Sept 30, 2026.", "https://recruiting.paylocity.com/Recruiting/Jobs/Details/4110838"],
  ["Fun Spot America", "Careers page base rate", "frontline", 14, 14, "$14.00 (page out of date)", "outdated", "2026-12-02", false, "Below the current $15 minimum.", "https://fun-spot.com/about/careers/"],

  // Pirates Dinner Adventure
  ["Pirates Dinner Adventure", "Stage Technician", "skilled", 17, 19.5, "$17.00 to $19.50", "aggregator", "2026-12-02", false, "Posting date unclear.", "https://employers.simplyhired.com/job/2dYUkhC-HH2TQOkik8JIKxOJE_Dl-9hZBDRzSuLSnbQ2qqesm0tNgA"],

  // Medieval Times
  ["Medieval Times", "Cashier", "frontline", 18.71, 18.71, "$18.71", "aggregator", "2026-12-02", false, "Posting date unclear.", "https://oysterlink.com/job-posting/cashier-498180"],

  // WonderWorks
  ["WonderWorks", "Admissions and Reservation Attendant", "frontline", 17, 17, "$17.00", "aggregator", "2026-12-02", false, "Full time.", "https://www.sonara.ai/job-details/admissions-at-wonderworks-4fc2f858-9a4e-3617-4a03-2b4fdfa714a1"],
  ["WonderWorks", "Dinner Show Server, tipped", "food", 11.5, 11.5, "$11.50 plus tips", "outdated", "2025-03-06", false, "Below the $11.98 tipped minimum now in effect.", "https://career.com/job/wonderworks/dinner-show-server-part-time-11-50-hr-tips/j202308200245547067305"],

  // Universal Orlando
  ["Universal Orlando", "Base starting wage (all hourly roles)", "frontline", 18.5, 18.5, "$18.50 (reported)", "reported", "2025-09-17", false, "Reported by WDWNT, citing a source, effective Sept 17, 2025. Universal has not published it.", "https://wdwnt.com/2025/07/universal-orlando-wage-increasing-for-team-members"],

  // SeaWorld Orlando
  ["SeaWorld Orlando", "Base starting wage", "frontline", 11, 11, "Not published (last announced $11.00, Dec 2018)", "outdated", "2018-12-05", false, "No current official rate found. The last announced rate is below today's legal minimum.", "https://www.fox35orlando.com/news/seaworld-raising-starting-pay-at-orlando-theme-parks"],
];

export const ROLES = ROWS.map(([company, role, category, low, high, display, status, asOf, seasonal, note, source]) => ({
  company, role, category, low, high, display, status, asOf, seasonal, note, source,
}));

// The same ICE! show at other Gaylord resorts (official Marriott postings, 2026 season).
export const COMPARE = {
  title: "Same show, different resort",
  blurb: "Seasonal ICE! actor pay at three Gaylord resorts, from Marriott's own 2026 postings.",
  rows: [
    { place: "Gaylord National (Maryland)", role: "Mainstage Actor", rate: 27.0 },
    { place: "Gaylord Rockies (Colorado)", role: "Seasonal actors", rate: 26.28 },
    { place: "Gaylord Palms (Kissimmee)", role: "Mainstage Actor", rate: 22.25, here: true },
  ],
};

// Companies whose performer or base rates aren't public yet.
export const WAITING = [
  { company: "Universal Orlando", what: "Base rate last reported at $18.50 (2025). Performer rates by level (actor, character, escort) aren't public." },
  { company: "Walt Disney World", what: "Equity performer minimums last reported at $21.30 to $23.00. Rates by level (character, face character, parade, escort) aren't public." },
  { company: "SeaWorld Orlando", what: "No current rate published. The last announced base rate was $11.00, in 2018." },
  { company: "Medieval Times", what: "Performer rates aren't published." },
  { company: "Pirates Dinner Adventure", what: "Performer rates aren't published." },
  { company: "WonderWorks", what: "Outta Control Magic Dinner Show performer rates aren't published." },
];

export const NOT_LISTED = [
  "Sleuths Mystery Dinner Theatre closed in October 2025.",
  "ICON Park has no posting of its own; only a tenant kiosk was found.",
];

// Performer levels at the two biggest employers. Neither company publishes a rate per level, so each
// level shows "Not published" until a rate is reported or the company answers our pay request.
// To add a rate to a level: { name, rate: "$00.00", status: "reported" | "statement" | "official" }.
export const LEVELS = [
  {
    company: "Walt Disney World",
    floor: { label: "Equity performer minimums, all levels", value: "$21.30–$23.00", status: "reported" },
    levels: [
      { name: "Character Performer (fur)" },
      { name: "Character Look-Alike (face)" },
      { name: "Character Attendant (escort)" },
      { name: "Parade and Atmosphere Performer" },
      { name: "Actor and Singer" },
      { name: "Dancer" },
      { name: "Stunt Performer", extra: "+$17.50 per show (Equity)" },
      { name: "Lead or Coach/Captain", extra: "+$5.75/hr (Equity)" },
    ],
  },
  {
    company: "Universal Orlando",
    floor: { label: "Base starting wage, all hourly roles", value: "$18.50", status: "reported" },
    levels: [
      { name: "Actor/Host" },
      { name: "Actor/Dancer" },
      { name: "Actor/Character" },
      { name: "Character Look-Alike (face)" },
      { name: "Character Escort" },
      { name: "Vocalist" },
      { name: "Scare Actor (Halloween Horror Nights)" },
    ],
  },
];

// Third-party companies that staff entertainment at the parks and resorts. Pay isn't published for any of
// them yet; each is on the list for a pay statement request. Add { rate: "$00.00", status } when one answers.
export const THIRD_PARTY = {
  blurb: "Not every park performer works for the park. These Orlando companies hire performers for park, resort and event work, and their pay is set by them, not the park. Universal's stunt performers all come through a third-party company.",
  companies: [
    { name: "Action Horizons", what: "Stunt performers", link: "https://actionhorizons.com", linkText: "Website" },
    { name: "Entertainment Central Productions", what: "Park and event entertainment", link: "https://www.entertainmentcentralproductions.com", linkText: "Website" },
    { name: "Hawkmoon Entertainment", what: "Park, event and immersive entertainment", link: "https://hawkmoonimmersive.com", linkText: "Website" },
    { name: "Penguin Entertainment", what: "Park and event entertainment", link: "https://www.penguinshows.com/", linkText: "Website" },
    { name: "Villa Entertainment", what: "Park and event entertainment" },
    { name: "Seasons Entertainment", what: "Park and event entertainment" },
    { name: "Odd-o-Ts' Entertainment", what: "Specialty acts, living statues, immersive", link: "https://www.oddots.com/", linkText: "Website" },
    { name: "Metropolis Productions", what: "Park and event entertainment", link: "https://www.metropolis-productions.com/talent-inquiry-form", linkText: "Talent inquiry form" },
    { name: "T. Skorman Productions", what: "Park and event entertainment", link: "https://www.facebook.com/TSkorman/", linkText: "Facebook page" },
  ],
};
