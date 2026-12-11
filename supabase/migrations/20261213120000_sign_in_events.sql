-- Sign-in activity: one row per completed sign-in, with the visitor's IP and
-- browser as forwarded by the host (Supabase itself only sees the app server).
-- Written by the server with the service key; readable by admins only.
-- Rows older than 90 days are deleted when new sign-ins are recorded.

create table public.sign_in_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  ip text,
  user_agent text,
  -- 'google' or 'email' (one-time link); null when unknown.
  method text,
  created_at timestamptz not null default now()
);

create index sign_in_events_user_created_idx on public.sign_in_events (user_id, created_at desc);
create index sign_in_events_created_idx on public.sign_in_events (created_at);

alter table public.sign_in_events enable row level security;
grant select on public.sign_in_events to authenticated;
create policy "Admins read sign-in events"
  on public.sign_in_events for select to authenticated
  using ((select public.is_admin()));
-- No insert/update/delete for users: the auth callback writes with the service key.

grant all on public.sign_in_events to service_role;
