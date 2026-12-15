-- BTGM volunteer sign-ups. Added Dec 15, 2026 (plan OK'd by Mandi Jo the same day).
-- Run once in the Supabase SQL editor (project btgm-members). Additive only: two new tables,
-- no change to existing data. Same rule as the rest: Row Level Security on, no policies,
-- only the site's functions (secret key) read or write it. Nothing about volunteers is public.
-- The sign-up form says it isn't open yet until this has run.
-- To undo: drop table volunteers, vendor_interest;

-- One row per person (by email). Signing up again updates her row instead of adding a second one.
-- event_roles / event_shifts: the June 19 Lunch and Learn (same choices as the team's Notion roster).
-- year_round: the Year Ten pilot roles she'd like to hear about.
-- texts: { on, at, text } her consent to texts about her shifts, with the exact words she agreed to.
-- status: new | contacted | confirmed | not_now (set by the team in the app).
create table if not exists public.volunteers (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  name text not null,
  phone text,
  member_id uuid references public.members (id) on delete set null,
  source text not null default 'website',
  region text,
  availability text,
  experience text,
  accommodations text,
  event_roles text[] not null default '{}',
  event_shifts text[] not null default '{}',
  year_round text[] not null default '{}',
  other_help text,
  adult boolean not null default false,
  texts jsonb not null default '{}'::jsonb,
  status text not null default 'new',
  team_note text,
  notion_page_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists volunteers_created_idx on public.volunteers (created_at desc);
alter table public.volunteers enable row level security;

-- Vendor interest (added the same day, at Mandi Jo's ask): vendors leave a question and/or ask to be
-- emailed when vendor applications open for the June 19 Juneteenth Lunch and Learn.
-- One row per email. notify: she ticked "email me when applications open". emailed_at: set by the team
-- in the app after that email goes out, so nobody is emailed twice.
-- status: new | answered | applied | not_a_fit
create table if not exists public.vendor_interest (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  name text not null,
  business text not null,
  section text,
  phone text,
  category text,
  link text,
  question text,
  notify boolean not null default false,
  status text not null default 'new',
  team_note text,
  emailed_at timestamptz,
  notion_page_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists vendor_interest_created_idx on public.vendor_interest (created_at desc);
alter table public.vendor_interest enable row level security;
