// Black salons by city, for /members/salons (members only).
// Source: Muse research brief "BTGM — Black Salons by City: Researched Candidates", checked Dec 6, 2026
// (Notion Muse Queue MQ-170). These are researched candidates, NOT member recommendations: no member is
// known to have used them and no salon was contacted. Ratings are as the named source showed them.
//
// HELD, not listed, until Mandi Jo confirms ownership (the brief could not source Black ownership):
//   Hair In Motion of New York (Orlando), Texture Salon (Atlanta), Bounc'n & Behaving (Philadelphia),
//   Salvaged Roots (Boston), Tiffany Clarise Salon Studio (Fort Worth).
//
// Entry: { name, area, services, signal, link, note? }  `note` is a member-facing caution.

export const CHECKED = "2026-12-06";

export const CITIES = [
  { city: "Orlando, FL", salons: [
    { name: "JUVE' Hair Salon", area: "South Orlando, 8803 Futures Dr, Suite 3", services: "Natural hair, silk press, sew-ins, extensions", signal: "4.6 stars, 126 reviews (Birdeye)", link: "https://reviews.birdeye.com/juve-hair-salon-168129588015688" },
    { name: "Tamidley Hair Artistrys", area: "S. Orange Blossom Trail near Millenia, 4716 S OBT, Suite D", services: "Silk press, braids (Fulani and more)", signal: "4.9 stars, 104 reviews (Booksy)", link: "https://booksy.net/en-us/139453_tamidley-hair-artistrys-llc_hair-salon_134763_orlando" },
  ] },
  { city: "Tampa, FL", salons: [
    { name: "Chic Beauty Collective", area: "North Tampa, 1412 E Fletcher Ave", services: "Natural styling, silk press, sew-in and wig installs, locs, braids", signal: "4.8 stars, 98 reviews (Birdeye)", link: "https://chicbeautytpa.com" },
    { name: "Salon Kym Belle", area: "Just north of downtown, 308 E M.L.K. Jr Blvd, Suite F", services: "Silk press, healthy natural hair care, extensions", signal: "4.9 stars, 34 reviews (Birdeye)", link: "http://salonkymbelle.com/" },
    { name: "Pretty Girls In Curls Beauty Studio", area: "North Tampa, 12421 N Florida Ave, Suite 117", services: "Natural hair, silk press, braiding, Deva cuts", signal: "4.8, 32 reviews (BestProsInTown)", link: "https://prettygirlsincurls.square.site/", note: "Another site shows 3.9 stars and an older address. Confirm before you book." },
  ] },
  { city: "Miami and Fort Lauderdale, FL", salons: [
    { name: "Silkpress Express", area: "Cutler Bay, 18901 SW 106th Ave, #A201 (also a Broward location)", services: "Silk press, natural hair care, sew-ins, microlinks, wig installs", signal: "4.8 stars, 446 reviews (SalonDiscover)", link: "http://www.silkpressexpress.com/" },
    { name: "Missy Hair Boutique", area: "Fort Lauderdale, 904 NW 9th Ave", services: "Wigs and installs, knotless braids, sew-ins", signal: "4.3 stars, 446 reviews (SalonDiscover)", link: "https://www.missyhairboutique.com/", note: "Mainly a wig store with install services. Reviews of wig quality are mixed." },
    { name: "The Kartel Hair & Nail Studio", area: "Plantation, 377 FL-7, #102", services: "Silk press, custom wigs, micro-links, tape-ins", signal: "5.0 stars, 13 reviews (Google)", link: "http://hairkartel.com/", note: "Few reviews so far." },
  ] },
  { city: "Atlanta, GA", salons: [
    { name: "Like The River Salon", area: "Westside, 1512 Howell Mill Rd", services: "Natural hair care, silk press", signal: "4.5 stars, 198 reviews (Birdeye)", link: "https://www.liketheriver.com/" },
    { name: "Too Groovy Hair Salon", area: "Midtown, 265 Ponce De Leon Ave NE, Suite E", services: "Natural hair, braids, press", signal: "3.9 stars, 535 reviews (Birdeye)", link: "http://toogroovy.net", note: "Listed for its long track record (since 2003). Its rating is the lowest on this list." },
  ] },
  { city: "New York, NY", salons: [
    { name: "THE WAY", area: "SoHo, 161 Lafayette St, 3rd Floor", services: "Natural styles, knotless braids, twists, silk press", signal: "5.0, 265 votes (Fresha)", link: "http://thewaynyc.net/" },
    { name: "Harlem Natural Hair Salon", area: "Sugar Hill, 751 St Nicholas Ave", services: "Natural hair, box and knotless braids, silk press", signal: "4.4 stars, 832 reviews (Google)", link: "https://harlemnaturalhairsalon.com/" },
    { name: "Hair Rules Studio", area: "Hell's Kitchen, 828 9th Ave, 3rd Floor", services: "Natural and textured hair, silk press, box braids, cornrows", signal: "4.6 stars, 272 reviews (Google)", link: "https://hairrules.com/" },
  ] },
  { city: "Chicago, IL", salons: [
    { name: "Huetiful Salon", area: "Hyde Park, 1614 E 53rd St", services: "Natural hair care, silk press", signal: "4.3 stars, 250 reviews (Google)", link: "http://www.huetifulsalon.com/" },
    { name: "EnvyMe Hair Studio", area: "Hyde Park, 1521 E 55th St", services: "Natural hair, braids and protective styles, silk press", signal: "4.2, 203 reviews (BestProsInTown)", link: "http://envymehairstudio.com/" },
    { name: "Glo On Braids & Natural Hairstyling", area: "Hyde Park, 5036 S Blackstone Ave", services: "Knotless braids, twists, cornrows, locs", signal: "4.9 stars, 1,064 reviews (Booksy)", link: "https://booksy.com/en-us/716096_glo-on-braids-natural-hairstyling_hair-salon_18229_chicago", note: "Google-based ratings are lower (4.1 stars, 109 reviews)." },
  ] },
  { city: "Los Angeles, CA", salons: [
    { name: "Taylor Rose Hair Studio", area: "West Hollywood", services: "Natural hair care, silk press, crochet braids", signal: "4.8 stars, 61 reviews (Booksy)", link: "https://booksy.com/es-us/715388_taylor-rose-hair-studio_hair-salon_134655_los-angeles" },
    { name: "LA Beauty Club", area: "South LA, 1245 S La Brea Ave", services: "Natural hair, silk press, knotless braids, lace front wigs", signal: "4.4 stars, 231 reviews (Google)", link: "http://www.labeautyclub.com/" },
  ] },
  { city: "Houston, TX", salons: [
    { name: "Salon Meyerland", area: "Westbury and Meyerland, Southwest Houston", services: "Natural hair care, silk press, braids and twists, locs", signal: "4.9 stars, 1,387 reviews (Google)", link: "https://www.salonmeyerland.com/" },
    { name: "Pressed Roots Houston", area: "Uptown, 5000 Westheimer Rd, Ste 118", services: "Silk press for textured hair", signal: "4.2 stars, 26 reviews (Yelp)", link: "https://www.yelp.com/biz/pressed-roots-houston" },
    { name: "Feminine Attractions", area: "Sharpstown, 7447 Harwin Dr, Ste 101", services: "Box, knotless and stitch braids, faux locs, twists, wigs", signal: "4.7 stars, 275 reviews (Google)", link: "https://feminineattractions.com/" },
  ] },
  { city: "Dallas and Fort Worth, TX", salons: [
    { name: "Pressed Roots Dallas", area: "Trinity Groves, 320 Singleton Blvd, Ste 160", services: "Silk press for highly textured hair", signal: "4.4 stars, 223 reviews (Yelp)", link: "https://www.yelp.com/biz/pressed-roots-dallas" },
  ] },
  { city: "Washington, DC", salons: [
    { name: "Thrive Hair Bar", area: "H Street NE, 528 H St NE", services: "Natural hair, silk press, cornrows and box braids on your own hair", signal: "4.8 stars, 162 reviews (Birdeye)", link: "https://www.thrivehairbar.com/services", note: "No added hair, extensions, chemical processes or color." },
    { name: "Studio Chique", area: "Brentwood, 2308 Rhode Island Ave NE", services: "Natural hair care, silk press, sew-ins, microlinks, tape-ins", signal: "4.3 stars, 387 reviews (LicensedToGlow)", link: "https://www.yelp.com/biz/studio-chique-washington-4" },
    { name: "Twist It Sista @ 329", area: "Edgewood, 329 Adams St NE", services: "Natural hair, knotless braids, cornrows, twists, locs", signal: "4.3 stars, 127 reviews (Google)", link: "http://twistit329.com/", note: "Recent Yelp reviews are mixed." },
  ] },
  { city: "Philadelphia, PA", salons: [
    { name: "Duafe Holistic Hair Care", area: "North Philadelphia, 3129 N 22nd St", services: "Natural and transitioning hair, locs, twists, braids, silk press", signal: "4.5 stars, 312 reviews", link: "http://duafehairsalon.com/" },
    { name: "La Pearl Beauty Emporium", area: "West Philadelphia, 3857 Lancaster Ave", services: "Healthy hair care, silk press, braids, wigs and weaves; trichologist on staff", signal: "4.6 stars, 165 reviews (Birdeye)", link: "https://lapearlbeauty.com/" },
  ] },
  { city: "Boston, MA", salons: [
    { name: "Styllistik", area: "Dorchester, 1831 Dorchester Ave", services: "Natural hair, protective styles, silk press", signal: "4.5 stars, 148 reviews (Google)", link: "http://www.styllistik.com/" },
    { name: "Boston Hairnista", area: "Dorchester, 1690 Dorchester Ave (also Canton)", services: "Silk press, knotless braids, locs, keratin", signal: "4.7 stars, 67 reviews (Birdeye)", link: "http://www.bostonhairnista.com/" },
    { name: "Salon Monét", area: "Back Bay, 168 Newbury St, 2nd Floor", services: "Natural hair, braids, extensions, silk press", signal: "4.2 stars, 149 reviews (Birdeye)", link: "https://hairsalonmonet.com" },
  ] },
  { city: "Seattle, WA", salons: [
    { name: "Good Hair Salon", area: "Central District, 1918 E Yesler Way", services: "Natural hair care, box and knotless braids, cornrows, silk press", signal: "4.4, 158 reviews (Google)", link: "https://www.goodhairsalon.com/" },
    { name: "Seattle African Braids", area: "Tukwila (Southcenter), 351 Strander Blvd", services: "Knotless and boho braids, cornrows, goddess locs, twists, silk press", signal: "4.4, 74 ratings (BestProsInTown)", link: "https://www.bestprosintown.com/wa/kent/seattleafricanbraids-/comments/", note: "Just outside Seattle proper." },
  ] },
  { city: "Portland, OR", salons: [
    { name: "Aphrodite Hair Design", area: "Northeast, 3517 NE Martin Luther King Jr Blvd", services: "Silk press, wig installs and custom wigs, natural hair", signal: "4.9 stars, 119 ratings (StyleSeat)", link: "https://aphroditehairdesign.com/" },
    { name: "Dean's Beauty Salon and Barber Shop", area: "Eliot, 215 NE Hancock St", services: "Natural hair care, braids, twists, locs, pressing", signal: "4.7 stars, 108 reviews (Google)", link: "http://www.deansbeautysalon.com/" },
    { name: "PAZ Hair Lounge", area: "NE Broadway, 2146 NE Broadway", services: "Box braids, silk press, natural and curly hair", signal: "4.9 stars, 64 reviews (Birdeye)", link: "http://pazhairlounge.com/" },
  ] },
  { city: "Denver, CO", salons: [
    { name: "Juliana Afro Hair", area: "Aurora, 2275 S Peoria St (inside Choppers Hair Salon)", services: "Natural and Afro-textured hair, silk press, sew-ins", signal: "4.9 stars, 30 reviews (Birdeye)", link: "https://julianaafrohairauroradenver.com/", note: "Doesn't do box braids or cornrows." },
    { name: "The QueenStyle Hair Braiding & Beauty Supply", area: "2874 Colorado Blvd", services: "Knotless, box and Fulani braids, cornrows, twists, natural hair, wigs", signal: "4.7 stars, 131 ratings (LocalityBiz)", link: "https://thequeenstylehair.com/" },
    { name: "Blessed Beauty Lounge", area: "Southeast Denver, 1220 S Parker Rd, Ste 200A", services: "Natural styles, braids, silk press, wig installs, sew-ins", signal: "4.6 stars, 145 reviews (Birdeye)", link: "https://blessedbeautylounge.com/" },
  ] },
  { city: "Minneapolis and St. Paul, MN", salons: [
    { name: "Glam Luxe Hair Studio", area: "Minneapolis, Uptown, 2659 Dupont Ave S", services: "Silk press, natural hair care, extensions", signal: "4.6 stars, 43 reviews (FindaLoco)", link: "https://www.glamluxehairstudio.com/" },
    { name: "The Curl District", area: "St. Paul, 674 Smith Ave S", services: "Natural and textured hair care, silk press, sew-ins", signal: "4.9 stars, 27 reviews (Google)", link: "https://thecurldistrict.com/" },
    { name: "Wyld Chyldz Hair Studio", area: "St. Paul, 872 Payne Ave", services: "Locs, retwists, starter locs, loc extensions, twists", signal: "4.7 stars, 311 reviews (Birdeye)", link: "http://www.wyldchyldz.com/" },
    { name: "Get Gorgeous Salon & Spa", area: "St. Paul, 878 Selby Ave", services: "Silk press, knotless braids, twists, invisible locs", signal: "4.6 stars, 158 reviews (Birdeye)", link: "https://gorgeoussalonmn.com/" },
  ] },
  { city: "Las Vegas, NV", salons: [
    { name: "Raw Remedies", area: "Downtown, 203 E Colorado Ave", services: "Natural hair care, braids, loc styles", signal: "4.8 stars, 596 reviews (Birdeye)", link: "http://rawremediesllc.com/" },
    { name: "Ego Tripp Salon", area: "North Las Vegas, 205 W Centennial Pkwy #100", services: "Natural hair styling, silk press", signal: "4.9 stars, 271 reviews (Booksy)", link: "https://booksy.com/en-us/692685_ego-tripp-salon_hair-salon_29257_north-las-vegas" },
  ] },
  { city: "Nashville, TN", salons: [
    { name: "Everything Natural Salon", area: "Donelson, 138 Donelson Pike A", services: "Natural hair, knotless and box braids, locs, silk press", signal: "4.8 stars, 53 reviews (Google)", link: "http://everythingnaturalsalon.com/" },
    { name: "Hair Avenue", area: "Antioch, 5306 Mt View Rd", services: "Natural hair, braids, silk press, wigs", signal: "5.0 stars, 46 reviews (Booksy)", link: "https://booksy.com/en-us/1174776_hair-avenue_massage_123099_nashville-davidson", note: "Google-based ratings are lower (4.1 stars, 9 reviews)." },
    { name: "K Taylor Hair Salon", area: "Dickerson Pike, 3049 Dickerson Pike #102", services: "Natural hair, silk press, custom wigs, extensions", signal: "4.8 stars, 125 reviews (Birdeye)", link: "http://www.ktaylorhair.com/" },
  ] },
  { city: "Charlotte, NC", salons: [
    { name: "Twelve12 Salon", area: "5716 Wyalong Dr H", services: "Natural hair, twist sets, silk press, wash and go", signal: "4.7 stars, 45 reviews", link: "https://www.12salonpro.com/" },
    { name: "Glam Headz Salon", area: "5708 N Sharon Amity Rd", services: "Natural and relaxed hair, silk press, Fulani and stitch braids, sew-ins", signal: "4.9, 375 reviews (Vagaro)", link: "http://www.glamheadz.com/" },
    { name: "Curl Cave", area: "1213 W Morehead St", services: "Curly cuts, hydration treatments, wash and go", signal: "4.8 stars, 137 reviews (Google)", link: "https://www.thecurlcave.com/", note: "Some listings show 1707 East 7th St instead. Confirm the address before you go." },
  ] },
];
