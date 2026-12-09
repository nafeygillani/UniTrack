-- Supabase grants every new table in public to anon and authenticated by
-- default. The initial schema revoked that for its own tables only, so the
-- reports and notifications tables were fully writable by their owners
-- (RLS still limited rows to the owner, but not columns). Remove those
-- default grants and re-apply the intended column-level ones.

revoke all on public.reports, public.notifications from anon, authenticated;

grant select, delete on public.reports to authenticated;
grant insert (kind, scope_id, title) on public.reports to authenticated;

grant select on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;

-- Future tables start with no access for anon/authenticated: each migration
-- grants what it needs explicitly.
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated;
