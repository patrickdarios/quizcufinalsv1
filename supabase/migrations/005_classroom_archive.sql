-- 005_classroom_archive.sql: Add soft-archive support to classrooms

alter table public.classrooms
  add column if not exists archived_at timestamptz;

create index if not exists idx_classrooms_teacher_archived
  on public.classrooms(teacher_id, archived_at);
