-- Smart Board: the tasks proposed from emails, kept per account (US-7.5).
-- Paste this whole file into Supabase > SQL Editor > New query, then click "Run". It can be run again safely.
-- Only the proposal's own words and a link to the email are stored, never the email itself.

begin;

-- 1. One row per proposal. Accepted or rejected ones are marked (handled_at), not deleted:
--    scanning the emails again must not bring them back.
create table if not exists public.proposals (
  user_id          uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id               text not null,                    -- e.g. mail-18c2f…, one per email
  title            text not null check (length(trim(title)) > 0 and length(title) <= 200),
  description      text not null check (length(trim(description)) > 0 and length(description) <= 2000),
  due_date         text not null default '',         -- YYYY-MM-DD, or '' when the email gives no deadline
  origin_from      text not null,
  origin_subject   text not null,
  origin_url       text not null check (origin_url ~ '^https?://'),
  origin_received_at timestamptz not null,
  proposed_at      timestamptz not null,
  handled_at       timestamptz,                      -- null while it waits in the inbox
  primary key (user_id, id)
);

-- 2. The emails already analysed, so the next scan does not send them to the assistant again (US-7.3).
create table if not exists public.scanned_mails (
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  mail_id    text not null,
  scanned_at timestamptz not null default now(),
  primary key (user_id, mail_id)
);

-- 3. Security rules (RLS): a signed-in user only reaches their own rows. Visitors without an account reach nothing.
alter table public.proposals enable row level security;
alter table public.scanned_mails enable row level security;

drop policy if exists "proposals: read own" on public.proposals;
drop policy if exists "proposals: add own" on public.proposals;
drop policy if exists "proposals: change own" on public.proposals;
create policy "proposals: read own" on public.proposals for select to authenticated using ((select auth.uid()) = user_id);
create policy "proposals: add own" on public.proposals for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "proposals: change own" on public.proposals for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

drop policy if exists "scanned_mails: read own" on public.scanned_mails;
drop policy if exists "scanned_mails: add own" on public.scanned_mails;
create policy "scanned_mails: read own" on public.scanned_mails for select to authenticated using ((select auth.uid()) = user_id);
create policy "scanned_mails: add own" on public.scanned_mails for insert to authenticated with check ((select auth.uid()) = user_id);

-- The app never deletes: a proposal is marked as handled, an analysed email stays analysed.
revoke all on public.proposals, public.scanned_mails from anon, authenticated;
grant select, insert on public.proposals to authenticated;
-- Handling a proposal only fills handled_at: nothing else in the row can change.
grant update (handled_at) on public.proposals to authenticated;
grant select, insert on public.scanned_mails to authenticated;
grant select, insert, update, delete on public.proposals, public.scanned_mails to service_role;

commit;
