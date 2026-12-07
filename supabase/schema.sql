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

-- Member interest in Opportunity Board postings. Added Nov 27, 2026.
-- One row per member, posting and kind. "interested" works on every posting;
-- "going" is the RSVP for an in-person open call. Names are seen only by the BTGM team;
-- members and posters see counts. Removing a member removes her taps.
create table if not exists public.posting_interest (
  posting_id uuid not null,
  member_id uuid not null references public.members (id) on delete cascade,
  kind text not null check (kind in ('interested', 'going')),
  created_at timestamptz not null default now(),
  primary key (posting_id, member_id, kind)
);

create index if not exists posting_interest_member_idx on public.posting_interest (member_id);

alter table public.posting_interest enable row level security;
revoke all on public.posting_interest from anon, authenticated;
grant select, insert, update, delete on public.posting_interest to service_role;

-- Membership page and join review. Added Nov 27, 2026 (pull request #12).
-- social_handle: the Instagram, Facebook or Threads handle every request must give.
-- fb_group_name: the name or profile a founding member used in the old Facebook group.
-- "waiting" status: the team is confirming who she is (a message to her account or a Zoom call).
--   After 48 hours in "waiting" the can't-confirm email sends on its own and the request is declined.
-- founding_leader: the 17 former group admins and moderators. They get 10 invites (everyone else 3).
alter table public.members add column if not exists social_handle text not null default '';
alter table public.members add column if not exists fb_group_name text not null default '';
alter table public.members add column if not exists review_note text not null default '';
alter table public.members add column if not exists waiting_since timestamptz;
alter table public.members add column if not exists founding_leader boolean not null default false;
alter table public.members drop constraint if exists members_status_check;
alter table public.members add constraint members_status_check
  check (status in ('pending', 'waiting', 'approved', 'declined', 'removed'));

-- ============================================================================
-- BTGM Community (Feed, channels, posting threads, profiles, alerts). Added Dec 6, 2026.
-- Brief: Notion "BTGM Community: Feature Brief (approved Dec 6, 2026)".
-- Same rule as above: Row Level Security on, no policies, only the site's functions
-- (secret key) read or write. Run supabase/community.sql once to apply this section.
-- ============================================================================
-- BTGM Community. Run once in the Supabase SQL editor (project btgm-members). Additive only:
-- it adds tables, columns and one private storage bucket; it changes no existing data.
-- To undo: drop table community_cap_hits, community_seen, community_follows, community_notifications, community_push, community_reports,
-- community_reactions, community_comments, community_posts, community_channels;
-- alter table members drop column profile, guidelines_at, muted_until, notify_prefs, notify_state;
-- delete the "community" bucket in Storage.

-- Member profile (each item carries its own visibility), the guidelines agreement, and mutes.
alter table public.members add column if not exists profile jsonb not null default '{}'::jsonb;
alter table public.members add column if not exists guidelines_at timestamptz;
alter table public.members add column if not exists muted_until timestamptz;

-- Channels. Only the BTGM team creates them. kind: national or city. team_only: only the team posts.
create table if not exists public.community_channels (
  id text primary key,
  name text not null,
  blurb text not null default '',
  kind text not null default 'national' check (kind in ('national', 'city')),
  region text,
  team_only boolean not null default false,
  sort int not null default 100,
  created_at timestamptz not null default now()
);

insert into public.community_channels (id, name, blurb, kind, region, team_only, sort) values
  ('booked-it', 'Booked It', 'Wins, castings, openings. Celebrate each other.', 'national', null, false, 10),
  ('ask', 'Ask the Network', 'General questions. Audition questions go in that posting''s thread.', 'national', null, false, 20),
  ('come-see-me', 'Come See Me', 'Your shows, concerts and readings.', 'national', null, false, 30),
  ('classes', 'Classes and Resources', 'Coaches, workshops and things that helped.', 'national', null, false, 40),
  ('announcements', 'Announcements', 'From BTGM. Comments are open.', 'national', null, true, 5),
  ('city-new-york', 'New York City', 'Members in and passing through NYC.', 'city', 'Northeast', false, 100),
  ('city-orlando', 'Orlando', 'Members in and passing through Orlando.', 'city', 'Florida', false, 101),
  ('city-los-angeles', 'Los Angeles', 'Members in and passing through LA.', 'city', 'West Coast', false, 102),
  ('city-atlanta', 'Atlanta', 'Members in and passing through Atlanta.', 'city', 'Southeast', false, 103),
  ('city-chicago', 'Chicago', 'Members in and passing through Chicago.', 'city', 'Midwest', false, 104)
on conflict (id) do nothing;

-- Feed posts. region: null for national posts, else one Opportunity Board region.
-- media: [{ path, type, name, w, h }] in the private "community" bucket.
create table if not exists public.community_posts (
  id uuid primary key default gen_random_uuid(),
  channel_id text not null references public.community_channels (id),
  member_id uuid not null references public.members (id) on delete cascade,
  body text not null default '',
  bg text,
  link_url text,
  link_preview jsonb,
  media jsonb not null default '[]'::jsonb,
  region text,
  reshare_of uuid references public.community_posts (id) on delete set null,
  pinned boolean not null default false,
  hidden boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists community_posts_time_idx on public.community_posts (created_at desc);
create index if not exists community_posts_channel_idx on public.community_posts (channel_id, created_at desc);

-- Comments on a Feed post (target_kind post) or on an Opportunity Board posting (target_kind posting,
-- target_id = the posting's Notion page id). Files in posting threads clear out at expires_at.
create table if not exists public.community_comments (
  id uuid primary key default gen_random_uuid(),
  target_kind text not null check (target_kind in ('post', 'posting')),
  target_id uuid not null,
  member_id uuid not null references public.members (id) on delete cascade,
  reply_to uuid references public.community_comments (id) on delete set null,
  body text not null default '',
  media jsonb not null default '[]'::jsonb,
  expires_at timestamptz,
  media_cleared boolean not null default false,
  confirmed boolean not null default false,
  pinned boolean not null default false,
  hidden boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists community_comments_target_idx on public.community_comments (target_kind, target_id, created_at);
create index if not exists community_comments_expiry_idx on public.community_comments (expires_at) where media_cleared = false;

create table if not exists public.community_reactions (
  post_id uuid not null references public.community_posts (id) on delete cascade,
  member_id uuid not null references public.members (id) on delete cascade,
  kind text not null check (kind in ('applause', 'crown', 'heart')),
  created_at timestamptz not null default now(),
  primary key (post_id, member_id, kind)
);

create table if not exists public.community_reports (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members (id) on delete cascade,
  target_kind text not null check (target_kind in ('post', 'comment')),
  target_id uuid not null,
  about_file boolean not null default false,
  reason text not null default '',
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references public.members (id) on delete set null
);

-- Push alert subscriptions (one row per phone or browser) and the alert list.
create table if not exists public.community_push (
  endpoint text primary key,
  member_id uuid not null references public.members (id) on delete cascade,
  created_at timestamptz not null default now()
);
create table if not exists public.community_notifications (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members (id) on delete cascade,
  text text not null,
  url text not null default '',
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists community_notifications_member_idx on public.community_notifications (member_id, created_at desc);

do $$
declare t text;
begin
  foreach t in array array['community_channels','community_posts','community_comments','community_reactions',
                           'community_reports','community_push','community_notifications'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
end $$;

-- Private bucket for member photos and PDFs: 10 MB per file, images and PDFs only.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('community', 'community', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf'])
on conflict (id) do nothing;

-- Notification settings (approved Dec 6, 2026: "BTGM Member App: Notification Settings").
-- notify_prefs: her choices (preset, alert types, channels, quiet hours, pause). notify_state: bookkeeping
-- (last daily bundle, RSVP reminders sent). Alerts carry a category and a thread key so busy threads roll up.
alter table public.members add column if not exists notify_prefs jsonb not null default '{}'::jsonb;
alter table public.members add column if not exists notify_state jsonb not null default '{}'::jsonb;
alter table public.community_notifications add column if not exists category text not null default 'thread';
alter table public.community_notifications add column if not exists thread_key text;
alter table public.community_notifications add column if not exists count int not null default 1;
alter table public.community_notifications add column if not exists pushed_at timestamptz;
create index if not exists community_notifications_pending_idx on public.community_notifications (member_id) where pushed_at is null and read_at is null;

-- Follow or mute one posting, thread or post (the bell on each item). mode: follow | mute.
create table if not exists public.community_follows (
  member_id uuid not null references public.members (id) on delete cascade,
  target_kind text not null check (target_kind in ('post', 'posting')),
  target_id uuid not null,
  mode text not null check (mode in ('follow', 'mute')),
  created_at timestamptz not null default now(),
  primary key (member_id, target_kind, target_id)
);

-- What the alert job has already seen: new postings, posting changes (pay, corrections) and registry entries.
create table if not exists public.community_seen (
  id text primary key,
  state jsonb not null default '{}'::jsonb,
  first_seen timestamptz not null default now()
);

-- Times a member hit the 2-an-hour push cap, by week (counts only), for the cap review.
create table if not exists public.community_cap_hits (
  member_id uuid not null references public.members (id) on delete cascade,
  week date not null,
  hits int not null default 0,
  primary key (member_id, week)
);

do $$
declare t text;
begin
  foreach t in array array['community_follows','community_seen','community_cap_hits'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
end $$;

select 'BTGM community tables ready' as result;

-- Beta tester program (brief section 7a). Added Dec 6, 2026. Run supabase/beta.sql once to apply.
alter table public.members add column if not exists beta jsonb not null default '{}'::jsonb;
create index if not exists members_beta_done_idx on public.members ((beta->>'done')) where beta ? 'done';
