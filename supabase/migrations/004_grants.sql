-- 004_grants.sql: Grant table privileges to service_role and authenticated (RLS still enforces row access)

grant usage on schema public to service_role, authenticated;

-- Full server-side access for service_role (SUPABASE_SECRET_KEY)
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;

-- Authenticated users get table-level access; RLS policies restrict every row
-- teacher_allowlist stays strictly denied for authenticated and anon
grant select on public.profiles to authenticated;
grant select, insert, update, delete on
  public.classrooms,
  public.enrollments,
  public.materials,
  public.generations,
  public.exams,
  public.exam_keys,
  public.exam_postings,
  public.attempts,
  public.integrity_events,
  public.evaluations,
  public.ai_requests
to authenticated;
