-- Beta tester program (brief section 7a, approved Dec 6, 2026). Run once in the Supabase SQL editor
-- (project btgm-members). Additive only: one new column, no data changed.
-- members.beta holds what the app saw (installed_at, feedback_at), when each phase finished (p1, p2, p3),
-- when she finished all three (done) and her shout-out choice. Only netlify/functions/_beta.mjs writes it.
-- To undo: alter table public.members drop column beta;
alter table public.members add column if not exists beta jsonb not null default '{}'::jsonb;
create index if not exists members_beta_done_idx on public.members ((beta->>'done')) where beta ? 'done';
select 'BTGM beta tracking ready' as result;
