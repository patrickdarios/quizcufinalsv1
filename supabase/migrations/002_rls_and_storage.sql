-- 002_rls_and_storage.sql: RLS on all 13 tables + private materials bucket

-- Helper functions (security definer so policies avoid recursion)
create or replace function public.is_teacher()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'teacher'
  );
$$;

create or replace function public.current_user_email()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select lower(email) from public.profiles where id = auth.uid();
$$;

-- Enable RLS on every table
alter table public.teacher_allowlist enable row level security;
alter table public.profiles enable row level security;
alter table public.classrooms enable row level security;
alter table public.enrollments enable row level security;
alter table public.materials enable row level security;
alter table public.generations enable row level security;
alter table public.exams enable row level security;
alter table public.exam_keys enable row level security;
alter table public.exam_postings enable row level security;
alter table public.attempts enable row level security;
alter table public.integrity_events enable row level security;
alter table public.evaluations enable row level security;
alter table public.ai_requests enable row level security;

-- 1. teacher_allowlist: no client access (managed in Supabase dashboard / server secret key)
-- (No policies = denied for all anon & authenticated users)

-- 2. profiles: users can read their own profile only; role changes happen on server only
create policy "profiles_select_own"
  on public.profiles for select
  using (auth.uid() = id);

-- 3. classrooms: teachers manage their own; enrolled students can read
create policy "classrooms_teacher_all"
  on public.classrooms for all
  using (public.is_teacher() and teacher_id = auth.uid())
  with check (public.is_teacher() and teacher_id = auth.uid());

create policy "classrooms_student_select"
  on public.classrooms for select
  using (
    exists (
      select 1 from public.enrollments e
      where e.classroom_id = classrooms.id
        and (e.student_id = auth.uid() or lower(e.student_email) = public.current_user_email())
    )
  );

-- 4. enrollments: teachers manage for their classrooms; students read their own
create policy "enrollments_teacher_all"
  on public.enrollments for all
  using (
    exists (
      select 1 from public.classrooms c
      where c.id = enrollments.classroom_id and c.teacher_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.classrooms c
      where c.id = enrollments.classroom_id and c.teacher_id = auth.uid()
    )
  );

create policy "enrollments_student_select_own"
  on public.enrollments for select
  using (
    student_id = auth.uid()
    or lower(student_email) = public.current_user_email()
  );

-- 5. materials: teacher owns; students have no access
create policy "materials_teacher_all"
  on public.materials for all
  using (public.is_teacher() and teacher_id = auth.uid())
  with check (public.is_teacher() and teacher_id = auth.uid());

-- 6. generations: teacher owns; students have no access
create policy "generations_teacher_all"
  on public.generations for all
  using (public.is_teacher() and teacher_id = auth.uid())
  with check (public.is_teacher() and teacher_id = auth.uid());

-- 7. exams: teachers manage their own; enrolled students can read posted exams during window
create policy "exams_teacher_all"
  on public.exams for all
  using (public.is_teacher() and teacher_id = auth.uid())
  with check (public.is_teacher() and teacher_id = auth.uid());

create policy "exams_student_select_posted"
  on public.exams for select
  using (
    exists (
      select 1
      from public.exam_postings p
      join public.enrollments e on e.classroom_id = p.classroom_id
      where p.exam_id = exams.id
        and (e.student_id = auth.uid() or lower(e.student_email) = public.current_user_email())
    )
  );

-- 8. exam_keys: teacher owns; students CANNOT read answer keys or rubrics
create policy "exam_keys_teacher_all"
  on public.exam_keys for all
  using (public.is_teacher() and teacher_id = auth.uid())
  with check (public.is_teacher() and teacher_id = auth.uid());

-- 9. exam_postings: teachers manage for their exams; enrolled students can read
create policy "postings_teacher_all"
  on public.exam_postings for all
  using (
    exists (
      select 1 from public.exams ex
      where ex.id = exam_postings.exam_id and ex.teacher_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.exams ex
      where ex.id = exam_postings.exam_id and ex.teacher_id = auth.uid()
    )
  );

create policy "postings_student_select"
  on public.exam_postings for select
  using (
    exists (
      select 1 from public.enrollments e
      where e.classroom_id = exam_postings.classroom_id
        and (e.student_id = auth.uid() or lower(e.student_email) = public.current_user_email())
    )
  );

-- 10. attempts: students read their own; teachers read for their exams (writes go through server routes)
create policy "attempts_student_select_own"
  on public.attempts for select
  using (student_id = auth.uid());

create policy "attempts_teacher_select"
  on public.attempts for select
  using (
    exists (
      select 1
      from public.exam_postings p
      join public.exams ex on ex.id = p.exam_id
      where p.id = attempts.posting_id and ex.teacher_id = auth.uid()
    )
  );

-- 11. integrity_events: students read their own; teachers read for their exams (no student update/delete)
create policy "integrity_student_select_own"
  on public.integrity_events for select
  using (student_id = auth.uid());

create policy "integrity_teacher_select"
  on public.integrity_events for select
  using (
    exists (
      select 1
      from public.attempts a
      join public.exam_postings p on p.id = a.posting_id
      join public.exams ex on ex.id = p.exam_id
      where a.id = integrity_events.attempt_id and ex.teacher_id = auth.uid()
    )
  );

-- 12. evaluations: teachers manage for their exams; students read ONLY after release
create policy "evaluations_teacher_all"
  on public.evaluations for all
  using (
    exists (
      select 1
      from public.attempts a
      join public.exam_postings p on p.id = a.posting_id
      join public.exams ex on ex.id = p.exam_id
      where a.id = evaluations.attempt_id and ex.teacher_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1
      from public.attempts a
      join public.exam_postings p on p.id = a.posting_id
      join public.exams ex on ex.id = p.exam_id
      where a.id = evaluations.attempt_id and ex.teacher_id = auth.uid()
    )
  );

create policy "evaluations_student_select_released"
  on public.evaluations for select
  using (
    released_at is not null
    and exists (
      select 1 from public.attempts a
      where a.id = evaluations.attempt_id and a.student_id = auth.uid()
    )
  );

-- 13. ai_requests: teachers can read their own logs; writes happen server-side only
create policy "ai_requests_teacher_select_own"
  on public.ai_requests for select
  using (public.is_teacher() and teacher_id = auth.uid());

-- Private storage bucket for teacher materials
insert into storage.buckets (id, name, public)
values ('materials', 'materials', false)
on conflict (id) do update set public = false;

create policy "materials_storage_teacher_select"
  on storage.objects for select
  using (
    bucket_id = 'materials'
    and public.is_teacher()
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "materials_storage_teacher_insert"
  on storage.objects for insert
  with check (
    bucket_id = 'materials'
    and public.is_teacher()
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "materials_storage_teacher_delete"
  on storage.objects for delete
  using (
    bucket_id = 'materials'
    and public.is_teacher()
    and (storage.foldername(name))[1] = auth.uid()::text
  );
