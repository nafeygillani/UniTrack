-- UniTrack initial schema: shared catalogue, source-backed admission facts,
-- monitoring history, user profiles and tracked programmes.
--
-- Principles (see README "Data rules"):
--   * Catalogue data is shared and readable by every signed-in user.
--     Only admins (or the service role used by background jobs) write it.
--   * Every admission fact has a verification status and, when known, the
--     official source it came from. Facts are versioned: a new value
--     supersedes the old row instead of overwriting it.
--   * User data (profiles, tracked programmes) is visible only to its owner.

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
create type public.verification_status as enum (
  'CONFIRMED', 'ESTIMATED', 'UNANNOUNCED', 'UNVERIFIED', 'FAILED_CHECK'
);

create type public.degree_type as enum (
  'MASTER_TWO_YEAR',          -- e.g. German MSc (120 ECTS), Italian laurea magistrale
  'MASTER_ONE_YEAR',          -- e.g. one-year MSc
  'PROFESSIONAL_MASTER',      -- e.g. Italian 1st/2nd-level "master universitario"
  'OTHER'
);

create type public.programme_status as enum (
  'UNVERIFIED',     -- seeded or user-submitted; not yet checked against an official source
  'ACTIVE',         -- confirmed to exist on an official source
  'NOT_OFFERED',    -- official source says it is not offered for the cycle
  'DISCONTINUED'
);

create type public.source_type as enum (
  'PROGRAMME_PAGE', 'ADMISSIONS_PAGE', 'ADMISSION_CALL', 'APPLICATION_PORTAL',
  'INTERNATIONAL_PAGE', 'FEES_PAGE', 'FAQ', 'OTHER'
);

create type public.check_status as enum ('PENDING', 'SUCCESS', 'FAILED');

create type public.run_status as enum ('QUEUED', 'RUNNING', 'SUCCEEDED', 'FAILED');

create type public.user_role as enum ('user', 'admin');

create type public.tracking_status as enum ('TRACKING', 'APPLIED', 'ARCHIVED');

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Profiles (one per auth user)
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  full_name text,
  nationality text,
  residence_country text,
  role public.user_role not null default 'user',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

-- Create a profile row whenever someone signs up.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, new.email, new.raw_user_meta_data ->> 'full_name');
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- True when the current user is an admin. SECURITY DEFINER so it can read
-- profiles without being blocked by profiles' own RLS (avoids recursion).
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role = 'admin'
  );
$$;

-- ---------------------------------------------------------------------------
-- Catalogue
-- ---------------------------------------------------------------------------
create table public.countries (
  id uuid primary key default gen_random_uuid(),
  iso_code char(2) not null unique check (iso_code = upper(iso_code)),
  name text not null unique,
  created_at timestamptz not null default now()
);

create table public.universities (
  id uuid primary key default gen_random_uuid(),
  country_id uuid not null references public.countries (id) on delete restrict,
  name text not null,
  short_name text,
  slug text not null unique,
  city text,
  official_website text,
  description text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (country_id, name)
);
create index universities_country_id_idx on public.universities (country_id);
create trigger universities_updated_at before update on public.universities
  for each row execute function public.set_updated_at();

create table public.programmes (
  id uuid primary key default gen_random_uuid(),
  university_id uuid not null references public.universities (id) on delete restrict,
  name text not null,
  slug text not null,
  degree_level text not null default 'MASTER',
  degree_type public.degree_type not null default 'MASTER_TWO_YEAR',
  -- Curriculum / study plan / track within the degree, e.g. PoliMi CSE "Artificial Intelligence".
  curriculum text,
  -- National or university course code, e.g. Sapienza "33513", Italian class "LM-32".
  national_code text,
  degree_class text,
  campus text,
  duration_text text,
  ects_total integer check (ects_total is null or ects_total > 0),
  language text not null default 'English',
  -- null = not yet verified whether the whole programme is taught in English.
  is_fully_english boolean,
  fields text[] not null default '{}',
  official_url text,
  status public.programme_status not null default 'UNVERIFIED',
  notes text,
  submitted_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (university_id, slug)
);
create index programmes_university_id_idx on public.programmes (university_id);
create index programmes_fields_idx on public.programmes using gin (fields);
create trigger programmes_updated_at before update on public.programmes
  for each row execute function public.set_updated_at();

