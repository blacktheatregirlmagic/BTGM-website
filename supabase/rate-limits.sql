-- Request limits (Dec 21, 2026): stops one visitor, or a bot, from flooding the join form,
-- sign-in emails or texted codes, and puts a ceiling on texted codes for the whole site.
-- Run once in the Supabase SQL editor. Until it runs, the limits are off and nothing else changes.
-- Visitors are counted by a one-way fingerprint of their address, never the address itself.
-- To undo: drop function public.hit_rate_limit; drop table public.rate_limits;

create table if not exists public.rate_limits (
  key text not null,
  window_start timestamptz not null,
  hits integer not null default 0,
  primary key (key, window_start)
);
alter table public.rate_limits enable row level security;

-- Counts one try for `key` in the current window and says whether it's still under `max_hits`.
-- Atomic, so two requests at the same moment can't both slip past the limit.
create or replace function public.hit_rate_limit(p_key text, p_window_seconds integer, p_max integer)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  w timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  n integer;
begin
  insert into rate_limits (key, window_start, hits) values (p_key, w, 1)
  on conflict (key, window_start) do update set hits = rate_limits.hits + 1
  returning hits into n;
  -- Now and then, clear out windows older than a day
  if random() < 0.01 then
    delete from rate_limits where window_start < now() - interval '1 day';
  end if;
  return n <= p_max;
end;
$$;
revoke all on function public.hit_rate_limit(text, integer, integer) from public, anon, authenticated;
