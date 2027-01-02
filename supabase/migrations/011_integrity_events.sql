-- 011_integrity_events.sql: Append-only integrity flag log (no automatic penalty)
create table if not exists public.integrity_events (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references public.attempts(id) on delete cascade,
  student_id uuid not null references auth.users(id) on delete cascade,
  event_type text not null check (
    event_type in ('tab_hidden', 'window_blur', 'fullscreen_exit', 'page_unload')
  ),
  created_at timestamptz not null default now()
);

create index if not exists idx_integrity_events_attempt_id
  on public.integrity_events(attempt_id);

alter table public.integrity_events enable row level security;

-- Students can insert ONLY their own events (for their own attempt)
drop policy if exists "integrity_insert_own" on public.integrity_events;
create policy "integrity_insert_own"
  on public.integrity_events
  for insert
  with check (
    student_id = auth.uid()
    and exists (
      select 1 from public.attempts a
      where a.id = attempt_id and a.student_id = auth.uid()
    )
  );

-- Students can read ONLY their own events (cannot update or delete!)
drop policy if exists "integrity_select_own" on public.integrity_events;
create policy "integrity_select_own"
  on public.integrity_events
  for select
  using (student_id = auth.uid());

-- Teachers can read events for exams they own
drop policy if exists "integrity_select_teacher" on public.integrity_events;
create policy "integrity_select_teacher"
  on public.integrity_events
  for select
  using (
    exists (
      select 1
      from public.attempts a
      join public.exam_postings ep on ep.id = a.posting_id
      join public.exams e on e.id = ep.exam_id
      where a.id = attempt_id and e.teacher_id = auth.uid()
    )
  );

-- Explicit deny for student UPDATE/DELETE (RLS has no update/delete policy, so both are blocked)
