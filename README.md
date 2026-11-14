# Black Theatre Girl Magic website

The published site lives in `site/`. Netlify publishes that folder every time this repository changes.

Pages are plain HTML, one file per page. Images are in `site/assets/`.

## Opportunity Board

`/opportunities` lists auditions, submissions and gigs. Postings live in the Notion database "BTGM Opportunity Board". The three small functions in `netlify/functions/` read and write it:

- `/api/opportunities` lists postings with Status "Approved" whose deadline has not passed
- `/api/opportunity-submit` saves a new posting as "Pending"
- `/api/opportunity-contact` returns "How to apply" and the link, only with the member code

Netlify environment variables: `NOTION_TOKEN`, `NOTION_OPPORTUNITIES_DB`, `BTGM_MEMBER_CODE`.
