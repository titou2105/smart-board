-- Smart Board: each task belongs to one account, and the database enforces it (US-5.2).
-- For a project created with the US-5.1 schema. A new project only needs supabase/schema.sql.
--
-- Before running it: create your account (Authentication > Users > Add user) and copy its UUID.
-- Replace the UUID below (it appears once), then paste the whole file into SQL Editor > New query > Run.
-- It runs in one transaction: if anything fails, nothing changes.

begin;

-- 1. The owner column. Existing tasks go to your account before the column becomes mandatory.
alter table public.tasks add column if not exists user_id uuid references auth.users (id) on delete cascade;
update public.tasks set user_id = '00000000-0000-0000-0000-000000000000' where user_id is null;
alter table public.tasks alter column user_id set not null;
-- A signed-in user's new task is theirs without the app having to say so.
alter table public.tasks alter column user_id set default auth.uid();

-- 2. Ids like t-20261204-1 are numbered within each user's own list: two users may share one.
alter table public.tasks drop constraint if exists tasks_pkey;
alter table public.tasks add primary key (user_id, id);

-- 3. Security rules (RLS): a signed-in user only reaches their own rows. Visitors without an account reach nothing.
drop policy if exists "tasks: read own" on public.tasks;
drop policy if exists "tasks: add own" on public.tasks;
drop policy if exists "tasks: change own" on public.tasks;
drop policy if exists "tasks: delete own" on public.tasks;
create policy "tasks: read own" on public.tasks for select to authenticated using ((select auth.uid()) = user_id);
create policy "tasks: add own" on public.tasks for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "tasks: change own" on public.tasks for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "tasks: delete own" on public.tasks for delete to authenticated using ((select auth.uid()) = user_id);

revoke all on public.tasks from anon;
grant select, insert, update, delete on public.tasks to authenticated, service_role;

commit;
