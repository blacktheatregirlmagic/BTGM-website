-- BTGM member list. Run once in the Supabase SQL editor (project btgm-members).
-- Row Level Security is on with no policies, so the browser can never read this table.
-- Only the site's own functions, which hold the secret key, can.

create extension if not exists citext;

create table if not exists public.members (
  id uuid primary key default gen_random_uuid(),
  email citext not null unique,
  name text not null default '',
  status text not null default 'pending' check (status in ('pending', 'approved', 'declined', 'removed')),
  -- founding: from the original Facebook group. invite: brought in by a member.
  -- request: asked to join and was reviewed. team: BTGM team.
  source text not null check (source in ('founding', 'invite', 'request', 'team')),
  note text not null default '',
  invited_by uuid references public.members (id) on delete set null,
  is_team boolean not null default false,
  is_verified_poster boolean not null default false,
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid references public.members (id) on delete set null,
  last_link_at timestamptz,
  last_seen_at timestamptz
);

create index if not exists members_status_idx on public.members (status);
create index if not exists members_invited_by_idx on public.members (invited_by);

alter table public.members enable row level security;

-- This project does not open new tables to the API automatically.
-- Only the server role, used by the site's functions, may touch the member list.
revoke all on public.members from anon, authenticated;
grant select, insert, update, delete on public.members to service_role;
