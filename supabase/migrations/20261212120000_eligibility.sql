-- Phase 6: eligibility checks.
--
-- requirement_rules: what the AI read from a programme's requirement facts
--   (GPA, background, English, tests), stored once per set of fact versions and
--   shared by all users. It describes the programme, never a student.
-- eligibility_evaluations: one current result per user and programme, written
--   by the background job; users can only read their own.

create type public.eligibility_status as enum (
  'MEETS', 'LIKELY_MEETS', 'REQUIRES_VERIFICATION', 'INFORMATION_UNAVAILABLE',
  'NEEDS_YOUR_INFO', 'LIKELY_DOES_NOT_MEET', 'DOES_NOT_MEET'
);

create table public.requirement_rules (
  id uuid primary key default gen_random_uuid(),
  programme_id uuid not null references public.programmes (id) on delete cascade,
  -- sha256 of the parser version and the sorted fact ids the rules were read from.
  input_hash text not null,
  fact_ids uuid[] not null,
  parser_version text not null,
  rules jsonb not null,
  created_at timestamptz not null default now(),
  unique (programme_id, input_hash)
);

alter table public.requirement_rules enable row level security;
grant select on public.requirement_rules to authenticated;
create policy "Signed-in users can read requirement rules"
  on public.requirement_rules for select to authenticated using (true);

create table public.eligibility_evaluations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  programme_id uuid not null references public.programmes (id) on delete cascade,
  -- Inputs of the last evaluation: which profile version and which rules.
  profile_id uuid references public.academic_profiles (id) on delete set null,
  rules_id uuid references public.requirement_rules (id) on delete set null,
  engine_version text,
  -- Null until the first check has run.
  overall public.eligibility_status,
  -- { results: [...], requirements: [...] } as written by the job.
  results jsonb not null default '{}'::jsonb,
  requested_at timestamptz not null default now(),
  evaluated_at timestamptz,
  error text,
  unique (user_id, programme_id)
);

create index eligibility_evaluations_programme_idx on public.eligibility_evaluations (programme_id);

alter table public.eligibility_evaluations enable row level security;
grant select on public.eligibility_evaluations to authenticated;
create policy "Users read their own eligibility"
  on public.eligibility_evaluations for select to authenticated
  using (user_id = (select auth.uid()));
-- No insert/update/delete for users: the background job writes with the service key.

grant all on public.requirement_rules, public.eligibility_evaluations to service_role;
