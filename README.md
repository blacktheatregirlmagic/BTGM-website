# Black Theatre Girl Magic website

The published site lives in `site/`. Netlify publishes that folder every time this repository changes.

Pages are plain HTML, one file per page. Images are in `site/assets/`.

## Opportunity Board

`/opportunities` lists auditions, submissions and gigs. Postings live in the Notion database "BTGM Opportunity Board". The three small functions in `netlify/functions/` read and write it:

- `/api/opportunities` lists postings with Status "Approved" whose deadline has not passed
- `/api/opportunity-submit` saves a new posting as "Pending"
- `/api/opportunity-contact` returns "How to apply" and the link, only with the member code

- `/api/opportunity-apply` is "Submit me": with the member code, it emails a member's name, links and note to the posting's casting contact, then counts the submission on the posting in Notion. No files are stored. It stays switched off until the two email variables below are set.

Netlify environment variables: `NOTION_TOKEN`, `NOTION_OPPORTUNITIES_DB`, `BTGM_MEMBER_CODE`.

For "Submit me" (optional): `RESEND_API_KEY` and `BTGM_FROM_EMAIL`, for example `Black Theatre Girl Magic <submissions@blacktheatregirlmagic.com>`.
