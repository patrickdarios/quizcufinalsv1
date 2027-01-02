-- Add optional archived_at column to public.generations for soft archiving
alter table public.generations
  add column if not exists archived_at timestamptz;
