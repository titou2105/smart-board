-- Smart Board: the "tasks" table in Supabase (US-5.1, owner and security rules from US-5.2).
-- For a new project: paste this whole file into Supabase > SQL Editor > New query, then click "Run".
-- A project created before US-5.2 runs supabase/migrations/002-owner.sql instead.

create table if not exists public.tasks (
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade, -- the account it belongs to
  id          text not null,                    -- e.g. t-20261115-1, numbered within each user's list
  title       text not null check (length(trim(title)) > 0),
  description text not null default '',           -- optional since US-19.6: '' when there is none
  due_date    date not null,
  status      text not null check (status in ('todo', 'in_progress', 'done')),
  source      text not null check (source in ('claude-code', 'manual', 'mail')),
  category    text,
  created_at  timestamptz not null,
  updated_at  timestamptz not null,
  primary key (user_id, id)
);

-- Security rules (RLS): a signed-in user only reaches their own rows; visitors without an account reach nothing.
-- The secret key (the /tache scripts) bypasses them: the scripts pin every call to SUPABASE_OWNER_ID themselves.
alter table public.tasks enable row level security;

drop policy if exists "tasks: read own" on public.tasks;
drop policy if exists "tasks: add own" on public.tasks;
drop policy if exists "tasks: change own" on public.tasks;
drop policy if exists "tasks: delete own" on public.tasks;
create policy "tasks: read own" on public.tasks for select to authenticated using ((select auth.uid()) = user_id);
create policy "tasks: add own" on public.tasks for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "tasks: change own" on public.tasks for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "tasks: delete own" on public.tasks for delete to authenticated using ((select auth.uid()) = user_id);

revoke all on public.tasks from anon, authenticated;
grant select, insert, update, delete on public.tasks to authenticated, service_role;

-- Daily cap on the paid assistant (US-6.3): see supabase/migrations/003-assistant-usage.sql, to run as well.
-- Tasks proposed from emails (US-7.5): see supabase/migrations/004-proposals.sql, to run as well.
-- Gmail connection for the online app (US-7.6): see supabase/migrations/005-gmail-tokens.sql, to run as well.
-- Daily email scan (US-7.7): see supabase/migrations/006-daily-scan.sql, to run as well.
-- Optional description of the proposals (US-19.6): see supabase/migrations/007-optional-description.sql, to run as well.
-- Last successful daily scan (US-17.3): see supabase/migrations/008-mail-scans.sql, to run as well.