-- One row per programme per admission cycle and applicant category.
-- Cycles are never merged: 2027/28 facts stay separate from 2026/27 facts.
create table public.admission_cycles (
  id uuid primary key default gen_random_uuid(),
  programme_id uuid not null references public.programmes (id) on delete cascade,
  academic_year text not null check (academic_year ~ '^\d{4}/\d{2}$'),
  intake_label text not null,           -- e.g. 'Winter Semester 2027/28'
  applicant_category text not null default 'NON_EU',
  is_current boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (programme_id, academic_year, applicant_category)
);
create index admission_cycles_programme_id_idx on public.admission_cycles (programme_id);
create trigger admission_cycles_updated_at before update on public.admission_cycles
  for each row execute function public.set_updated_at();

-- Official pages monitored for a programme. Shared: checked once, used by every user.
create table public.sources (
  id uuid primary key default gen_random_uuid(),
  programme_id uuid not null references public.programmes (id) on delete cascade,
  url text not null check (url ~ '^https?://'),
  source_type public.source_type not null default 'PROGRAMME_PAGE',
  label text,
  is_active boolean not null default true,
  last_checked_at timestamptz,
  last_successful_check_at timestamptz,
  last_check_status public.check_status not null default 'PENDING',
  content_hash text,
  created_at timestamptz not null default now(),
  unique (programme_id, url)
);
create index sources_programme_id_idx on public.sources (programme_id);

-- Text captured at each successful fetch, so every fact can be audited later.
create table public.source_snapshots (
  id uuid primary key default gen_random_uuid(),
  source_id uuid not null references public.sources (id) on delete cascade,
  fetched_at timestamptz not null default now(),
  http_status integer,
  fetch_method text not null default 'HTTP',   -- 'HTTP' | 'BROWSER' | 'PDF'
  content_hash text not null,
  content_text text not null
);
create index source_snapshots_source_id_idx on public.source_snapshots (source_id, fetched_at desc);

-- Versioned admission facts with provenance.
-- Current value of a field = the row whose superseded_at is null.
create table public.admission_facts (
  id uuid primary key default gen_random_uuid(),
  admission_cycle_id uuid not null references public.admission_cycles (id) on delete cascade,
  field_key text not null,                 -- e.g. 'application_deadline_non_eu', 'min_gpa'
  value jsonb,                             -- structured value (date, number, object...)
  display_value text,                      -- human-readable value as shown in the UI
  status public.verification_status not null,
  source_id uuid references public.sources (id) on delete set null,
  snapshot_id uuid references public.source_snapshots (id) on delete set null,
  evidence_quote text,                     -- verbatim text from the source supporting the value
  note text,
  retrieved_at timestamptz,
  verified_at timestamptz,
  superseded_at timestamptz,
  superseded_by uuid references public.admission_facts (id) on delete set null,
  created_by uuid references auth.users (id) on delete set null,  -- set for manual admin edits
  created_at timestamptz not null default now(),
  -- A CONFIRMED fact must name its official source.
  constraint confirmed_needs_source check (status <> 'CONFIRMED' or source_id is not null)
);
create unique index admission_facts_one_current_idx
  on public.admission_facts (admission_cycle_id, field_key)
  where superseded_at is null;
create index admission_facts_cycle_idx on public.admission_facts (admission_cycle_id);
create index admission_facts_source_idx on public.admission_facts (source_id);

create view public.current_admission_facts
with (security_invoker = on) as
  select * from public.admission_facts where superseded_at is null;

create table public.change_history (
  id uuid primary key default gen_random_uuid(),
  admission_cycle_id uuid not null references public.admission_cycles (id) on delete cascade,
  field_key text not null,
  previous_fact_id uuid references public.admission_facts (id) on delete set null,
  new_fact_id uuid references public.admission_facts (id) on delete set null,
  previous_value text,
  new_value text,
  previous_status public.verification_status,
  new_status public.verification_status,
  source_id uuid references public.sources (id) on delete set null,
  is_significant boolean not null default true,
  detected_at timestamptz not null default now()
);
create index change_history_cycle_idx on public.change_history (admission_cycle_id, detected_at desc);
create index change_history_detected_idx on public.change_history (detected_at desc);

