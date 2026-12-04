-- Smart Board: the "tasks" table in Supabase (US-5.1).
-- Paste this whole file into Supabase > SQL Editor > New query, then click "Run".
-- Running it twice is harmless ("if not exists").

create table if not exists public.tasks (
  id          text primary key,                 -- e.g. t-20261115-1, same ids as data/tasks.json
  title       text not null check (length(trim(title)) > 0),
  description text not null check (length(trim(description)) > 0),
  due_date    date not null,
  status      text not null check (status in ('todo', 'in_progress', 'done')),
  source      text not null check (source in ('claude-code', 'manual', 'mail')),
  category    text,
  created_at  timestamptz not null,
  updated_at  timestamptz not null
);

-- Row Level Security on, with no rule: the public ("publishable") key can read or write nothing.
-- Only the app's server, with the secret key, reaches the tasks. Login and per-user rules come with US-5.2.
alter table public.tasks enable row level security;

revoke all on public.tasks from anon, authenticated;
grant select, insert, update, delete on public.tasks to service_role;
