-- BTGM member app: texts through Twilio. Added Dec 15, 2026 (plan OK'd by Mandi Jo the same day).
-- Run once in the Supabase SQL editor (project btgm-members). Additive only: it adds three columns
-- and two tables and changes no existing data. Same rule as the rest: Row Level Security on,
-- no policies, only the site's functions (secret key) read or write.
-- The app keeps working before this runs: the texting parts stay hidden until it has.
-- To undo: drop table member_texts, text_blasts;
-- alter table members drop column phone, drop column phone_verified_at, drop column sms;

-- Her mobile number (US, +1 and 10 digits), set only after she types back the code we texted it.
-- One member per number, so a texted sign-in code always means one person.
alter table public.members add column if not exists phone text;
alter table public.members add column if not exists phone_verified_at timestamptz;
create unique index if not exists members_phone_idx on public.members (phone) where phone is not null;

-- Her text settings and her consent record:
-- { on, postings, deadline, rsvp, event, consentAt, consentText, optedOutAt, pending: { phone, at, consentAt, consentText } }
alter table public.members add column if not exists sms jsonb not null default '{}'::jsonb;

-- One row per text: the queue (waiting) and the record (sent, failed, skipped).
-- kind: postings | rsvp | deadline | event
create table if not exists public.member_texts (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members (id) on delete cascade,
  kind text not null,
  body text not null,
  status text not null default 'waiting',
  blast_id uuid,
  error text,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create index if not exists member_texts_waiting_idx on public.member_texts (status, created_at);
create index if not exists member_texts_member_idx on public.member_texts (member_id, created_at desc);
alter table public.member_texts enable row level security;

-- Event texts the team sends to members who turned them on.
create table if not exists public.text_blasts (
  id uuid primary key default gen_random_uuid(),
  sent_by uuid references public.members (id) on delete set null,
  body text not null,
  recipients int not null default 0,
  created_at timestamptz not null default now()
);
alter table public.text_blasts enable row level security;
