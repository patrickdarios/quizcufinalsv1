-- Add optional archived_at column to public.materials for soft archiving
alter table public.materials
  add column if not exists archived_at timestamptz;
