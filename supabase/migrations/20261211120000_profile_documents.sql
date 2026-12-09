-- Phase 5: academic profile (versioned), courses, English tests, uploaded
-- documents and their AI extraction, and the private documents bucket.
--
-- Users never write profile rows directly: a confirmed profile is saved as a
-- whole new version through public.save_academic_profile(), so evaluations can
-- point at the exact version they used. AI-extracted data lives only in
-- user_documents.extracted until the user confirms it.

create type public.document_kind as enum (
  'TRANSCRIPT', 'DEGREE_CERTIFICATE', 'ENGLISH_TEST',
  'MATRIC', 'INTERMEDIATE', 'CV', 'RECOMMENDATION', 'OTHER'
);
-- NONE: stored only. QUEUED/RUNNING: extraction job. READY: draft waiting for
-- review. CONFIRMED: user saved it into the profile. DISMISSED: user discarded it.
create type public.extraction_status as enum ('NONE', 'QUEUED', 'RUNNING', 'READY', 'CONFIRMED', 'DISMISSED', 'FAILED');
create type public.course_category as enum (
  'MATHEMATICS', 'STATISTICS', 'COMPUTER_SCIENCE', 'PROGRAMMING', 'DATA_SCIENCE_AI',
  'ELECTRICAL_ENGINEERING', 'OTHER_ENGINEERING', 'PHYSICS', 'NATURAL_SCIENCES',
  'ECONOMICS_BUSINESS', 'SOCIAL_SCIENCES_HUMANITIES', 'LANGUAGES_COMMUNICATION', 'PROJECT_THESIS', 'OTHER'
);
create type public.english_test_type as enum ('IELTS', 'TOEFL_IBT', 'PTE', 'DUOLINGO', 'CAMBRIDGE', 'MOI', 'OTHER');

create table public.user_documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  kind public.document_kind not null,
  file_name text not null check (length(file_name) between 1 and 200),
  storage_path text not null unique,
  mime_type text not null check (mime_type in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')),
  size_bytes integer not null check (size_bytes between 1 and 10485760),
  extraction_status public.extraction_status not null default 'NONE',
  extracted jsonb,
  extraction_error text,
  uploaded_at timestamptz not null default now(),
  extracted_at timestamptz,
  reviewed_at timestamptz,
  -- Objects live under "<user id>/" in the documents bucket.
  constraint user_documents_path_owner check (storage_path like user_id::text || '/%')
);
create index user_documents_user_idx on public.user_documents (user_id, uploaded_at desc);

create table public.academic_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  version integer not null check (version > 0),
  is_current boolean not null default true,
  degree_name text,
  university_name text,
  university_country text,
  degree_duration_years numeric(3, 1) check (degree_duration_years > 0 and degree_duration_years <= 8),
  graduation_status text check (graduation_status in ('GRADUATED', 'EXPECTED')),
  graduation_date date,
  cgpa numeric(5, 2) check (cgpa >= 0),
  grading_scale numeric(5, 2) check (grading_scale > 0),
  total_credit_hours numeric(6, 1) check (total_credit_hours >= 0),
  -- Only when a document states an ECTS total; estimates are computed, never stored.
  ects_stated numeric(6, 1) check (ects_stated >= 0),
  ects_stated_source text,
  source_document_ids uuid[] not null default '{}',
  notes text check (length(notes) <= 2000),
  created_at timestamptz not null default now(),
  unique (user_id, version),
  check (cgpa is null or grading_scale is null or cgpa <= grading_scale)
);
create unique index academic_profiles_one_current on public.academic_profiles (user_id) where is_current;

