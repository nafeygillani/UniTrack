-- A degree in progress has two credit totals: what the degree requires
-- (total_credit_hours, e.g. 135) and what the student has completed so far
-- (completed_credit_hours, e.g. 108 after six semesters).
alter table public.academic_profiles
  add column completed_credit_hours numeric(6, 1) check (completed_credit_hours >= 0),
  add constraint academic_profiles_completed_within_total check (
    completed_credit_hours is null or total_credit_hours is null or completed_credit_hours <= total_credit_hours
  );

comment on column public.academic_profiles.total_credit_hours is 'Credit hours the degree requires in total.';
comment on column public.academic_profiles.completed_credit_hours is 'Credit hours completed so far.';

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
    graduation_status, graduation_date, cgpa, grading_scale, total_credit_hours, completed_credit_hours,
    ects_stated, ects_stated_source, source_document_ids, notes
  ) values (
    uid, next_version,
    nullif(trim(p ->> 'degree_name'), ''), nullif(trim(p ->> 'university_name'), ''),
    nullif(trim(p ->> 'university_country'), ''), (p ->> 'degree_duration_years')::numeric,
    nullif(p ->> 'graduation_status', ''), (p ->> 'graduation_date')::date,
    (p ->> 'cgpa')::numeric, (p ->> 'grading_scale')::numeric, (p ->> 'total_credit_hours')::numeric,
    (p ->> 'completed_credit_hours')::numeric,
    (p ->> 'ects_stated')::numeric, nullif(trim(p ->> 'ects_stated_source'), ''), doc_ids,
    nullif(trim(p ->> 'notes'), '')
  ) returning id into new_id;

  insert into public.academic_courses (profile_id, user_id, position, code, name, term, credits, theory_credits, lab_credits, grade, grade_points, category, category_confirmed)
  select new_id, uid, c.ord::integer,
    nullif(trim(c.value ->> 'code'), ''), trim(c.value ->> 'name'), nullif(trim(c.value ->> 'term'), ''),
    (c.value ->> 'credits')::numeric, (c.value ->> 'theory_credits')::numeric, (c.value ->> 'lab_credits')::numeric,
    nullif(trim(c.value ->> 'grade'), ''), (c.value ->> 'grade_points')::numeric,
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
