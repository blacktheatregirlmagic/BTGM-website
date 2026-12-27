// Talent agency index, for /members/agencies (members only).
// Researched by BTGM from each agency's own website and public articles, checked Dec 21, 2026. No agency
// was contacted, and a listing is not an endorsement.
//
// Rules for this list (Mandi Jo asked what can be included; keep to these when adding or updating):
//   - Facts in our own words, each with a source. Leave a field out when no source supports it.
//   - No copied bios, rosters, headshots, logos or personal contact details, and nothing from paid
//     databases (IMDbPro). Send members to the agency's own submission page rather than printing an address.
//   - `credits` is work the agency publicly claims, never "casting partners": nobody publishes those.
//   - `clients` needs two public sources: one that the agency represents her, one for how she publicly
//     describes herself or is described in the press. Never guess race or gender from a name or a photo.
//   - Black-owned only when the agency or a reliable public source says so.
//
// HELD, not listed:
//   Lock Talent (Orlando): its website did not load.
//   Level Talent Group (Tampa): its home page carries unrelated casino and betting text, which can mean the
//     site has been tampered with. Do not send members there until it is clean.
//   TCA Mgmt (Tracy Christian) and The Jackson Agency (Tiauna Jackson), both Black women: press coverage
//     but no official website found, so no way to say how to submit. Press client lists are out of date.
//   KMR Talent: its page did not say how to submit or whether it works in theatre.
//   The Paradym Group (Winter Garden) is left out: it is event staffing, not representation.
//
// Entry: { name, market, offices, since?, theatre, union?, blackOwned?, status, submit, submitLink?, credits?, clients?, note?, sources }
//   market   where she would look for it; one of MARKETS
//   theatre  true only when a source says the agency works in theatre
//   status   "open" (takes submissions), "referral", "closed", or "ask" (its site doesn't say how)

export const CHECKED = "2026-12-21";

export const MARKETS = ["Florida", "Atlanta", "New York", "Chicago"];

