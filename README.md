# Black Theatre Girl Magic website

The published site lives in `site/`. Netlify publishes that folder every time this repository changes.

Pages are plain HTML, one file per page. Images are in `site/assets/`.

## Opportunity Board

`/opportunities` lists auditions, submissions and gigs. The posting form (with Why post with BTGM and the posting rules) is its own page, `/opportunities/post`; old links to `/opportunities#post` forward there. Postings live in the Notion database "BTGM Opportunity Board". The three small functions in `netlify/functions/` read and write it:

- `/api/opportunities` lists postings with Status "Approved" whose deadline has not passed
- `/api/opportunity-submit` saves a new posting as "Pending"
- `/api/opportunity-contact` returns "How to apply" and the link, for members only: a signed-in member, or anyone with the member code while `BTGM_MEMBER_CODE` is still set. Delete that variable in Netlify to retire the code

- `/api/opportunity-apply` is "Submit directly": for members only (same rule as above), it emails a member's name, links and note to the posting's casting contact, then counts the submission on the posting in Notion. No files are stored. It stays switched off until the two email variables below are set.

Netlify environment variables: `NOTION_TOKEN`, `NOTION_OPPORTUNITIES_DB`, `BTGM_MEMBER_CODE`.

For "Submit me" (optional): `RESEND_API_KEY` and `BTGM_FROM_EMAIL`, for example `Black Theatre Girl Magic <submissions@blacktheatregirlmagic.com>`.

Posting rules the board enforces: pay stated (see the pay policy on the page), union status with the agreement named, at least one field of work, at least one region (the `REGIONS` list in `opportunity-submit.mjs`, matching the "Region" property in Notion), and Commercial or Modeling work only from posters BTGM has ticked as Verified in Notion.

Corrections: every posting has a "Submit a correction" link, open to anyone. `/api/opportunity-correction` saves it on the posting in Notion ("Correction notes", "Open corrections") and changes nothing else. The team handles the queue on `/members/home` through `/api/member/corrections`. Set `BTGM_TEAM_EMAIL` in Netlify to also get an email for each correction.

Questions: a signed-in member can "Ask BTGM a question" on a posting (`/api/opportunity-question`). It waits privately in "Question notes". The team answers on `/members/home` (`/api/member/questions`); the question and answer are then saved in "Questions and answers" and shown on the posting without the member's name. There are no open comments.

The board itself (filters, posting cards, how to apply, Submit directly, questions, corrections, interest) is one script, `site/opportunities/board.js`, used by both `/opportunities` and the Opportunities tab of `/members/home`. Change it once and both update. Each page keeps its own copy of the board's styles.

### Who sees what

- **Anyone** sees a teaser of each live posting: title, company, type, field of work, union label, badges, deadline and whether it pays. This comes from `/api/opportunities`.
- **Members** (signed in, or using the shared code while it is still on) see everything else: pay amount, place, dates, description, what to send and answered questions. This comes from `/api/opportunities-full`.
- **The poster** gets a private link by email when she submits, and again when the posting goes live. The link opens `/opportunities/posting`, which shows where the posting stands and the posting as members see it, and lets her send a correction. The link works because of the "Poster key" saved on the posting in Notion. Clearing that field turns her link off.
- The "now live" email goes out once, the first time the board loads after the posting is Approved. Notion's "Live email sent" box records it. Tick that box by hand to stop an email; untick it to send one again. Preview copies of the site never send it.
- Postings BTGM adds straight into Notion have no poster key, so nobody is emailed.

## Member space

`/members` is where BTGM members sign in. There are no passwords: a member types her email and gets a one-time link.

- `/members` sign in, or ask to join
- `/members/confirm` the page a sign-in email opens
- `/members/home` the member space, in tabs: Opportunities (the full board, listed right in the tab), Resources, Invite, and for the BTGM team the Team tab

The member list lives in the Supabase project `btgm-members`, in one table, `members`. `supabase/schema.sql` creates it. The browser can never read that table. Only the functions in `netlify/functions/member-*.mjs` can, and they keep a member signed in with two cookies that page scripts cannot read.

`/membership` is the public page with who can join, how it works, what members get and the FAQ. It has no main menu link until Feb 1, 2027 (then add "Join"); Get Involved, Future Members and the sign-in page link to it.

