-- Midnight Static playtests (BTGM co-produces). Added Dec 15, 2026 at Mandi Jo's "Build drafts".
-- Run once in the Supabase SQL editor (project btgm-members), after texts.sql.
-- Additive only: three new tables, nothing existing changes. Row Level Security on, no policies,
-- so only the site's functions (secret key) read or write. Playtest guests are not BTGM members
-- and never appear in the members table.
-- To undo: drop table ms_feedback, ms_texts, ms_guests;

-- One row per guest per night. status: pending (code texted, not typed back yet) | going | cancelled
create table if not exists public.ms_guests (
  id uuid primary key default gen_random_uuid(),
  night date not null,
  name text not null,
  email text not null,
  phone text,                       -- US mobile, +1 and 10 digits
  phone_verified_at timestamptz,
  status text not null default 'pending',
  consent jsonb not null default '{}'::jsonb,  -- { textsAt, textsText, keepPosted, keepPostedAt, optedOutAt }
  token text not null unique,       -- private key in her survey link
  created_at timestamptz not null default now()
);
create index if not exists ms_guests_night_idx on public.ms_guests (night, status);
create unique index if not exists ms_guests_night_phone_idx on public.ms_guests (night, phone) where status <> 'cancelled';
alter table public.ms_guests enable row level security;

-- The preshow and next-morning texts, one row each: the queue (waiting) and the record.
-- step: welcome | marcel_held | drink_card | night_before | day_of | survey
create table if not exists public.ms_texts (
  id uuid primary key default gen_random_uuid(),
  guest_id uuid not null references public.ms_guests (id) on delete cascade,
  step text not null,
  voice text not null,              -- house | marcel
  body text not null,
  send_at timestamptz not null,
  status text not null default 'waiting',  -- waiting | sent | failed | skipped
  error text,
  sent_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists ms_texts_due_idx on public.ms_texts (status, send_at);
create unique index if not exists ms_texts_guest_step_idx on public.ms_texts (guest_id, step);
alter table public.ms_texts enable row level security;

-- One survey answer set per guest.
create table if not exists public.ms_feedback (
  id uuid primary key default gen_random_uuid(),
  guest_id uuid not null unique references public.ms_guests (id) on delete cascade,
  answers jsonb not null,
  created_at timestamptz not null default now()
);
alter table public.ms_feedback enable row level security;
