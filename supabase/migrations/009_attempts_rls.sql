-- 009_attempts_rls.sql: Allow students to select, insert, and update their own attempts

drop policy if exists "attempts_select_own" on public.attempts;
create policy "attempts_select_own"
  on public.attempts
  for select
  to authenticated
  using (student_id = auth.uid());

drop policy if exists "attempts_insert_own" on public.attempts;
create policy "attempts_insert_own"
  on public.attempts
  for insert
  to authenticated
  with check (student_id = auth.uid());

drop policy if exists "attempts_update_own" on public.attempts;
create policy "attempts_update_own"
  on public.attempts
  for update
  to authenticated
  using (student_id = auth.uid())
  with check (student_id = auth.uid());