-- One row per check of one source. Failures are recorded, never treated as "no change".
create table public.monitoring_runs (
  id uuid primary key default gen_random_uuid(),
  source_id uuid not null references public.sources (id) on delete cascade,
  programme_id uuid not null references public.programmes (id) on delete cascade,
  trigger text not null default 'SCHEDULE',   -- 'SCHEDULE' | 'MANUAL' | 'INGEST'
  status public.run_status not null default 'QUEUED',
  content_changed boolean,
  changes_detected integer not null default 0,
  error_details text,
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now()
);
create index monitoring_runs_source_idx on public.monitoring_runs (source_id, created_at desc);
create index monitoring_runs_programme_idx on public.monitoring_runs (programme_id, created_at desc);
-- At most one queued/running check per source (no duplicate research jobs).
create unique index monitoring_runs_one_active_idx
  on public.monitoring_runs (source_id)
  where status in ('QUEUED', 'RUNNING');

-- ---------------------------------------------------------------------------
-- User data
-- ---------------------------------------------------------------------------
create table public.user_programmes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  programme_id uuid not null references public.programmes (id) on delete cascade,
  tracking_status public.tracking_status not null default 'TRACKING',
  notes text,
  added_at timestamptz not null default now(),
  unique (user_id, programme_id)
);
create index user_programmes_user_idx on public.user_programmes (user_id);
create index user_programmes_programme_idx on public.user_programmes (programme_id);

-- ---------------------------------------------------------------------------
-- Privileges: explicit grants (nothing is exposed to anonymous visitors)
-- ---------------------------------------------------------------------------
revoke all on all tables in schema public from anon, authenticated;

grant select on
  public.countries, public.universities, public.programmes, public.admission_cycles,
  public.sources, public.admission_facts, public.current_admission_facts,
  public.change_history, public.monitoring_runs
to authenticated;

-- Admin manual management of the catalogue (row policies below restrict to admins).
grant insert, update, delete on
  public.countries, public.universities, public.programmes,
  public.admission_cycles, public.sources
to authenticated;
grant insert, update on public.admission_facts to authenticated;

grant select on public.source_snapshots to authenticated;

grant select on public.profiles to authenticated;
-- Users may edit only these columns of their own profile (never their role).
grant update (full_name, nationality, residence_country) on public.profiles to authenticated;

grant select, insert, update, delete on public.user_programmes to authenticated;

grant all on all tables in schema public to service_role;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.countries enable row level security;
alter table public.universities enable row level security;
alter table public.programmes enable row level security;
alter table public.admission_cycles enable row level security;
alter table public.sources enable row level security;
alter table public.source_snapshots enable row level security;
alter table public.admission_facts enable row level security;
alter table public.change_history enable row level security;
alter table public.monitoring_runs enable row level security;
alter table public.user_programmes enable row level security;

-- Profiles: own row; admins can see everyone.
create policy "profiles: read own or admin" on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or (select public.is_admin()));
create policy "profiles: update own" on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- Shared catalogue: every signed-in user reads; only admins write.
do $$
declare t text;
begin
  foreach t in array array[
    'countries', 'universities', 'programmes', 'admission_cycles', 'sources',
    'admission_facts', 'change_history', 'monitoring_runs'
  ] loop
    execute format(
      'create policy "%1$s: read" on public.%1$I for select to authenticated using (true)', t);
  end loop;

  foreach t in array array[
    'countries', 'universities', 'programmes', 'admission_cycles', 'sources'
  ] loop
    execute format(
      'create policy "%1$s: admin insert" on public.%1$I for insert to authenticated with check ((select public.is_admin()))', t);
    execute format(
      'create policy "%1$s: admin update" on public.%1$I for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()))', t);
    execute format(
      'create policy "%1$s: admin delete" on public.%1$I for delete to authenticated using ((select public.is_admin()))', t);
  end loop;
end;
$$;

create policy "admission_facts: admin insert" on public.admission_facts
  for insert to authenticated with check ((select public.is_admin()));
create policy "admission_facts: admin update" on public.admission_facts
  for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- Raw page snapshots are large; only admins browse them in the app.
create policy "source_snapshots: admin read" on public.source_snapshots
  for select to authenticated using ((select public.is_admin()));

-- Tracked programmes: owner only.
create policy "user_programmes: own rows" on public.user_programmes
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
