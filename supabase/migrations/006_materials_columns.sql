-- 006_materials_columns.sql: Ensure materials table has columns expected by teacher/materials

alter table public.materials add column if not exists title text;
alter table public.materials add column if not exists storage_path text;
alter table public.materials add column if not exists mime_type text;
alter table public.materials add column if not exists size_bytes bigint;
alter table public.materials add column if not exists extracted_text text;
