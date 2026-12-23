-- Smart Board: lets the daily email scan count its paid call (US-7.7).
-- Paste this whole file into Supabase > SQL Editor > New query, then click "Run". It can be run again safely.
-- It only adds a function: no table is changed, no data is touched. Needs 003-assistant-usage.sql.

begin;

-- Same rule as take_assistant_call (003), and the same count per account and per day. The only difference: the scan
-- runs with nobody signed in, so the account is given by the server instead of being read from the session.
create or replace function public.take_assistant_call_for(owner uuid, max_calls integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  today date := (now() at time zone 'Europe/Paris')::date;
  used integer;
begin
  if owner is null or max_calls is null or max_calls < 1 then
    return false;
  end if;
  insert into public.assistant_usage as u (user_id, day, calls)
  values (owner, today, 1)
  on conflict (user_id, day) do update set calls = u.calls + 1 where u.calls < max_calls
  returning u.calls into used;
  return used is not null;
end;
$$;

-- Reserved to the server's secret key: a signed-in user must not be able to use up somebody else's cap.
revoke all on function public.take_assistant_call_for(uuid, integer) from public, anon, authenticated;
grant execute on function public.take_assistant_call_for(uuid, integer) to service_role;

commit;