How someone gets in:

- **Founding members** (from the original Facebook group) are added to the list as approved, then sign in with that email.
- **Invites**: each member can bring in three people, who are approved right away.
- **Requests**: anyone else asks to join and waits for the BTGM team. A request must give an Instagram, Facebook or Threads handle (`social_handle`). From Jan 1 through Mar 31, 2027 the form also shows "I was a member of the BTGM Facebook group" (`fb_group_name`), and the team can approve her as a Founding Member.

The team's review queue on `/members/home` offers: Approve, Approve as Founding Member (when she ticked the Facebook group box), Waiting to confirm (with a note: a message to her account or a Zoom call), Can't confirm (declines and sends the can't-confirm email now) and Decline, no email. The scheduled function `member-waiting-check` runs hourly and sends the can't-confirm email by itself once a request has been Waiting to confirm for 48 hours. Scheduled functions run only on the published site; use Run now in Netlify to run it by hand.

Labels: `source = 'founding'` shows "Founding Member" on her account. Tick `founding_leader` in the table for the former Facebook group admins and moderators: they show "Founding Leader" and get 10 invites instead of 3.

A member whose status is changed to `removed` in the table is locked out on her next click. Setting `is_team` to true on a member shows her the review queue.

Member activity (team only, on `/members/home`, from `/api/member/activity`): how many approved members have signed in at least once, how many never have, who visited during the last 7 days, and two lists: members who have never signed in (with whether a sign-in link was emailed to her, and a button to copy their emails for a Bcc nudge) and members who have, with each one's last visit and her Interested and I'm going taps. A visit is `last_seen_at`: member-verify sets it when she opens an emailed link, and `signedIn()` sets it when a return visit on a saved sign-in renews her session (about once an hour of use; a failed write never blocks her). Return visits count from the day that went live. Deploy previews use the same member list, so signing in or visiting on a preview counts too.

Netlify environment variables: `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, plus `RESEND_API_KEY` and `BTGM_FROM_EMAIL` for the emails.

### Texts (Twilio)

Added Dec 15, 2026. Run `supabase/texts.sql` once first. A member adds her US mobile number in the Texts card on her Profile tab: we text a code (Twilio Verify), she types it back and ticks the consent box, and the number is saved (`members.phone`, `phone_verified_at`, and her settings and consent record in `members.sms`). A checked number lets her sign in on `/members` with a texted code ("Text me a code instead"), which gives the same session as an emailed link.

With texts on, she can choose RSVP reminders, deadline reminders (the day before a posting she tapped Interested or RSVP'd to closes) and BTGM event news. The alert job (`community-alerts-run`) queues reminders at her daily alert time and sends waiting texts every 15 minutes. Texts wait out her quiet hours and pause, nobody gets more than 3 a day, anything that waited over 2 days is dropped, and a STOP reply turns her texts off. Superadmins send event texts from Text members on the Team tab, up to 2 a day; each send records who sent it in `text_blasts`, and every text is a row in `member_texts`.

Netlify environment variables: `TWILIO_ACCOUNT_SID`, `TWILIO_API_KEY_SID`, `TWILIO_API_KEY_SECRET` and `TWILIO_VERIFY_SID` switch on codes (adding a number and texted sign-in). `TWILIO_MESSAGING_SID` (the Messaging Service holding the BTGM number) switches on reminders and event texts; add it once US carrier registration is approved. Until then those screens stay hidden.

## Midnight Static playtests (BTGM co-produces)

Added Dec 15, 2026 as an unpublished draft. Run `supabase/midnight-static.sql` once first (after `texts.sql`).

- `/midnight-static/playtest?invite=CODE` is the invite-only sign-up for the closed playtests (Mon Feb 22 and Mon Mar 1, 7 PM at New Gen), 12 seats a night. A guest gives her name, email and mobile number, picks a night and ticks the texts consent box; we text a code (Twilio Verify) and her seat is held once she types it back. Guests are not BTGM members and live in their own table, `ms_guests`.
- The show then starts on her phone, as the script's 0.1 has it: one number, two voices. The house writes plainly; Marcel sends telegrams and never asks for a reply. Texts: welcome (on sign-up), Marcel's first telegram (a week before), the drink card (Thursday noon), the house note (night before, 6 PM), Marcel (day of, 2 PM), and the survey link (next morning, 10 AM). They go out between 9 AM and 9 PM Orlando time, from `ms-texts-run` every 15 minutes. The copy is in `SCRIPT` in `netlify/functions/_ms.mjs`.
- `/midnight-static/feedback?t=TOKEN` is the six-question survey; each guest's link is private to her. Questions are `SURVEY` in `_ms.mjs`, each tied to a playtest item on the v5 punch list.
- `/members/midnight-static` (BTGM team only) lists guests by night, which texts went out and who answered, with CSV downloads of the guest list and the answers.

Netlify environment variables: `MS_PLAYTEST_CODE` (the invite code; not set = sign-up closed), optional `MS_PLAYTEST_CAP` (default 12). Codes need the four Twilio Verify variables; the preshow texts also need `TWILIO_MESSAGING_SID`, which waits on US carrier registration. Until then a guest can still sign up and nothing is texted.

## Midnight Static post-show games and the gamemaker console

Added Dec 15, 2026 as an unpublished draft. Run `supabase/midnight-static-game.sql` once (after `midnight-static.sql`). Design: the Notion page "Midnight Static: Post-Show Mechanics".

- Every guest checks her phone (her "coat") at the door under a numbered claim ticket. She collects it in a wave, and the wave records her path: VIP release (Harry's cardholders), button wearers (gave Hendricks a name), storefront (Santos's carriers), last call. Logging the pickup sends that wave's "coat pocket" message, so it arrives while the phone is in her hand.
- `/members/gamemaker` (BTGM team): shows, door check-in, each coat check's current wave and pickups, the stage manager's Real / Lee / False tap, dossier results, guest overrides, the message queue (hold, release, send now, skip), message wording (edits saved in `ms_copy`; "Back to the approved draft" resets), relays (add one where you stand), and stats. Closing a show queues Harry's clipping (8 AM next day) and everyone's final message (7 PM next day); closing again rebuilds final messages that haven't gone out.
- `/midnight-static/receiver?s=SHOW_ID` is Conrad's receiver (the punch card's QR). The guest enters her claim ticket, then walks by bearing and signal strength (no map) to a relay, and holds for 8 seconds in range to bring it down. Relays stay down across shows; Conrad's letter carries the running count. The relay's position never leaves the server.
- Texts follow the same rules as the rest: only to guests who agreed to the show's texts, never after STOP, 9 AM to 11:30 PM Orlando time, at most 4 a day (`gm-run` every 5 minutes). Copy and timing live in `netlify/functions/_msgame.mjs`.
- The porter line (`/api/midnight-static/inbound`, Twilio's incoming-message webhook on the Messaging Service). After the show a carrier texts the codename on her dossier; the porter asks the dossier's document question, then the memory question. Both right = success, one = partial, none = failure (three wrong codenames from a storefront carrier = failure), and Santos's telegram follows after the delay. The memory answer counts at 8 words or more (Stats tab). The Porter tab shows each conversation and lets the team change a result or start a guest over; dossiers (codename, question, answers that count) are filled in there and stay off until complete. STOP marks a guest opted out; texts from anyone not at a live or recently closed show get no reply. Off until `TWILIO_AUTH_TOKEN` is set (every request must carry Twilio's signature); set `TWILIO_INBOUND_URL` too if Twilio calls a different address than the site sees.
- Picture telegrams: `python3 tools/render-telegrams.py` draws the state letter, Marcel's invitation, Conrad's letter (without the count, which stays in the words), Harry's clipping and Santos's three telegrams into `site/assets/midnight-static/` from the approved wording. A message carries its picture only while its wording is the approved draft; changing the wording in the console sends it as words alone. Santos's telegrams and the six dossiers' codenames and questions are filler for now (Dec 15): replace them in the console, then re-run the script for Santos's pictures. A designer's versions can replace these files (same names, 1080 px wide).
- A message whose words are still a `[DRAFT: ...]` placeholder is never sent: it waits as held until the team adds the wording and releases it.

## Future Members

`/future-members` describes the workshops, mentorship and audition coaching for school-aged students and holds the Netlify form `future-members` (the Future Members mailing list). A parent or guardian signs up for each student; the form collects the guardian's name and email, the student's first name, school level, city and region, interests and disciplines, and the guardian's consent. Student emails are never collected. Linked from the Programs page.

## The BTGM app (home screen icon)

`/app` is the one link to share for getting the BTGM app (`/install` and `/get-the-app` forward there). The page works out what device the visitor is on:

- **Android, and Chrome or Edge on a computer:** an "Install the BTGM app" button that opens the browser's own install prompt. One tap and a confirm.
- **iPhone and iPad:** Apple doesn't let a site install itself, so the page shows the three taps (Share, Add to Home Screen, Add).
- **Inside Instagram, Facebook, Threads and similar apps:** those can't install anything, so the page first tells her to open it in Safari or Chrome.
- **Already installed:** a "You're all set" note with a link to the member space.

`sw.js` is a tiny service worker the install button needs. It caches nothing. The icon and name come from `manifest.webmanifest`. The installed app opens to `/members` (member sign-in); `"id": "/"` keeps it the same app for anyone who installed it before that change.

## Future Members mailing list

`/future-members` has the guardian sign-up form (Netlify form `future-members`). Every accepted sign-up runs `netlify/functions/submission-created.mjs`, which adds the parent or guardian (name and email only) to the Sender group "Future Members (guardians)". Joining that group starts the "Welcome to Future Members" automation in Sender. Students are never added or emailed.

Netlify environment variable: `SENDER_API_TOKEN` (secret). Optional: `SENDER_FUTURE_MEMBERS_GROUP` to point at a different Sender group. If a guardian doesn't show up in Sender, check the function log for `submission-created` in Netlify.

## Referral form

`/refer` ("Who's your person?") collects member recommendations for the resource registry: voice teachers, audition coaches, therapists and money help. It is a Netlify form named `referral` with no menu link; the referral social post and the Founding Leader notes point to it. Submissions show in Netlify under Forms and email admin@ through the site-wide form notification. Before anyone is listed, BTGM sends them the courtesy email and the registry application.

## Orlando Entertainment Pay Guide

`/members/pay-guide` is the members-only pay guide: starting hourly pay at Central Florida theme parks and entertainment companies, drawn as charts (performer rates, the same ICE! role at three Gaylord resorts, every role by employer, where each number comes from, and companies that haven't published a rate). The page has no data of its own; it loads `/api/member/pay-guide`, which only answers signed-in members (or the shared code while it is on). The data is `netlify/functions/_pay-guide.mjs`, a snapshot of the Notion database "Orlando Starting Pay Rates" under BTGM Refresh. When a rate changes in Notion, change the same row there and update `UPDATED`. It is linked from Member resources on `/members/home`.

## Resource registry forms

- `/registry/apply` is the registry application: contacts apply for a listing, update theirs, or ask to be removed. It is a Netlify form named `registry-application` (no menu link; the courtesy emails link to it) and emails admin@ through the site-wide form notification. Every applicant confirms she takes no payment from BTGM and pays BTGM nothing. "How do you identify?" is optional free text and never blocks a listing.
- `/registry/report` is the confidential report form ("Had a bad experience with someone in our registry?"). It is deliberately not a Netlify form. `/api/registry-report` emails each report to `BTGM_SAFETY_EMAIL` and saves nothing anywhere: not in Netlify Forms, Supabase, Notion or the function log. Reports that tick a safety, harassment, sexual or upfront-payment box get "[SERIOUS]" in the subject. Change `BTGM_SAFETY_EMAIL` in Netlify when the board's private inbox exists.

## Member community: @mentions and Contact me

Brief section 14 (approved Dec 6, 2026). Members type @ and part of a name in a Feed post, comment or audition thread, then tap a member. The text is saved as `@[Name](member:<id>)`; `resolveMentions` in `netlify/functions/_community.mjs` checks every tag before saving (approved members who allow tagging only) and the tagged member gets a "mention" alert, which follows her "Replies and @mentions" setting. Members can switch off "Let members @mention me" in Profile (`profile.no_tags`). "Contact me" (`profile.contact`) holds up to 5 handles or links and a short note, starts as only me and the BTGM team, and never keeps an email address or phone number. There are no in-app DMs.

## Beta tester program: badges, progress bar, completion list

Brief section 7a ("Beta Phases and Incentives", approved Dec 6, 2026). The app checks every phase on its own; there is no self-reporting. `netlify/functions/_beta.mjs` holds the rules and is the only thing that writes `members.beta` (run `supabase/beta.sql` once to add that column).

- **Phase 1, Get in:** the app opens from the home screen while she is signed in (the member space tells `/api/member/beta` when it runs installed). Unlocks the **Beta Tester** badge.
- **Phase 2, Set up your profile:** photo, home region, fields of work and one more item (training, union, voice, dance, skills, reel or resume link), each saved with who can see it. Unlocks **2 extra invites** on top of her usual 3 (or 10 for Founding Leaders).
- **Phase 3, Be social:** one Feed post, one comment or answer in an audition thread, and the beta feedback form (`/beta-feedback`) sent while signed in. Unlocks the **Year Ten Pioneer** badge and an opt-in thank-you in the Feb 1 launch post.

Each phase's time is saved once and never cleared, so badges are permanent even if a post is later deleted. Her finish time is the latest of the three. Testers see a 1-2-3 bar at the top of Profile; badges show on her profile and under her name. The Team tab lists everyone who finished, in finish order, with the first 10 marked for the $10 gift cards, everyone marked for the merch drawing, and who said yes to a shout-out (with a button to copy those names). The BTGM Team account (admin@) is left out of everything; change `BETA_EXCLUDED` in `_beta.mjs` to change that.

## Feed edit, team member list and Instagram sync

From the Dec 7, 2026 brief "BTGM Member App: Feed and Team Tools". Run `supabase/team-tools.sql` once in the Supabase SQL editor. Until it runs, everything below still works, without the "Edited" label, the history lines and the Instagram sync.

- **Edit a post:** a member can edit her own post from its menu (`/api/community/feed` with `{ edit, body, link, media }`). Comments and reactions stay, the post shows "Edited", and only newly @mentioned members get an alert. The team can't edit a member's post. A post with an open report keeps a copy of what was reported (`community_reports.snapshot`), and the team's report queue shows it when the post has changed since.
- **Team member list:** its own team-only page, `/members/list` (`site/members/list.html`, `site/members/team.js`, data from `/api/team/members`), reached from the Members card in the Team tab. It opens on active members, with search and filters for the other statuses. Each name links to `/members/list?m=<id>`: her profile as the team sees it and her history: added and invited by, requests and decisions, guidelines, beta phases, hidden posts, reports on her content, and every remove, restore, pause and hide from the day the SQL runs (table `member_events`). Members never see this.
- **Remove and restore:** needs a reason. A removed member is signed out on her next tap, can't sign in or be re-invited, and leaves the network; her posts stay unless the team hides them. Nothing is emailed. Team accounts can't be removed. Only superadmins can remove or restore: Mandi Jo (the owner, `members.team_role = 'owner'`, set in the SQL) and the team members she names in the app. Only the owner can name or unname superadmins, and each change goes in that person's history.
- **Instagram to Feed:** `netlify/functions/instagram-sync.mjs` runs every 20 minutes and is off until `IG_ACCESS_TOKEN` is set (an Instagram API token for BTGM's professional account). Optional: `IG_USER_ID` (use the Facebook Graph route), `IG_POST_AS` (the team account that posts; default admin@blacktheatregirlmagic.com). The first run only notes the time, so nothing already on Instagram is imported. Each new post or Reel lands in Announcements once, with its pictures copied into the Feed and a link back to Instagram. Stories aren't included. The Members section shows whether the sync is on and the last error, such as an expired token; status lives in `app_jobs`.

### The nine extras

Also from the Dec 7 brief, Notion AI's list. All of them need `supabase/team-tools.sql` to have run; before that, each one shows "This part of the app switches on once the BTGM team finishes setting it up." and nothing else breaks.

- **Saved for later** (`/api/community/saved`): a member saves posts and resource sections; only she sees the list. Up to 500.
- **Feed search** (`/api/community/feed?search=`): words in posts she can already see. Hidden posts never show up for members.
- **Mute or block** (`/api/community/blocks`): mute hides that member's posts, comments and alerts from her, and the other member notices nothing. Block works both ways: no seeing, tagging, commenting, replying or opening each other's profile. Nobody is told. The BTGM team can't be muted or blocked, and the team's own view is never filtered.
- **Where her report stands** (`/api/community/report` GET): Received, Being reviewed or Closed, for 90 days. Members never see what the team did. The team sets the stage, who has it and the next step in the report queue (`/api/community/mod` action `report`); only team members can be given a report.
- **Broken links:** on the Opportunity Board, "Link doesn't work?" files a correction marked BROKEN LINK without turning on "Details pending". In Resources, a report goes to the Team tab's queue (`/api/community/link-report`) and nothing on the page changes. Only a section's own link is stored; any other address is dropped.
- **Drafts** (`/api/community/drafts`): private, up to 20, deleted 90 days after last touched (`community-cleanup.mjs`). Posting from a draft clears it.
- **Events calendar** (`/api/community/events`): members suggest, the team approves or declines with a note, and she gets an alert either way. Team events go up at once. Up to 5 waiting per member; links must be https; nobody else is alerted when an event is added.
- **Polls** (on a new post): 2 to 4 answers, open 1, 3 or 7 days (3 if not set). Anonymous to everyone, the team included. Counts show once she votes, when the poll closes, or to its author. She can change or take back her vote until it closes (`/api/community/poll`).
- **Member spotlight** (`/api/community/spotlight`): only members who tick "Member spotlight" on their profile (off by default). The team drafts, sends it to her, and she approves, asks for changes or says no. Any edit sends it back to her. Publishing posts her approved words in Announcements with her name tagged, and stops if she has since turned the setting off.

## Scheduled Feed posts (BTGM team only, Dec 16, 2026)

Run `supabase/scheduled-posts.sql` once first (one new table, `community_scheduled_posts`). Until then the Scheduled screen says it switches on soon and nothing else changes.

- **Who:** only team accounts (`is_team`). Members never see the Schedule button, the Scheduled list or the table; `/api/community/scheduled` answers 403 to anyone else.
- **Schedule:** in the Feed composer, tap Schedule, pick a day and time in Eastern time (it starts on the next weekday at 10 AM) and tap Schedule post. Channel, words, @mentions, photos, PDFs, links, background and polls all work. Scheduling from a draft clears the draft.
- **Scheduled** (above the Feed, team only) lists what's waiting, what didn't post and why, and what went up in the last 14 days. Any team member can Edit, Post now or Delete a waiting post. Up to 200 can wait, up to 180 days ahead.
- **Going up:** `community-scheduled-run` checks every 5 minutes, so a 10:00 post appears between 10:00 and 10:05. It posts from the team account that scheduled it, as if posted then: @mentions are checked again, a poll opens for its 1, 3 or 7 days from then, and the usual channel and mention alerts go out. Each post is claimed before it's posted, so it can never go up twice.
- **If one fails** (the account left the team, the channel was deleted, an error), it shows "Didn't post" with the reason and the team gets an alert. Fix it and save, or tap Post now. Status is also in `app_jobs` as `scheduled-posts`.
- Scheduled functions run only on the published site. On a deploy preview, use Post now to see a post go up (previews share the live member database, so it really posts).

## Volunteer sign-ups, vendor interest, Eventbrite RSVPs and search (Dec 15, 2026)

- **Volunteer sign-up** (`/volunteer`, `netlify/functions/volunteer-signup.mjs`): one form for the website and the app. Signed in, it fills in her answers and uses her account email. It asks name, email, optional mobile, region, June 19 Lunch and Learn roles and shifts (same choices as the team's Notion roster), Year Ten year-round roles, availability, experience, optional access needs, an "I am 18 or older" box (required) and an optional, unticked box for texts about shifts (consent words kept with her row). Saved in Supabase `volunteers` (one row per email). June 19 sign-ups are copied to the Notion "Volunteers" table (an existing email is set to Interested; access needs stay out of Notion). She gets a thank-you email; admin@ gets an alert with no names.
- **Vendor interest** (`/juneteenth/vendors#apply`, `vendor-interest.mjs`): replaces the old "Be first in line" Netlify form. Name, business, email, optional phone, section, what they sell, optional link and question, and "email me the application when it opens". Saved in Supabase `vendor_interest`, copied to the Notion "Get Involved inbox" as a Vendor reminder. Nobody gets the application automatically: the team copies the waiting emails from the app and marks them emailed.
- **Team tab, "Volunteers and vendors"** (`team-signups.mjs`, `site/members/signups.js`): superadmins only. Lists, filters, copy emails, status and team note per person. **Profile tab**: "Volunteer with BTGM" card.
- **Setup:** run `supabase/volunteers.sql` once (until then both forms say they open soon). In Notion, connect the "Volunteers" and "Get Involved inbox" databases to the integration whose token is `NOTION_TOKEN` (••• > Connections); without it the Notion copies are skipped and everything still saves. Optional env: `SIGNUP_ALERT_EMAIL` (defaults to admin@), `NOTION_VOLUNTEERS_DB`, `NOTION_WEBSITE_INBOX_DB`.
- **Texts about shifts** only record consent for now. Sending them needs the Twilio Messaging Service (carrier registration).
- **Eventbrite:** the Attend page's own RSVP form is replaced by an "RSVP on Eventbrite" button (event 2004798475207, RSVPs open April 1, 2027); the Juneteenth overview has an "RSVP free" button to it.
- **Search:** public pages no longer carry `noindex`; `robots.txt` (same as PR 38, so they merge cleanly) and `sitemap.xml` added; submit the sitemap in Google Search Console. Still hidden: the member space (`/members`, `/members/*`), confirmation pages, beta feedback, private posting pages, the confidential registry report, and Midnight Static pages and pictures (`X-Robots-Tag` in `_headers`).

## Build Your Own Table (member production support)

Added Dec 20, 2026 as an unpublished draft. Program guide approved by Mandi Jo the same day (Notion: "Build Your Own Table: BTGM Member Production Support"). Run `supabase/build-your-own-table.sql` once first (after `team-tools.sql`); until then the pages say the program isn't open yet. BTGM gives no money to any show: support is a show page, free promotion and Google ad grant ads, and all promotion leads with the member (name, role, headshot, "BTGM member").

- `/programs/build-your-own-table` the public guide (also a card under For Members on `/programs`).
- `/members/table` a member applies: production track (confirmed venue, dates and a basic budget, at least 5 weeks out; Fringe acceptance counts; a theater's production qualifies when a member directs and the theater's yearly budget is under $250,000) or reading track (a script in development, virtual or in person). The member(s) at the center, a headshot link and her OK to use them are required. `/api/table/apply`.
- `/members/table-review` the team's queue and each panelist's scoring. `/api/table/review`. The team records who steps out (`recused_ids`) and the three-director panel the board chair names (`panel_ids`). The app refuses the applicant, anyone who steps out, and the owner (Mandi Jo, `team_role = 'owner'`) as panelists; the owner can't name a panel, score, or record a capstone vote. Scores stay hidden until the third vote, and the majority of the three votes sets Awarded or Declined. Capstone is recorded only from a board vote with its date, up to 3 a year, for awarded productions. Award records (ad grant spend at its actual amount, and the standard $300 value of the page and promotion set on each award) download as CSV for the Treasurer.
- `/shows/<slug>` the public show page for an awarded application (one page, `site/shows/index.html`, via `_redirects`), from `/api/table/show`. It leads with the member's headshot, name and role, then the show. Its contact form emails the show's named contact with Reply-To set to the sender; the contact's email is never sent to the browser. The team can add a copy-to address. Only that a message went out is stored (`table_messages`), not the message. Status: live, archived (credits only, no form) or hidden.
- The review page shows member-first copy for each show page (social post, email subject, ad headlines of 30 characters and descriptions of 90) from `promoCopy` in `_table.mjs`.
- `/members/nominated` + `/api/table/nominate`: a member tells BTGM she's been nominated for an award with public voting (name, contact, headshot link and her OK, award, category, voting link, when voting ends). The team sees open ones on the same page, soonest deadline first, with a member-first congratulations post (`congratsCopy`) to copy, and marks each Posted or Don't post. BTGM's own channels only; no Google ad grant. A member can also send one in for someone else (`for_other`); the team records the nominee's OK (`nominee_ok`) and her headshot link before Mark posted works. Table `table_nominations` is in the same SQL file.
- Not built yet: links from `/members/home` to the two member pages, and the Google Ads Member Shows campaign (set up by hand in Ads).
