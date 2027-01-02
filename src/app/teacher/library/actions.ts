"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

export type GenerationKind = "mcq" | "coding" | "essay";
export type AiPurpose =
  | "generate_mcq"
  | "generate_coding"
  | "generate_essay"
  | "code_test"
  | "grade_coding"
  | "grade_essay";

export interface GenerationRow {
  id: string;
  teacher_id: string;
  material_id: string | null;
  parent_id: string | null;
  kind: GenerationKind;
  title: string;
  version: number;
  payload: Record<string, unknown>;
  model_name: string | null;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
}

export async function logAiRequest(params: {
  teacherId: string | null;
  attemptId?: string | null;
  purpose: AiPurpose;
  modelName: string;
  status: "ok" | "rate_limited" | "error";
  errorMessage?: string | null;
}) {
  const supabase = await createClient();
  const { error } = await supabase.from("ai_requests").insert({
    teacher_id: params.teacherId,
    attempt_id: params.attemptId ?? null,
    purpose: params.purpose,
    model_name: params.modelName,
    status: params.status,
    error_message: params.errorMessage ?? null,
  });
  if (error) {
    console.warn("[ai_requests] failed to log:", error.message);
  }
}

export async function saveGeneration(params: {
  teacherId: string;
  materialId?: string | null;
  parentId?: string | null;
  kind: GenerationKind;
  title: string;
  version?: number;
  payload: Record<string, unknown>;
  modelName?: string | null;
}): Promise<{ id: string } | { error: string }> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("generations")
    .insert({
      teacher_id: params.teacherId,
      material_id: params.materialId ?? null,
      parent_id: params.parentId ?? null,
      kind: params.kind,
      title: params.title.trim() || `Untitled ${params.kind}`,
      version: params.version ?? 1,
      payload: params.payload,
      model_name: params.modelName ?? null,
    })
    .select("id")
    .single();

  if (error || !data) {
    return { error: error?.message ?? "Failed to save generation." };
  }

  revalidatePath("/teacher/library");
  return { id: data.id };
}

async function requireTeacher() {
  const supabase = await createClient();
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user) {
    return { error: "You must be signed in." as const, supabase: null, userId: null };
  }
  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", userData.user.id)
    .maybeSingle();

  if (profile?.role !== "teacher") {
    return { error: "Only teachers can manage the library." as const, supabase: null, userId: null };
  }
  return { error: null, supabase, userId: userData.user.id };
}

export async function updateGenerationAction(input: {
  id: string;
  title: string;
  payloadJson: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const auth = await requireTeacher();
  if (auth.error || !auth.supabase || !auth.userId) {
    return { ok: false, error: auth.error ?? "Unauthorized." };
  }

  const title = input.title.trim();
  if (!title) return { ok: false, error: "Title cannot be empty." };

  let parsedPayload: Record<string, unknown>;
  try {
    const val = JSON.parse(input.payloadJson);
    if (!val || typeof val !== "object" || Array.isArray(val)) {
      return { ok: false, error: "Payload must be a JSON object." };
    }
    parsedPayload = val as Record<string, unknown>;
  } catch {
    return { ok: false, error: "Invalid JSON in payload." };
  }

  const { error } = await auth.supabase
    .from("generations")
    .update({
      title,
      payload: parsedPayload,
      updated_at: new Date().toISOString(),
    })
    .eq("id", input.id)
    .eq("teacher_id", auth.userId);

  if (error) return { ok: false, error: error.message };

  revalidatePath("/teacher/library");
  return { ok: true };
}

export async function archiveGenerationAction(
  id: string,
  archive: boolean
): Promise<{ ok: true } | { ok: false; error: string }> {
  const auth = await requireTeacher();
  if (auth.error || !auth.supabase || !auth.userId) {
    return { ok: false, error: auth.error ?? "Unauthorized." };
  }

  const { error } = await auth.supabase
    .from("generations")
    .update({
      archived_at: archive ? new Date().toISOString() : null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .eq("teacher_id", auth.userId);

  if (error) return { ok: false, error: error.message };

  revalidatePath("/teacher/library");
  revalidatePath("/teacher/exams");
  return { ok: true };
}

/**
 * Duplicates / reuses a saved generation with NO AI call and NO row added to ai_requests.
 */
export async function duplicateGenerationAction(
  id: string
): Promise<{ ok: true; newId: string } | { ok: false; error: string }> {
  const auth = await requireTeacher();
  if (auth.error || !auth.supabase || !auth.userId) {
    return { ok: false, error: auth.error ?? "Unauthorized." };
  }

  const { data: source, error: fetchError } = await auth.supabase
    .from("generations")
    .select("*")
    .eq("id", id)
    .eq("teacher_id", auth.userId)
    .maybeSingle();

  if (fetchError || !source) {
    return { ok: false, error: "Saved output not found." };
  }

  const { data: created, error: insertError } = await auth.supabase
    .from("generations")
    .insert({
      teacher_id: auth.userId,
      material_id: source.material_id,
      parent_id: source.parent_id ?? source.id,
      kind: source.kind,
      title: `${source.title} (Copy)`,
      version: 1,
      payload: source.payload,
      model_name: source.model_name,
    })
    .select("id")
    .single();

  if (insertError || !created) {
    return { ok: false, error: insertError?.message ?? "Failed to duplicate output." };
  }

  revalidatePath("/teacher/library");
  return { ok: true, newId: created.id };
}

export async function deleteGenerationAction(
  id: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const auth = await requireTeacher();
  if (auth.error || !auth.supabase || !auth.userId) {
    return { ok: false, error: auth.error ?? "Unauthorized." };
  }

  const { error } = await auth.supabase
    .from("generations")
    .delete()
    .eq("id", id)
    .eq("teacher_id", auth.userId);

  if (error) return { ok: false, error: error.message };

  revalidatePath("/teacher/library");
  return { ok: true };
}
