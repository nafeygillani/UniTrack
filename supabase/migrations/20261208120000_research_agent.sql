-- Phase 3: admissions research agent.

-- Where a source came from. DISCOVERED = the agent added it from a link on another source.
alter table public.sources
  add column origin text not null default 'SEED'
    check (origin in ('SEED', 'DISCOVERED', 'USER', 'ADMIN')),
  add column discovered_from uuid references public.sources (id) on delete set null,
  -- Prompt/schema version the stored content_hash was read with; a new version re-reads unchanged pages.
  add column extractor_version text,
  add column last_error text;

-- What each run did, for review and cost tracking.
alter table public.monitoring_runs
  add column fetch_method text,
  add column prompt_tokens integer not null default 0,
  add column completion_tokens integer not null default 0,
  add column summary jsonb;

create index monitoring_runs_created_at_idx on public.monitoring_runs (created_at desc);

-- Replaces the current value of one (cycle, field) atomically: the old row is
-- superseded and the new one inserted in one transaction, so a failure never
-- leaves the field without a current value. Returns the new fact id.
create or replace function public.supersede_fact(p_old_id uuid, p_fact jsonb)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_new_id uuid;
  v_now timestamptz := now();
begin
  if p_old_id is not null then
    update public.admission_facts
      set superseded_at = v_now
      where id = p_old_id and superseded_at is null;
    if not found then
      raise exception 'Fact % is not current any more', p_old_id;
    end if;
  end if;

  insert into public.admission_facts (
    admission_cycle_id, field_key, value, display_value, status, source_id, snapshot_id,
    evidence_quote, note, retrieved_at, verified_at
  )
  values (
    (p_fact ->> 'admission_cycle_id')::uuid,
    p_fact ->> 'field_key',
    p_fact -> 'value',
    p_fact ->> 'display_value',
    (p_fact ->> 'status')::public.verification_status,
    (p_fact ->> 'source_id')::uuid,
    (p_fact ->> 'snapshot_id')::uuid,
    p_fact ->> 'evidence_quote',
    p_fact ->> 'note',
    coalesce((p_fact ->> 'retrieved_at')::timestamptz, v_now),
    (p_fact ->> 'verified_at')::timestamptz
  )
  returning id into v_new_id;

  if p_old_id is not null then
    update public.admission_facts set superseded_by = v_new_id where id = p_old_id;
  end if;

  return v_new_id;
end;
$$;

-- Only the research agent (service role) calls this.
revoke all on function public.supersede_fact(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.supersede_fact(uuid, jsonb) to service_role;
