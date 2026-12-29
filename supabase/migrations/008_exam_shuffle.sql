alter table public.exams
  add column if not exists shuffle_questions boolean not null default false;
