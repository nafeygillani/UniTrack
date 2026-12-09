-- "Add a programme by URL": signed-in users add programmes to the shared catalogue.
-- Universities and countries they bring in are marked unverified until an admin checks them.

alter table public.countries
  add column is_verified boolean not null default true,
  add column submitted_by uuid references auth.users (id) on delete set null;

alter table public.universities
  add column is_verified boolean not null default true,
  add column submitted_by uuid references auth.users (id) on delete set null;

-- Saves a submitted programme in one transaction: its country and university when
-- they are new, the programme (UNVERIFIED), its sources and admission cycles, and
-- the submitter's tracking row. Called by the server (service role) after it has
-- authenticated the user and validated the input; users cannot call it directly.
--
-- p: {
--   user_id, official_url,
--   country: { iso_code, name },
--   university: { id } | { name, short_name, slug, city, official_website },
--   programme: { name, slug, degree_class, degree_type, language, is_fully_english,
--                ects_total, duration_text, fields, campus },
--   sources: [{ url, source_type, label, origin }],
--   cycles: [{ academic_year, intake_label, is_current }]
-- }
create or replace function public.add_submitted_programme(p jsonb)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user uuid := (p ->> 'user_id')::uuid;
  v_country uuid;
  v_university uuid;
  v_programme uuid;
  v_item jsonb;
begin
  if v_user is null then
    raise exception 'user_id is required';
  end if;

  select id into v_country from public.countries where iso_code = p -> 'country' ->> 'iso_code';
  if v_country is null then
    insert into public.countries (iso_code, name, is_verified, submitted_by)
    values (p -> 'country' ->> 'iso_code', p -> 'country' ->> 'name', false, v_user)
    returning id into v_country;
  end if;

  if nullif(p -> 'university' ->> 'id', '') is not null then
    select id into v_university
      from public.universities
      where id = (p -> 'university' ->> 'id')::uuid and country_id = v_country;
    if v_university is null then
      raise exception 'The chosen university is not in the chosen country';
    end if;
  else
    insert into public.universities (
      country_id, name, short_name, slug, city, official_website, is_verified, submitted_by
    )
    values (
      v_country,
      p -> 'university' ->> 'name',
      nullif(p -> 'university' ->> 'short_name', ''),
      p -> 'university' ->> 'slug',
      nullif(p -> 'university' ->> 'city', ''),
      nullif(p -> 'university' ->> 'official_website', ''),
      false,
      v_user
    )
    returning id into v_university;
  end if;

  insert into public.programmes (
    university_id, name, slug, degree_level, degree_type, degree_class, language,
    is_fully_english, ects_total, duration_text, fields, campus, official_url, status, submitted_by
  )
  values (
    v_university,
    p -> 'programme' ->> 'name',
    p -> 'programme' ->> 'slug',
    'MASTER',
    (p -> 'programme' ->> 'degree_type')::public.degree_type,
    nullif(p -> 'programme' ->> 'degree_class', ''),
    coalesce(nullif(p -> 'programme' ->> 'language', ''), 'English'),
    (p -> 'programme' ->> 'is_fully_english')::boolean,
    (p -> 'programme' ->> 'ects_total')::integer,
    nullif(p -> 'programme' ->> 'duration_text', ''),
    coalesce(array(select jsonb_array_elements_text(p -> 'programme' -> 'fields')), '{}'),
    nullif(p -> 'programme' ->> 'campus', ''),
    p ->> 'official_url',
    'UNVERIFIED',
    v_user
  )
  returning id into v_programme;

  for v_item in select * from jsonb_array_elements(coalesce(p -> 'sources', '[]'::jsonb)) loop
    insert into public.sources (programme_id, url, source_type, label, origin)
    values (
      v_programme,
      v_item ->> 'url',
      (v_item ->> 'source_type')::public.source_type,
      v_item ->> 'label',
      coalesce(v_item ->> 'origin', 'USER')
    )
    on conflict (programme_id, url) do nothing;
  end loop;

  for v_item in select * from jsonb_array_elements(coalesce(p -> 'cycles', '[]'::jsonb)) loop
    insert into public.admission_cycles (programme_id, academic_year, intake_label, applicant_category, is_current)
    values (
      v_programme,
      v_item ->> 'academic_year',
      v_item ->> 'intake_label',
      'NON_EU',
      (v_item ->> 'is_current')::boolean
    );
  end loop;

  insert into public.user_programmes (user_id, programme_id)
  values (v_user, v_programme)
  on conflict (user_id, programme_id) do nothing;

  return v_programme;
end;
$$;

revoke all on function public.add_submitted_programme(jsonb) from public, anon, authenticated;
grant execute on function public.add_submitted_programme(jsonb) to service_role;
