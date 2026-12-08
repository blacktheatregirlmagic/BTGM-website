-- BTGM member app: Feed edits, team member tools and the Instagram sync. Added Dec 8, 2026.
-- Brief: Notion "BTGM Member App: Feed and Team Tools Build Brief" (Dec 7, 2026).
-- Run once in the Supabase SQL editor (project btgm-members). Additive only: it adds columns and
-- two tables and changes no existing data. Same rule as the rest: Row Level Security on, no policies,
-- only the site's functions (secret key) read or write.
-- The app keeps working before this runs: edits save without the "Edited" label, the team history
-- shows only what the member list already records, and the Instagram sync stays off.
-- To undo: drop table member_events, app_jobs;
-- alter table members drop column team_role;
-- alter table community_posts drop column edited_at, drop column source_ref;
-- alter table community_reports drop column snapshot;

-- Edit your own post: when it was last edited (shows "Edited").
alter table public.community_posts add column if not exists edited_at timestamptz;

-- A report keeps the words as they were when reported, so editing a post never hides what was reported.
alter table public.community_reports add column if not exists snapshot text;

-- Posts that come from somewhere else (an Instagram post) carry its id once, so a retry never posts twice.
alter table public.community_posts add column if not exists source_ref text;
create unique index if not exists community_posts_source_ref_idx on public.community_posts (source_ref) where source_ref is not null;

-- Team-only history of membership and moderation actions, from the day this runs.
-- action: removed | restored | muted | unmuted | post_hidden | post_unhidden | comment_hidden | comment_unhidden
create table if not exists public.member_events (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members (id) on delete cascade,
  action text not null,
  actor_id uuid references public.members (id) on delete set null,
  reason text not null default '',
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists member_events_member_idx on public.member_events (member_id, created_at desc);
alter table public.member_events enable row level security;

-- Background jobs report in here, so the team can see when one last worked and why it last failed.
create table if not exists public.app_jobs (
  name text primary key,
  last_run_at timestamptz,
  last_ok_at timestamptz,
  last_error text not null default '',
  last_error_at timestamptz,
  detail jsonb not null default '{}'::jsonb
);
alter table public.app_jobs enable row level security;

-- Superadmins: the people who can remove and restore members. Mandi Jo is the owner; she names the
-- other superadmins in the app (Team tab, Members, open a team member). Nobody else can name them.
alter table public.members add column if not exists team_role text check (team_role in ('owner', 'superadmin'));
-- BEFORE RUNNING: put the email you sign in to the app with between the quotes. It must be a team account.
update public.members set team_role = 'owner' where email = lower('PUT-YOUR-SIGN-IN-EMAIL-HERE') and is_team;
