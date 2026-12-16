-- BTGM member app: scheduled Feed posts for the BTGM team. Added Dec 16, 2026.
-- Run once in the Supabase SQL editor (project btgm-members), after team-tools.sql.
-- Additive only: one new table, no change to existing data. Same rule as the rest: Row Level Security on,
-- no policies, only the site's functions (secret key) read or write. Members never see this table.
-- Until it runs, the Scheduled screen says the feature switches on soon and nothing else changes.
-- To undo: drop table public.community_scheduled_posts;

create table if not exists public.community_scheduled_posts (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members (id) on delete cascade,  -- the team account the post appears from
  channel_id text not null,
  body text not null default '',
  bg text,
  media jsonb not null default '[]'::jsonb,
  poll jsonb,                                  -- { options: [text], days: 1 | 3 | 7 }; the poll opens when the post goes up
  publish_at timestamptz not null,
  status text not null default 'scheduled' check (status in ('scheduled', 'posting', 'posted', 'failed')),
  post_id uuid references public.community_posts (id) on delete set null,
  error text,
  created_by uuid references public.members (id) on delete set null,
  updated_by uuid references public.members (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  posted_at timestamptz
);
create index if not exists community_scheduled_due_idx on public.community_scheduled_posts (status, publish_at);

alter table public.community_scheduled_posts enable row level security;
revoke all on public.community_scheduled_posts from anon, authenticated;
grant select, insert, update, delete on public.community_scheduled_posts to service_role;
