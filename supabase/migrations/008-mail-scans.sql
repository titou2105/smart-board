-- Smart Board: remembers the last successful daily email scan, to show it in the inbox (US-17.3).
-- Paste this whole file into Supabase > SQL Editor > New query, then click "Run". It can be run again safely.
-- Only a date and numbers are stored, never anything from an email. No existing table is changed.

begin;

-- One row per account: each successful scan replaces the previous one.
create table if not exists public.mail_scans (
  user_id        uuid primary key references auth.users (id) on delete cascade,
  scanned_at     timestamptz not null,
  read_count     integer not null check (read_count >= 0),      -- emails read in the mailbox
  analysed_count integer not null check (analysed_count >= 0),  -- among them, those sent to the assistant
  proposed_count integer not null check (proposed_count >= 0)   -- new tasks dropped in the inbox
);

-- Security rules (RLS): a signed-in user reads their own row and writes nothing. Visitors reach nothing.
alter table public.mail_scans enable row level security;

drop policy if exists "mail_scans: read own" on public.mail_scans;
create policy "mail_scans: read own" on public.mail_scans for select to authenticated using ((select auth.uid()) = user_id);

-- Only the server's secret key writes: the scan runs with nobody signed in.
revoke all on public.mail_scans from anon, authenticated;
grant select on public.mail_scans to authenticated;
grant select, insert, update, delete on public.mail_scans to service_role;

commit;

-- Check: exactly one row is expected, "mail_scans" with "true".
select relname as "table", relrowsecurity as "rls enabled" from pg_class where oid = 'public.mail_scans'::regclass;