export const AGENCIES = [
  // ---- Florida ----
  {
    name: "Central Florida Talent", market: "Florida", offices: "Orlando", since: "Founded in 1994", theatre: false,
    union: "SAG-AFTRA franchised. Also represents non-union talent.",
    status: "open", submit: "Online form. A headshot and a full-body photo are required. Resume and reel are optional.",
    submitLink: "https://cftalent.com/submit",
    credits: "The agency says it placed talent on Stranger Things, NYAD, Red One and American Sports Story.",
    sources: [["About", "https://cftalent.com/about"], ["Work", "https://cftalent.com/work"]],
  },
  {
    name: "BMG Talent", market: "Florida", offices: "Orlando, Miami, Atlanta, Chicago, Los Angeles, New York", since: "Talent group founded in 2006", theatre: true,
    union: "SAG-AFTRA franchised",
    status: "open", submit: "Online form. One photo is required. More photos and a resume are optional.",
    submitLink: "https://bmgtalent.com/join",
    sources: [["About", "https://bmgtalent.com/about"], ["Website", "https://bmgtalent.com/"]],
  },
  {
    name: "The Diamond Agency", market: "Florida", offices: "Orlando", since: "Founded in July 1998", theatre: false,
    union: "Lists SAG/AFTRA",
    status: "open", submit: "By email. Actors send a headshot, resume, a reel or recent monologue, and an introduction video under 60 seconds. You may resubmit every six months.",
    submitLink: "https://thediamondagency.com/become-a-model/",
    note: "The email address shown on its page and the one the link opens are different. Confirm the right one before you send.",
    sources: [["About", "https://thediamondagency.com/about/"], ["How to become talent", "https://thediamondagency.com/become-a-model/"]],
  },
  {
    name: "Slate Model & Talent Agency", market: "Florida", offices: "Orlando", since: "Says over 30 years in business", theatre: false,
    union: "SAG franchised, as its site words it",
    status: "open", submit: "Online application.",
    submitLink: "https://slatemodelandtgalent.syngency.com/apply",
    sources: [["Website", "https://www.slatemodels.com/"]],
  },
  {
    name: "22Talent", market: "Florida", offices: "Orlando, Atlanta", theatre: false,
    status: "referral", submit: "By referral only right now. If you have a referral: headshot, resume and video. It won't review a submission without video.",
    submitLink: "https://22talent.com/submit",
    sources: [["Website", "https://22talent.com/"], ["Submit page", "https://22talent.com/submit"]],
  },
  {
    name: "ABN Talent Agency", market: "Florida", offices: "Orlando", since: "Says over 30 years in business", theatre: false,
    union: "SAG/AFTRA franchised",
    status: "ask", submit: "Its site asks new talent to call.",
    submitLink: "https://abntalentagency.com/",
    note: "We couldn't tell how recent the page we read was. Confirm these details with the agency.",
    sources: [["Website", "https://abntalentagency.com/"]],
  },

  // ---- Atlanta ----
  {
    name: "Gill Talent Group", market: "Atlanta", offices: "Atlanta area, Chicago", theatre: false, blackOwned: true,
    union: "Union-franchised (its site doesn't name the union)",
    status: "open", submit: "By email: headshot, resume and reel. Put the city you're submitting to in the subject line.",
    submitLink: "https://www.gilltalent.com/submit",
    sources: [["Website", "https://www.gilltalent.com"], ["Founder", "https://www.gilltalent.com/blm"], ["Submit page", "https://www.gilltalent.com/submit"]],
  },
  {
    name: "Hayes Talent Agency", market: "Atlanta", offices: "Atlanta, Chicago, Los Angeles", theatre: true,
    status: "open", submit: "By email, for professional actors with a headshot and resume.",
    submitLink: "https://hayestalent.com/index.php/submission/",
    sources: [["Team", "https://hayestalent.com/index.php/meet-your-team/"], ["Website", "https://hayestalent.com/"]],
  },
  {
    name: "Houghton Talent", market: "Atlanta", offices: "Atlanta area", since: "Opened in 1990", theatre: false,
    status: "open", submit: "By email, reviewed twice a year: the first two weeks of January and the first two weeks of June. No more than two photos, labeled with your name.",
    submitLink: "https://houghtontalent.com/submissions",
    sources: [["About", "https://houghtontalent.com/about"], ["Submissions", "https://houghtontalent.com/submissions"]],
  },
  {
    name: "J Pervis Talent Agency", market: "Atlanta", offices: "Atlanta area, Los Angeles", since: "Says over 15 years in business", theatre: true,
    union: "Lists AFTRA",
    status: "referral", submit: "TV, film and Broadway: industry referrals only. Voice over: open by email, with a 60-second MP3 demo and a resume.",
    submitLink: "https://jpervistalent.com/submissions",
    sources: [["About", "https://jpervistalent.com/about"], ["Submissions", "https://jpervistalent.com/submissions"]],
  },

  // ---- New York ----
  {
    name: "Bret Adams, Ltd.", market: "New York", offices: "New York", since: "Opened in 1970", theatre: true,
    status: "ask", submit: "Its site has a contact form but doesn't say whether it takes submissions.",
    submitLink: "https://www.bretadamsltd.net/content/contact/",
    clients: [
      { name: "Nataki Garrett", what: "Director. First woman of color to lead the Oregon Shakespeare Festival.", rep: "https://www.bretadamsltd.net/content/client/", about: "https://thegrio.com/2022/07/20/black-woman-garrett-makes-history-artistic-director-oregon-shakespeare-festival" },
      { name: "Kirsten Greenidge", what: "Playwright. Won a 2012 Obie Award for Milk Like Sugar.", rep: "https://www.bretadamsltd.net/content/client/", about: "https://www.arts.gov/stories/podcast/kirsten-greenidge" },
    ],
    sources: [["Client list", "https://www.bretadamsltd.net/content/client/"], ["Playbill on its founding", "https://playbill.com/article/bret-adams-longtime-talent-agent-and-advocate-for-new-voices-dead-at-76-com-133991"]],
  },
  {
    name: "DGRW", market: "New York", offices: "New York", since: "Established in 1988", theatre: true,
    status: "closed", submit: "Not accepting submissions right now. Check its contact page for changes.",
    submitLink: "https://www.dgrwinc.com/contact",
    credits: "Recent client news on its site includes the Wicked national tour, the Public Theater, Paper Mill Playhouse and Berkeley Rep.",
    clients: [
      { name: "Janet Hubert", what: "Actor and dancer. Original Broadway cast of Cats, and the first Aunt Viv on The Fresh Prince of Bel-Air.", rep: "https://www.dgrwinc.com", about: "https://atlantablackstar.com/2022/02/16/they-wanted-a-whole-different-look-than-what-was-me-janet-hubert-reveals-how-she-convinced-fresh-prince-of-bel-air-production-that-she-was-aunt-viv/" },
    ],
    sources: [["About", "https://www.dgrwinc.com/about"], ["Client news", "https://www.dgrwinc.com"]],
  },
  {
    name: "Avalon Artists Group", market: "New York", offices: "New York, Los Angeles", since: "Established in 2005", theatre: true,
    status: "open", submit: "By email or mail to the office for your region. Headshot as a JPEG, resume as a PDF, reel links and a short bio. Its page gives the subject line to use. The New York stage department is called Legit.",
    submitLink: "https://avalonartists.com/submissions/",
    sources: [["Website", "https://avalonartists.com/"], ["Submissions", "https://avalonartists.com/submissions/"]],
  },
  {
    name: "Bloc", market: "New York", offices: "New York, Los Angeles, Atlanta, Toronto, Vancouver, London", theatre: true,
    status: "open", submit: "Online form only. Choose commercial, theatrical/musical theatre or dance, and include a reel for each one you pick.",
    submitLink: "https://www.blocagency.com/nyc/submissions",
    sources: [["New York office", "https://www.blocagency.com/nyc"], ["Website", "https://www.blocagency.com/"]],
  },
  {
    name: "DDO Artists Agency", market: "New York", offices: "New York, Atlanta, Chicago, Los Angeles", theatre: true,
    status: "open", submit: "By email to the city you're in. New York asks for a headshot, resume, a self-tape or reel, and a musical theatre or dance tape. Each city has its own page and requirements.",
    submitLink: "https://www.ddoagency.com/newyork",
    sources: [["New York", "https://www.ddoagency.com/newyork"], ["Atlanta", "https://www.ddoagency.com/atlanta"]],
  },
  {
    name: "CESD Talent Agency", market: "New York", offices: "New York, Los Angeles", since: "Traces its start to an agency founded about 60 years ago", theatre: false,
    status: "open", submit: "By email. Say whether you're submitting to New York or Los Angeles. Attach one or two photos and your resume. For voice over, send a link to your demo, not a file.",
    submitLink: "https://cesdtalent.com/news-2/",
    sources: [["About", "https://cesdtalent.com/about/"], ["FAQ", "https://cesdtalent.com/news-2/"]],
  },
  {
    name: "Ann Steele Agency", market: "New York", offices: "New York", since: "Says over 20 years in business", theatre: true,
    status: "ask", submit: "Its site doesn't say how to submit.",
    submitLink: "https://www.annsteeleagency.com/the-agency",
    credits: "The agency says its clients have worked in The Lion King, Motown, Porgy and Bess, The Book of Mormon and Wicked, among others.",
    sources: [["The agency", "https://www.annsteeleagency.com/the-agency"]],
  },
  {
    name: "BRS/Gage Talent Agency", market: "New York", offices: "New York, Los Angeles", theatre: true,
    status: "ask", submit: "Its site gives contact details but doesn't say how to submit.",
    submitLink: "https://www.brsgage.com/",
    sources: [["Website", "https://www.brsgage.com/"]],
  },
  {
    name: "Buchwald", market: "New York", offices: "New York, Los Angeles", since: "Founded in 1977", theatre: true,
    status: "closed", submit: "Does not accept unsolicited submissions of any kind.",
    submitLink: "https://www.buchwald.com",
    sources: [["Website", "https://www.buchwald.com"]],
  },
  {
    name: "Clear Talent Group", market: "New York", offices: "New York, Los Angeles", since: "Established in 2003", theatre: true,
    status: "ask", submit: "The pages we read don't say how to submit.",
    submitLink: "https://www.cleartalentgroup.com/ny",
    sources: [["Website", "https://www.cleartalentgroup.com/home"], ["New York", "https://www.cleartalentgroup.com/ny"]],
  },
  {
    name: "Nicolosi & Co.", market: "New York", offices: "New York", since: "Founded in 2002", theatre: true,
    status: "ask", submit: "Its site gives contact details but doesn't say how to submit.",
    submitLink: "https://nicolosi-co.com/contact/",
    sources: [["Website", "https://nicolosi-co.com"]],
  },

  // ---- Chicago ----
  {
    name: "Gray Talent Group", market: "Chicago", offices: "Chicago, New York, Los Angeles", since: "Established in 2008, according to Backstage", theatre: true,
    status: "open", submit: "Online or by mail. Online needs PDFs and a link to an audition video of 2 minutes or less: a short introduction, a 1-minute contemporary monologue and, for musical theatre, 16 bars sung a cappella.",
    submitLink: "https://graytalentgroup.com/submission/",
    sources: [["Submission page", "https://graytalentgroup.com/submission/"], ["Team", "https://graytalentgroup.com/about-us/"], ["Backstage", "https://www.backstage.com/magazine/article/chicago-talent-agencies-75718/"]],
  },
  {
    name: "Stewart Talent", market: "Chicago", offices: "Chicago, Atlanta, New York, Los Angeles", since: "Founded in 1984", theatre: true,
    union: "SAG-AFTRA and Equity, according to Backstage",
    status: "open", submit: "Chicago takes a picture, resume and reel by mail or email. Atlanta takes email only, 18 and over, full-time Southeast residents only.",
    submitLink: "https://stewarttalent.com/scouting",
    sources: [["About", "https://stewarttalent.com/site/about"], ["Scouting", "https://stewarttalent.com/scouting"], ["Backstage", "https://www.backstage.com/resources/detail/agent/stewart-talent-75554/"]],
  },
  {
    name: "Shirley Hamilton Talent", market: "Chicago", offices: "Chicago", since: "Working since 1962", theatre: true,
    union: "SAG-AFTRA and Equity franchised",
    status: "ask", submit: "The page we read doesn't say how to submit.",
    submitLink: "https://www.shirleyhamiltontalent.com/",
    note: "We couldn't tell how recent the page we read was. Confirm these details with the agency.",
    sources: [["Website", "https://www.shirleyhamiltontalent.com/"]],
  },
];