create table public.academic_courses (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.academic_profiles (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  position integer not null,
  code text,
  name text not null check (length(name) between 1 and 300),
  term text,
  credits numeric(5, 1) check (credits >= 0),
  grade text,
  grade_points numeric(5, 2),
  category public.course_category not null default 'OTHER',
  category_confirmed boolean not null default false,
  unique (profile_id, position)
);
create index academic_courses_profile_idx on public.academic_courses (profile_id);

create table public.english_tests (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.academic_profiles (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  test_type public.english_test_type not null,
  overall numeric(5, 1),
  listening numeric(5, 1),
  reading numeric(5, 1),
  writing numeric(5, 1),
  speaking numeric(5, 1),
  test_date date,
  reference text,
  source_document_id uuid references public.user_documents (id) on delete set null
);
create index english_tests_profile_idx on public.english_tests (profile_id);

-- Access: read own rows; documents can be registered (stored-only or queued for
-- extraction), renamed/dismissed and deleted. Everything else via jobs or the RPC.
grant select, delete on public.user_documents to authenticated;
grant insert (kind, file_name, storage_path, mime_type, size_bytes, extraction_status) on public.user_documents to authenticated;
grant update (extraction_status, reviewed_at) on public.user_documents to authenticated;
grant select on public.academic_profiles, public.academic_courses, public.english_tests to authenticated;

alter table public.user_documents enable row level security;
alter table public.academic_profiles enable row level security;
alter table public.academic_courses enable row level security;
alter table public.english_tests enable row level security;

create policy "user_documents: read own" on public.user_documents
  for select to authenticated using (user_id = (select auth.uid()));
create policy "user_documents: register own" on public.user_documents
  for insert to authenticated
  with check (user_id = (select auth.uid()) and extraction_status in ('NONE', 'QUEUED'));
-- Users may only dismiss a draft (READY -> DISMISSED); confirming goes through the RPC.
create policy "user_documents: dismiss own draft" on public.user_documents
  for update to authenticated
  using (user_id = (select auth.uid()) and extraction_status in ('READY', 'FAILED'))
  with check (user_id = (select auth.uid()) and extraction_status = 'DISMISSED');
create policy "user_documents: delete own" on public.user_documents
  for delete to authenticated using (user_id = (select auth.uid()));

create policy "academic_profiles: read own" on public.academic_profiles
  for select to authenticated using (user_id = (select auth.uid()));
create policy "academic_courses: read own" on public.academic_courses
  for select to authenticated using (user_id = (select auth.uid()));
create policy "english_tests: read own" on public.english_tests
  for select to authenticated using (user_id = (select auth.uid()));

-- Saves a confirmed profile as a new current version, with its courses and
-- English tests, and marks the reviewed documents CONFIRMED. All or nothing.
create or replace function public.save_academic_profile(p jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  next_version integer;
  new_id uuid;
  doc_ids uuid[];
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if jsonb_typeof(coalesce(p -> 'courses', '[]'::jsonb)) <> 'array'
     or jsonb_typeof(coalesce(p -> 'english_tests', '[]'::jsonb)) <> 'array' then
    raise exception 'courses and english_tests must be arrays' using errcode = '22023';
  end if;
  if jsonb_array_length(coalesce(p -> 'courses', '[]'::jsonb)) > 150
     or jsonb_array_length(coalesce(p -> 'english_tests', '[]'::jsonb)) > 10 then
    raise exception 'too many rows' using errcode = '22023';
  end if;

  -- Only the caller's own documents can be cited.
  select coalesce(array_agg(d.id), '{}') into doc_ids
  from public.user_documents d
  where d.user_id = uid
    and d.id in (select (jsonb_array_elements_text(coalesce(p -> 'source_document_ids', '[]'::jsonb)))::uuid);

  perform pg_advisory_xact_lock(hashtext('academic_profile:' || uid::text));
  select coalesce(max(version), 0) + 1 into next_version from public.academic_profiles where user_id = uid;
  update public.academic_profiles set is_current = false where user_id = uid and is_current;

  insert into public.academic_profiles (
    user_id, version, degree_name, university_name, university_country, degree_duration_years,
    graduation_status, graduation_date, cgpa, grading_scale, total_credit_hours,
    ects_stated, ects_stated_source, source_document_ids, notes
  ) values (
    uid, next_version,
    nullif(trim(p ->> 'degree_name'), ''), nullif(trim(p ->> 'university_name'), ''),
    nullif(trim(p ->> 'university_country'), ''), (p ->> 'degree_duration_years')::numeric,
    nullif(p ->> 'graduation_status', ''), (p ->> 'graduation_date')::date,
    (p ->> 'cgpa')::numeric, (p ->> 'grading_scale')::numeric, (p ->> 'total_credit_hours')::numeric,
    (p ->> 'ects_stated')::numeric, nullif(trim(p ->> 'ects_stated_source'), ''), doc_ids,
    nullif(trim(p ->> 'notes'), '')
  ) returning id into new_id;

  insert into public.academic_courses (profile_id, user_id, position, code, name, term, credits, grade, grade_points, category, category_confirmed)
  select new_id, uid, c.ord::integer,
    nullif(trim(c.value ->> 'code'), ''), trim(c.value ->> 'name'), nullif(trim(c.value ->> 'term'), ''),
    (c.value ->> 'credits')::numeric, nullif(trim(c.value ->> 'grade'), ''), (c.value ->> 'grade_points')::numeric,
    coalesce((c.value ->> 'category')::public.course_category, 'OTHER'),
    coalesce((c.value ->> 'category_confirmed')::boolean, false)
  from jsonb_array_elements(coalesce(p -> 'courses', '[]'::jsonb)) with ordinality as c(value, ord);

  insert into public.english_tests (profile_id, user_id, test_type, overall, listening, reading, writing, speaking, test_date, reference, source_document_id)
  select new_id, uid, (t ->> 'test_type')::public.english_test_type,
    (t ->> 'overall')::numeric, (t ->> 'listening')::numeric, (t ->> 'reading')::numeric,
    (t ->> 'writing')::numeric, (t ->> 'speaking')::numeric, (t ->> 'test_date')::date,
    nullif(trim(t ->> 'reference'), ''),
    case when (t ->> 'source_document_id')::uuid = any (doc_ids) then (t ->> 'source_document_id')::uuid end
  from jsonb_array_elements(coalesce(p -> 'english_tests', '[]'::jsonb)) as t;

  update public.user_documents
  set extraction_status = 'CONFIRMED', reviewed_at = now()
  where user_id = uid and id = any (doc_ids) and extraction_status = 'READY';

  return new_id;
end;
$$;

revoke all on function public.save_academic_profile(jsonb) from public, anon;
grant execute on function public.save_academic_profile(jsonb) to authenticated;

-- Private bucket: PDF and images up to 10 MB, one folder per user.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('documents', 'documents', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy "documents bucket: read own" on storage.objects
  for select to authenticated
  using (bucket_id = 'documents' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "documents bucket: upload own" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'documents' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "documents bucket: delete own" on storage.objects
  for delete to authenticated
  using (bucket_id = 'documents' and (storage.foldername(name))[1] = (select auth.uid())::text);
