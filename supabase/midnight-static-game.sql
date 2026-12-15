-- Midnight Static post-show games and the gamemaker console (BTGM co-produces).
-- Added Dec 15, 2026 at Mandi Jo's "Lets start the post show game builds". Design: the Notion page
-- "Midnight Static: Post-Show Mechanics" (approved Dec 15).
-- Run once in the Supabase SQL editor (project btgm-members), after midnight-static.sql.
-- Additive only. Row Level Security on, no policies: only the site's functions read or write.
-- To undo: drop table ms_porter, ms_dossiers, ms_tunes, ms_comms, ms_events, ms_patrons, ms_relays, ms_copy, ms_shows;

-- One row per performance (or outcomes playtest).
create table if not exists public.ms_shows (
  id uuid primary key default gen_random_uuid(),
  date date not null,
  label text not null,
  status text not null default 'setup',          -- setup | live | closed
  stations jsonb not null default '{}'::jsonb,     -- { main: wave, storefront: wave } the wave each coat check is releasing
  settings jsonb not null default '{}'::jsonb,     -- { pocket: { vip, button, storefront, last }, santosDelayMin }
  closed_at timestamptz,
  created_at timestamptz not null default now()
);

-- One row per guest per show, keyed by claim ticket. Her phone is her "coat".
create table if not exists public.ms_patrons (
  id uuid primary key default gen_random_uuid(),
  show_id uuid not null references public.ms_shows (id) on delete cascade,
  ticket int not null,
  name text not null default '',
  phone text,                                      -- US mobile, +1 and 10 digits
  consent boolean not null default false,          -- agreed to the show's texts
  consent_at timestamptz,
  opted_out_at timestamptz,
  wave text,                                       -- vip | button | storefront | last (set at pickup)
  picked_up_at timestamptz,
  informant text,                                  -- real | lee | false (stage manager's tap)
  paths jsonb not null default '{}'::jsonb,        -- { cardholder, carrier, carrierResult, crew, relayDown }
  created_at timestamptz not null default now(),
  unique (show_id, ticket)
);
create unique index if not exists ms_patrons_show_phone_idx on public.ms_patrons (show_id, phone) where phone is not null;
alter table public.ms_patrons enable row level security;
alter table public.ms_shows enable row level security;

-- Everything that happened, for the console's history and stats. Overrides are logged here too.
create table if not exists public.ms_events (
  id uuid primary key default gen_random_uuid(),
  show_id uuid references public.ms_shows (id) on delete cascade,
  patron_id uuid references public.ms_patrons (id) on delete set null,
  kind text not null,
  data jsonb not null default '{}'::jsonb,
  by_member uuid,
  at timestamptz not null default now()
);
create index if not exists ms_events_show_idx on public.ms_events (show_id, at desc);
alter table public.ms_events enable row level security;

-- Post-show messages: the queue and the record. One of each kind per guest.
create table if not exists public.ms_comms (
  id uuid primary key default gen_random_uuid(),
  show_id uuid not null references public.ms_shows (id) on delete cascade,
  patron_id uuid not null references public.ms_patrons (id) on delete cascade,
  msg text not null,                               -- state_letter | marcel_invite | conrad_letter | santos_* | harry_clipping | final
  body text not null,
  media_url text,                                  -- picture telegram, once rendered
  send_at timestamptz not null,
  status text not null default 'waiting',          -- waiting | held | sent | failed | skipped
  error text,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  unique (patron_id, msg)
);
create index if not exists ms_comms_due_idx on public.ms_comms (status, send_at);
alter table public.ms_comms enable row level security;

-- Message wording the gamemaker changed. Anything not here uses the approved drafts in _msgame.mjs.
create table if not exists public.ms_copy (
  key text primary key,
  body text not null,
  updated_by uuid,
  updated_at timestamptz not null default now()
);
alter table public.ms_copy enable row level security;

-- Conrad's relays: real places the receiver leads to. Down stays down across shows (the running count).
create table if not exists public.ms_relays (
  id uuid primary key default gen_random_uuid(),
  label text not null,
  lat double precision not null,
  lng double precision not null,
  radius_m int not null default 15,
  status text not null default 'up',               -- up | down | retired
  downed_show uuid references public.ms_shows (id) on delete set null,
  downed_patron uuid references public.ms_patrons (id) on delete set null,
  downed_at timestamptz,
  notes text not null default '',
  created_at timestamptz not null default now()
);
alter table public.ms_relays enable row level security;

-- A tuned receiver: one guest, one relay. token is the receiver's private key.
create table if not exists public.ms_tunes (
  token text primary key,
  show_id uuid not null references public.ms_shows (id) on delete cascade,
  patron_id uuid not null references public.ms_patrons (id) on delete cascade,
  relay_id uuid references public.ms_relays (id) on delete set null,
  hold_started_at timestamptz,
  locked_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists ms_tunes_patron_idx on public.ms_tunes (patron_id);
alter table public.ms_tunes enable row level security;

-- Santos's dossiers: what the porter checks when a carrier texts in. The gamemaker fills these in the console
-- (Porter tab) from the dossier renderings. Rows stay inactive until they have a codename and a document question.
create table if not exists public.ms_dossiers (
  id uuid primary key default gen_random_uuid(),
  entity text not null,                            -- the Greenwood entity the dossier is about
  codename text unique,                            -- what the carrier texts first (matched without case, spaces or punctuation)
  detail_q text not null default '',               -- the porter's document question
  detail_answers text[] not null default '{}',     -- answers that count (any one of them, anywhere in the reply)
  memory_q text not null default 'What does memory mean to you?',
  active boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.ms_dossiers enable row level security;
-- FILLER codenames, questions and answers (Dec 15, at Mandi Jo's "Create filler ones for now"). Replace them in the
-- console's Porter tab once the dossier renderings are final. Historical details still need checking against the record.
insert into public.ms_dossiers (entity, codename, detail_q, detail_answers, active)
select * from (values
  ('Loula and John Williams / Williams Confectionery', 'SWEET SHOP', 'What year does the business license say?', array['1909'], true),
  ('J.B. Stradford / The Stradford Hotel', 'NORTH STAR', 'How many rooms does the hotel deed list?', array['54', 'fifty-four', 'fifty four'], true),
  ('A.J. Smitherman / The Tulsa Star', 'INKWELL', 'What year did the paper first print?', array['1913'], true),
  ('The Dreamland Theatre', 'PICTURE HOUSE', 'What year does the theatre license say it opened?', array['1914'], true),
  ('Mt. Zion Baptist Church', 'CORNERSTONE', 'What month was the church dedicated?', array['April', 'Apr'], true),
  ('Dr. A.C. Jackson / Jackson Medical Practice', 'BLACK BAG', 'What kind of doctor does the license name him?', array['surgeon', 'surgery'], true)
) v(entity, codename, detail_q, detail_answers, active)
where not exists (select 1 from public.ms_dossiers);

-- One porter conversation per guest: codename, then a document detail, then the memory question.
create table if not exists public.ms_porter (
  patron_id uuid primary key references public.ms_patrons (id) on delete cascade,
  show_id uuid not null references public.ms_shows (id) on delete cascade,
  dossier_id uuid references public.ms_dossiers (id) on delete set null,
  step text not null default 'codename',           -- codename | detail | memory | done
  tries int not null default 0,                    -- wrong codenames so far
  detail_ok boolean,
  memory_answer text,
  memory_ok boolean,
  result text,                                     -- success | partial | failure
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
alter table public.ms_porter enable row level security;
