-- 003_fix_rls_recursion.sql: Break RLS policy recursion using SECURITY DEFINER helpers

create or replace function public.is_enrolled_in_classroom(p_classroom_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.enrollments e
    where e.classroom_id = p_classroom_id
      and (e.student_id = auth.uid() or lower(e.student_email) = public.current_user_email())
  );
$$;

create or replace function public.owns_classroom(p_classroom_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.classrooms c
    where c.id = p_classroom_id and c.teacher_id = auth.uid()
  );
$$;

create or replace function public.owns_exam(p_exam_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.exams ex
    where ex.id = p_exam_id and ex.teacher_id = auth.uid()
  );
$$;

-- Replace recursive classrooms policy
drop policy if exists "classrooms_student_select" on public.classrooms;
create policy "classrooms_student_select"
  on public.classrooms for select
  using (public.is_enrolled_in_classroom(id));

-- Replace recursive enrollments policy
drop policy if exists "enrollments_teacher_all" on public.enrollments;
create policy "enrollments_teacher_all"
  on public.enrollments for all
  using (public.owns_classroom(classroom_id))
  with check (public.owns_classroom(classroom_id));

-- Replace recursive exam_postings policies
drop policy if exists "postings_teacher_all" on public.exam_postings;
create policy "postings_teacher_all"
  on public.exam_postings for all
  using (public.owns_exam(exam_id))
  with check (public.owns_exam(exam_id));

drop policy if exists "postings_student_select" on public.exam_postings;
create policy "postings_student_select"
  on public.exam_postings for select
  using (public.is_enrolled_in_classroom(classroom_id));
