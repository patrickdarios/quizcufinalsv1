-- Add optional archived_at column to public.exams for soft archiving
alter table public.exams
  add column if not exists archived_at timestamptz;
