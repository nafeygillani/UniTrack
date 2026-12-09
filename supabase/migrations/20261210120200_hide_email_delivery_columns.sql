-- Email delivery details (emailed_at, email_error) are for the jobs only: provider
-- errors can quote addresses. Signed-in users read every other column.
revoke select on public.notifications from authenticated;
grant select (id, user_id, kind, title, body, href, programme_id, report_id, dedupe_key, read_at, created_at)
  on public.notifications to authenticated;
