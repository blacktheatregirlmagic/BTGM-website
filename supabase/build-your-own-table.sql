-- Build Your Own Table: BTGM's member production support program. Added Dec 20, 2026
-- (program guide approved by Mandi Jo the same day; Notion: "Build Your Own Table: BTGM Member Production Support").
-- Run once in the Supabase SQL editor (project btgm-members), after team-tools.sql.
-- Additive only: four new tables, no change to existing data. Same rule as the rest of the app:
-- Row Level Security on, no policies, only the site's functions (secret key) read or write.
-- Until this runs, the application page and the review page say the program isn't open yet.
-- To undo: drop table table_messages, table_shows, table_scores, table_applications;

-- One row per application. The member fills in the first block; the team fills in the second.
-- status: submitted -> in_review (panel named) -> awarded | declined; withdrawn by the member.
-- recused_ids: members who must step out (named on the application, family, business partners).
--   They can never be put on the panel or score it. Mandi Jo (team_role 'owner') never scores any application.
-- panel_ids: the three directors scoring it, named for this cycle by the board chair and recorded by the team.
-- capstone: set only to record a board vote (capstone_vote_on is that meeting's date), up to 3 a year.
create table if not exists public.table_applications (
  id uuid primary key default gen_random_uuid(),
  member_id uuid references public.members (id) on delete set null,
  -- track: production (a show with a venue and dates) or reading (a script in development, read virtually or in person).
  -- festival: the Fringe festival a production is going to, if any (its acceptance counts as a confirmed venue and dates).
  track text not null default 'production' check (track in ('production', 'reading')),
  festival text not null default '',
  -- theater: set when a theater's production is directed by a BTGM member (she applies with the theater's OK).
  -- budget: the production's basic budget, required for productions (no BTGM money goes to any show).
  theater text not null default '',
  theater_budget integer, -- the theater's yearly budget in dollars; it must be under $250,000 (THEATER_BUDGET_CAP in _table.mjs)
  budget text not null default '',
  reading_format text not null default '' check (reading_format in ('', 'virtual', 'in_person', 'either')),
  script_stage text not null default '',
  -- the application (12 questions plus the show page contact)
  title text not null,
  -- role_kind: the member's creative role. Cast or ensemble alone doesn't qualify (Mandi Jo, Dec 20, 2026).
  role_kind text not null default '' check (role_kind in ('', 'writer', 'producer', 'director', 'music_director', 'stage_manager', 'choreographer', 'other_creative')),
  role text not null,
  leads text not null default '',
  starts_on date,
  ends_on date,
  venue text not null default '',
  city text not null default '',
  tickets text not null default '',
  ticket_link text,
  -- screening (Mandi Jo, Dec 20): a link to the script or a summary, and the cast and creative list.
  -- The panel judges mission fit (centers women of color; treats Black pain with care, never as spectacle).
  script_url text,
  cast_list text not null default '',
  about text not null,
  mission text not null,
  team_pay text not null,
  audience text not null,
  confirmed text not null,
  ads_plan text not null default '',
  ties text not null default '',
  contact_name text not null,
  contact_email text not null,
  -- the member(s) all promotion centers on: name, credit, a headshot link and her OK to use them in BTGM promotion
  featured_name text not null default '',
  featured_role text not null default '',
  featured_bio text not null default '',
  headshot_url text,
  headshot_ok boolean not null default false,
  nominate_capstone boolean not null default false,
  agreed_credit boolean not null default false,
  agreed_report boolean not null default false,
  -- the team and the panel
  status text not null default 'submitted' check (status in ('submitted', 'in_review', 'awarded', 'declined', 'withdrawn')),
  recused_ids uuid[] not null default '{}',
  panel_ids uuid[] not null default '{}',
  panel_named_by uuid references public.members (id) on delete set null,
  decided_at timestamptz,
  capstone boolean not null default false,
  capstone_vote_on date,
  ad_spend_cents integer not null default 0,
  inkind_value_cents integer not null default 30000, -- standard value of the page and promotion: $300 (Mandi Jo, Dec 21, 2026)
  team_note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists table_applications_status_idx on public.table_applications (status, created_at);
create index if not exists table_applications_member_idx on public.table_applications (member_id);

-- One row per panelist per application: five scores of 1 to 5 and a vote.
-- The decision is the majority of the three votes, worked out by the app once the third vote is in.
create table if not exists public.table_scores (
  application_id uuid not null references public.table_applications (id) on delete cascade,
  panelist_id uuid not null references public.members (id) on delete cascade,
  mission smallint not null check (mission between 1 and 5),
  leadership smallint not null check (leadership between 1 and 5),
  readiness smallint not null check (readiness between 1 and 5),
  fair_pay smallint not null check (fair_pay between 1 and 5),
  reach smallint not null check (reach between 1 and 5),
  vote text not null check (vote in ('award', 'decline')),
  note text not null default '',
  created_at timestamptz not null default now(),
  primary key (application_id, panelist_id)
);

-- The public show page for an awarded application, at /shows/<slug>.
-- contact_email (and cc_email) receive messages from the page's contact form and are never shown or sent to the browser.
-- status: live (contact form on) | archived (credits only, no form) | hidden (page off).
create table if not exists public.table_shows (
  id uuid primary key default gen_random_uuid(),
  application_id uuid references public.table_applications (id) on delete set null,
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title text not null,
  track text not null default 'production',
  starts_on date,
  ends_on date,
  venue text not null default '',
  city text not null default '',
  ticket_link text,
  blurb text not null default '',
  credits text not null default '',
  image_url text,
  featured_name text not null default '',
  featured_role text not null default '',
  featured_bio text not null default '',
  headshot_url text,
  contact_name text not null,
  contact_email text not null,
  cc_email text,
  capstone boolean not null default false,
  status text not null default 'live' check (status in ('live', 'archived', 'hidden')),
  created_by uuid references public.members (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- A record that a show page message went out: who wrote, when, and whether it was delivered.
-- The message itself is emailed to the show's contact and not stored here.
create table if not exists public.table_messages (
  id uuid primary key default gen_random_uuid(),
  show_id uuid not null references public.table_shows (id) on delete cascade,
  from_email text not null,
  delivered boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists table_messages_show_idx on public.table_messages (show_id, created_at desc);

do $$
declare t text;
begin
  foreach t in array array['table_applications', 'table_scores', 'table_shows', 'table_messages'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
end $$;

-- Nominations (added Dec 20, 2026, at Mandi Jo's ask): a member tells BTGM she's been nominated for an award
-- with public voting. The team writes a member-first congratulations post with the vote link for BTGM's own
-- free channels only (no Google ad grant). status: new -> posted | declined. Run this block too if the file ran earlier.
-- for_other: a member sent it in for someone else. The post waits until the nominee's OK is recorded (nominee_ok),
-- since it uses her name and headshot. headshot_url can be empty for these until the nominee sends one.
create table if not exists public.table_nominations (
  id uuid primary key default gen_random_uuid(),
  member_id uuid references public.members (id) on delete set null,
  for_other boolean not null default false,
  submitter_name text not null default '',
  submitter_email text not null default '',
  nominee_ok boolean not null default false,
  name text not null,
  phone text not null default '',
  contact_email text not null default '',
  headshot_url text not null default '',
  headshot_ok boolean not null default false,
  award text not null,
  category text not null default '',
  work text not null default '',
  vote_url text not null,
  vote_site text not null default '',
  voting_ends_at timestamptz not null,
  note text not null default '',
  status text not null default 'new' check (status in ('new', 'posted', 'declined')),
  team_note text not null default '',
  reviewed_by uuid references public.members (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists table_nominations_status_idx on public.table_nominations (status, voting_ends_at);
alter table public.table_nominations enable row level security;
revoke all on public.table_nominations from anon, authenticated;
grant select, insert, update, delete on public.table_nominations to service_role;
