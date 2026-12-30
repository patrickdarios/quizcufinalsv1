-- 010_essay_link.sql: Link an essay exam to a prerequisite coding exam
alter table public.exams
  add column if not exists linked_exam_id uuid references public.exams(id) on delete set null;
