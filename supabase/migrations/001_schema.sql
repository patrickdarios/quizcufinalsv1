-- 001_schema.sql: QuizCU core tables, constraints, and indexes

create extension if not exists "pgcrypto";

-- 1. teacher_allowlist
create table if not exists public.teacher_allowlist (
  email text primary key check (position('@' in email) > 1),
  note text,
  added_at timestamptz not null default now()
);

-- 2. profiles
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  full_name text,
  role text not null default 'student' check (role in ('teacher', 'student')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3. classrooms
create table if not exists public.classrooms (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  name text not null check (char_length(trim(name)) > 0),
  section text,
  join_code text not null unique check (char_length(trim(join_code)) >= 6),
  created_at timestamptz not null default now()
);
create index if not exists idx_classrooms_teacher on public.classrooms(teacher_id);

-- 4. enrollments
create table if not exists public.enrollments (
  id uuid primary key default gen_random_uuid(),
  classroom_id uuid not null references public.classrooms(id) on delete cascade,
  student_email text not null check (position('@' in student_email) > 1),
  student_id uuid references public.profiles(id) on delete set null,
  added_by text not null default 'code' check (added_by in ('teacher', 'code')),
  created_at timestamptz not null default now(),
  unique (classroom_id, student_email)
);
create index if not exists idx_enrollments_student_id on public.enrollments(student_id);
create index if not exists idx_enrollments_student_email on public.enrollments(lower(student_email));

-- 5. materials
create table if not exists public.materials (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  file_name text not null,
  file_type text not null check (file_type in ('pdf', 'docx', 'pptx')),
  storage_path text not null unique,
  extracted_text text,
  has_readable_text boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists idx_materials_teacher on public.materials(teacher_id);

-- 6. generations
create table if not exists public.generations (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  material_id uuid references public.materials(id) on delete set null,
  parent_id uuid references public.generations(id) on delete set null,
  kind text not null check (kind in ('mcq', 'coding', 'essay')),
  title text not null,
  version integer not null default 1 check (version >= 1),
  payload jsonb not null,
  model_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_generations_teacher_kind on public.generations(teacher_id, kind);

-- 7. exams (student-safe content only; no answer keys or rubrics)
create table if not exists public.exams (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  generation_id uuid references public.generations(id) on delete set null,
  linked_coding_exam_id uuid references public.exams(id) on delete set null,
  type text not null check (type in ('mcq', 'coding', 'essay')),
  title text not null check (char_length(trim(title)) > 0),
  instructions text not null default '',
  content jsonb not null default '{}'::jsonb,
  allowed_languages text[] not null default '{}',
  starter_code text,
  max_points numeric(6,2) not null default 100 check (max_points > 0),
  block_paste boolean not null default true,
  test_cooldown_seconds integer not null default 30 check (test_cooldown_seconds >= 0),
  max_tests integer not null default 10 check (max_tests >= 0),
  created_at timestamptz not null default now()
);
create index if not exists idx_exams_teacher on public.exams(teacher_id);

-- 8. exam_keys (answer keys & rubrics isolated from students)
create table if not exists public.exam_keys (
  exam_id uuid primary key references public.exams(id) on delete cascade,
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  answer_key jsonb,
  rubric jsonb,
  updated_at timestamptz not null default now()
);

-- 9. exam_postings
create table if not exists public.exam_postings (
  id uuid primary key default gen_random_uuid(),
  exam_id uuid not null references public.exams(id) on delete cascade,
  classroom_id uuid not null references public.classrooms(id) on delete cascade,
  duration_minutes integer not null check (duration_minutes > 0),
  opens_at timestamptz not null,
  closes_at timestamptz not null,
  created_at timestamptz not null default now(),
  check (closes_at > opens_at),
  unique (exam_id, classroom_id)
);
create index if not exists idx_postings_classroom on public.exam_postings(classroom_id);
create index if not exists idx_postings_window on public.exam_postings(opens_at, closes_at);

-- 10. attempts
create table if not exists public.attempts (
  id uuid primary key default gen_random_uuid(),
  posting_id uuid not null references public.exam_postings(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  started_at timestamptz not null default now(),
  deadline_at timestamptz not null,
  submitted_at timestamptz,
  status text not null default 'in_progress' check (status in ('in_progress', 'submitted', 'auto_submitted', 'blank')),
  selected_language text,
  draft jsonb not null default '{}'::jsonb,
  test_count integer not null default 0 check (test_count >= 0),
  last_test_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (posting_id, student_id)
);
create index if not exists idx_attempts_student on public.attempts(student_id);
create index if not exists idx_attempts_posting on public.attempts(posting_id);

-- 11. integrity_events
create table if not exists public.integrity_events (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references public.attempts(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  event_type text not null check (event_type in ('departure', 'paste_blocked')),
  detail text,
  occurred_at timestamptz not null default now()
);
create index if not exists idx_integrity_attempt on public.integrity_events(attempt_id, occurred_at);

-- 12. evaluations
create table if not exists public.evaluations (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null unique references public.attempts(id) on delete cascade,
  grading_status text not null default 'pending' check (grading_status in ('pending', 'waiting_to_grade', 'ai_suggested', 'reviewed', 'released', 'blank')),
  ai_scores jsonb,
  ai_feedback text,
  ai_needs_review boolean not null default false,
  ai_model text,
  ai_graded_at timestamptz,
  teacher_scores jsonb,
  final_score numeric(6,2) check (final_score is null or final_score >= 0),
  released_at timestamptz,
  updated_at timestamptz not null default now()
);

-- 13. ai_requests
create table if not exists public.ai_requests (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid references public.profiles(id) on delete set null,
  attempt_id uuid references public.attempts(id) on delete set null,
  purpose text not null check (purpose in ('generate_mcq', 'generate_coding', 'generate_essay', 'code_test', 'grade_coding', 'grade_essay')),
  model_name text not null,
  status text not null check (status in ('ok', 'rate_limited', 'error')),
  error_message text,
  created_at timestamptz not null default now()
);
create index if not exists idx_ai_requests_created on public.ai_requests(created_at desc);
