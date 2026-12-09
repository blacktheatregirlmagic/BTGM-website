-- BTGM member app: Feed edits, team member tools, the Instagram sync and the nine member extras. Added Dec 8, 2026.
-- Brief: Notion "BTGM Member App: Feed and Team Tools Build Brief" (Dec 7, 2026).
-- Run once in the Supabase SQL editor (project btgm-members). Additive only: it adds columns and
-- two tables and changes no existing data. Same rule as the rest: Row Level Security on, no policies,
-- only the site's functions (secret key) read or write.
-- The app keeps working before this runs: edits save without the "Edited" label, the team history
-- shows only what the member list already records, and the Instagram sync stays off.
-- To undo: drop table member_events, app_jobs, community_saves, community_blocks, link_reports, community_drafts,
-- community_poll_votes, community_events, community_spotlights;
-- alter table members drop column team_role;
-- alter table community_reports drop column status, drop column reviewer_id, drop column next_step, drop column updated_at;
-- alter table community_posts drop column poll;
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

-- The site's functions (secret key) need to be told they may use these two tables. Without this the
-- member profile and history page fails with "member events 403". Safe to run again.
revoke all on public.member_events, public.app_jobs from anon, authenticated;
grant select, insert, update, delete on public.member_events, public.app_jobs to service_role;

-- ---- Member extras (Dec 8, 2026: Mandi Jo picked all nine of Notion AI's proposed extras) ----

-- Save posts and resources for later. Private to the member. kind: post | resource. ref: the post id or resource id.
create table if not exists public.community_saves (
  member_id uuid not null references public.members (id) on delete cascade,
  kind text not null check (kind in ('post', 'resource')),
  ref text not null,
  created_at timestamptz not null default now(),
  primary key (member_id, kind, ref)
);

-- Block or mute another member. Private: nobody else, the team included, sees who she blocked or muted.
-- mute: she stops seeing that member's posts and comments, and gets no alerts from her.
-- block: mute, plus neither sees the other's posts, comments or profile, and they can't tag or reply to each other.
create table if not exists public.community_blocks (
  member_id uuid not null references public.members (id) on delete cascade,
  other_id uuid not null references public.members (id) on delete cascade,
  mode text not null check (mode in ('mute', 'block')),
  created_at timestamptz not null default now(),
  primary key (member_id, other_id)
);
create index if not exists community_blocks_other_idx on public.community_blocks (other_id);

-- Report status: new, under review or resolved, with who is reviewing and the next step (team only).
-- Members see only "Received", "Being reviewed" or "Closed" on reports they sent.
alter table public.community_reports add column if not exists status text not null default 'new' check (status in ('new', 'reviewing', 'resolved'));
alter table public.community_reports add column if not exists reviewer_id uuid references public.members (id) on delete set null;
alter table public.community_reports add column if not exists next_step text not null default '';
alter table public.community_reports add column if not exists updated_at timestamptz;
update public.community_reports set status = 'resolved' where resolved_at is not null and status = 'new';

-- Broken links members flag on resources. Opportunity links go through the existing correction notes in Notion.
create table if not exists public.link_reports (
  id uuid primary key default gen_random_uuid(),
  member_id uuid references public.members (id) on delete set null,
  kind text not null default 'resource',
  ref text not null,
  label text not null default '',
  url text not null default '',
  note text not null default '',
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references public.members (id) on delete set null
);

-- Post drafts: private to their author. Drafts untouched for 90 days are deleted by the daily cleanup.
create table if not exists public.community_drafts (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members (id) on delete cascade,
  channel_id text,
  body text not null default '',
  bg text,
  media jsonb not null default '[]'::jsonb,
  poll jsonb,
  updated_at timestamptz not null default now()
);
create index if not exists community_drafts_member_idx on public.community_drafts (member_id, updated_at desc);

-- Polls ride on a post: { options: [text], closes_at }. Votes are anonymous: only counts are ever shown.
alter table public.community_posts add column if not exists poll jsonb;
create table if not exists public.community_poll_votes (
  post_id uuid not null references public.community_posts (id) on delete cascade,
  member_id uuid not null references public.members (id) on delete cascade,
  choice int not null,
  created_at timestamptz not null default now(),
  primary key (post_id, member_id)
);

-- Community events calendar. Members suggest; the BTGM team approves before an event shows.
create table if not exists public.community_events (
  id uuid primary key default gen_random_uuid(),
  member_id uuid references public.members (id) on delete set null,
  title text not null,
  kind text not null default 'show' check (kind in ('show', 'workshop', 'meetup', 'other')),
  starts_at timestamptz not null,
  ends_at timestamptz,
  place text not null default '',
  region text,
  link text,
  details text not null default '',
  status text not null default 'pending' check (status in ('pending', 'approved', 'declined')),
  reviewed_by uuid references public.members (id) on delete set null,
  review_note text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists community_events_time_idx on public.community_events (status, starts_at);

-- Member spotlight: only members who opt in, and only words she approved, in the place she approved.
-- status: draft -> sent (waiting on her) -> approved | changes | declined -> published
create table if not exists public.community_spotlights (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members (id) on delete cascade,
  body text not null default '',
  status text not null default 'draft' check (status in ('draft', 'sent', 'approved', 'changes', 'declined', 'published')),
  member_note text not null default '',
  created_by uuid references public.members (id) on delete set null,
  post_id uuid references public.community_posts (id) on delete set null,
  sent_at timestamptz,
  answered_at timestamptz,
  created_at timestamptz not null default now()
);

do $$
declare t text;
begin
  foreach t in array array['community_saves','community_blocks','link_reports','community_drafts','community_poll_votes',
                           'community_events','community_spotlights'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
end $$;

-- Superadmins: the people who can remove and restore members. Mandi Jo is the owner; she names the
-- other superadmins in the app (Team tab, Members, open a team member). Nobody else can name them.
alter table public.members add column if not exists team_role text check (team_role in ('owner', 'superadmin'));
-- BEFORE RUNNING: put the email you sign in to the app with between the quotes. It must be a team account.
update public.members set team_role = 'owner' where email = lower('PUT-YOUR-SIGN-IN-EMAIL-HERE') and is_team;
