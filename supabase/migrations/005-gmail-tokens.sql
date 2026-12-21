-- Smart Board: the Gmail connection kept per account, so emails can be read from the online app (US-7.6).
-- Paste this whole file into Supabase > SQL Editor > New query, then click "Run". It can be run again safely.
-- Only the keys Google gave (revocable at any time on myaccount.google.com), never a password or an email.
-- Read by the app's server only: it reaches the table with the signed-in user's session, which lives in an
-- httpOnly cookie that page scripts cannot read. The token is never sent to the browser.

begin;

-- One row per account: connecting Gmail again replaces it.
create table if not exists public.gmail_tokens (
  user_id       uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  refresh_token text not null check (length(refresh_token) > 0),
  access_token  text not null,
  expires_at    timestamptz not null,               -- when access_token stops working (about 1 hour)
  scope         text not null check (scope = 'https://www.googleapis.com/auth/gmail.readonly'),
  updated_at    timestamptz not null default now()
);

-- Security rules (RLS): a signed-in user only reaches their own row. Visitors without an account reach nothing.
alter table public.gmail_tokens enable row level security;

drop policy if exists "gmail_tokens: read own" on public.gmail_tokens;
drop policy if exists "gmail_tokens: add own" on public.gmail_tokens;
drop policy if exists "gmail_tokens: change own" on public.gmail_tokens;
drop policy if exists "gmail_tokens: remove own" on public.gmail_tokens;
create policy "gmail_tokens: read own" on public.gmail_tokens for select to authenticated using ((select auth.uid()) = user_id);
create policy "gmail_tokens: add own" on public.gmail_tokens for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "gmail_tokens: change own" on public.gmail_tokens for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "gmail_tokens: remove own" on public.gmail_tokens for delete to authenticated using ((select auth.uid()) = user_id);

revoke all on public.gmail_tokens from anon, authenticated;
grant select, insert, update, delete on public.gmail_tokens to authenticated;
grant select, insert, update, delete on public.gmail_tokens to service_role;

commit;
