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
