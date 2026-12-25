-- Smart Board: the description of a task becomes optional (US-19.6, D36).
-- Paste this whole file into Supabase > SQL Editor > New query, then click "Run". It can be run again safely.
-- It only relaxes a rule: no task or proposal is changed. The previous version of the app keeps working as long as
-- no empty description is saved: it cannot read one. Before rolling the app back, fill in the empty descriptions.

begin;

alter table public.tasks drop constraint if exists tasks_description_check;
alter table public.tasks alter column description set default '';

-- Proposals keep their maximum length: only the "not empty" part goes away.
alter table public.proposals drop constraint if exists proposals_description_check;
alter table public.proposals add constraint proposals_description_check check (length(description) <= 2000);
alter table public.proposals alter column description set default '';

commit;

-- Check: exactly one row is expected, "proposals_description_check" with "length(description) <= 2000".
select conrelid::regclass as "table", conname as "rule", pg_get_constraintdef(oid) as "definition"
from pg_constraint
where conrelid in ('public.tasks'::regclass, 'public.proposals'::regclass)
  and contype = 'c'
  and pg_get_constraintdef(oid) ilike '%description%';
