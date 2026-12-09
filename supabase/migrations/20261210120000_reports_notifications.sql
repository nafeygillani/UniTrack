-- Phase 4: reports (daily and on-demand) and notifications (change alerts,
-- deadline reminders, finished reports). Rows are owner-only. The research
-- worker (service role) writes them; users may only request an on-demand
-- report, mark notifications read, and delete their own reports.

create type public.report_kind as enum ('DAILY', 'TRACKER', 'COUNTRY', 'UNIVERSITY', 'PROGRAMME');
create type public.job_status as enum ('QUEUED', 'RUNNING', 'COMPLETED', 'FAILED');
create type public.notification_kind as enum ('CHANGE', 'DEADLINE', 'REPORT');

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind public.report_kind not null,
  -- The country, university or programme a scoped report covers; null for DAILY and TRACKER.
  scope_id uuid,
  title text not null,
  status public.job_status not null default 'QUEUED',
  -- Structured report built from stored facts (see src/lib/reports).
  content jsonb,
  -- Short AI overview; null when not generated or rejected by the date check.
  summary text,
  error text,
  -- Changes covered: detected after period_start, up to period_end.
  period_start timestamptz,
  period_end timestamptz,
  -- One daily report per user and day.
  report_date date,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  completed_at timestamptz,
  constraint reports_daily_has_date check ((kind = 'DAILY') = (report_date is not null)),
  constraint reports_scope check ((kind in ('COUNTRY', 'UNIVERSITY', 'PROGRAMME')) = (scope_id is not null))
);
create index reports_user_idx on public.reports (user_id, created_at desc);
create unique index reports_daily_unique on public.reports (user_id, report_date) where kind = 'DAILY';

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind public.notification_kind not null,
  title text not null,
  body text,
  href text,
  programme_id uuid references public.programmes (id) on delete cascade,
  report_id uuid references public.reports (id) on delete cascade,
  -- Makes re-running a job harmless: one notification per user and key
  -- (e.g. a change id, or programme + deadline + days before).
  dedupe_key text not null,
  read_at timestamptz,
  emailed_at timestamptz,
  email_error text,
  created_at timestamptz not null default now(),
  unique (user_id, dedupe_key)
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);
create index notifications_unread_idx on public.notifications (user_id) where read_at is null;

-- Email on/off per user (in-app notifications are always on).
alter table public.profiles add column email_notifications boolean not null default true;

-- ---------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------
grant select, delete on public.reports to authenticated;
-- An on-demand request names only what to report on; status, content and the
-- owner (auth.uid() by default) are set by the database and the worker.
grant insert (kind, scope_id, title) on public.reports to authenticated;

grant select on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;

grant update (email_notifications) on public.profiles to authenticated;

grant all on public.reports, public.notifications to service_role;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.reports enable row level security;
alter table public.notifications enable row level security;

create policy "reports: read own" on public.reports
  for select to authenticated using (user_id = (select auth.uid()));
create policy "reports: request own on-demand" on public.reports
  for insert to authenticated
  with check (user_id = (select auth.uid()) and kind <> 'DAILY' and status = 'QUEUED');
create policy "reports: delete own" on public.reports
  for delete to authenticated using (user_id = (select auth.uid()));

create policy "notifications: read own" on public.notifications
  for select to authenticated using (user_id = (select auth.uid()));
create policy "notifications: mark own read" on public.notifications
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
