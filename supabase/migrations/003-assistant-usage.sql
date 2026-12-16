-- Smart Board: daily cap on the paid assistant (US-6.3).
-- Paste this whole file into Supabase > SQL Editor > New query, then click "Run". It can be run again safely.

-- One row per account and per day: how many cards the Claude API prepared.
create table if not exists public.assistant_usage (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  day     date not null,
  calls   integer not null default 0 check (calls >= 0),
  primary key (user_id, day)
);

-- Nobody reads or writes the table directly: only the function below does.
alter table public.assistant_usage enable row level security;
revoke all on public.assistant_usage from anon, authenticated;

-- Counts one call for the signed-in user and returns true, or returns false once max_calls were made today
-- (Paris time). Counting and checking happen in one statement, so two calls at once cannot both pass the cap.
create or replace function public.take_assistant_call(max_calls integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  today date := (now() at time zone 'Europe/Paris')::date;
  used integer;
begin
  if uid is null or max_calls is null or max_calls < 1 then
    return false;
  end if;
  insert into public.assistant_usage as u (user_id, day, calls)
  values (uid, today, 1)
  on conflict (user_id, day) do update set calls = u.calls + 1 where u.calls < max_calls
  returning u.calls into used;
  return used is not null;
end;
$$;

revoke all on function public.take_assistant_call(integer) from public, anon;
grant execute on function public.take_assistant_call(integer) to authenticated;
