-- 007_ai_requests_insert_rls.sql
-- Allow authenticated users (teachers) to log their own AI requests.
drop policy if exists "ai_requests_insert_own" on public.ai_requests;
create policy "ai_requests_insert_own"
on public.ai_requests
for insert
to authenticated
with check (teacher_id = auth.uid());

drop policy if exists "ai_requests_select_own" on public.ai_requests;
create policy "ai_requests_select_own"
on public.ai_requests
for select
to authenticated
using (teacher_id = auth.uid());
