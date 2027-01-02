"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import {
  extractTextFromBuffer,
  getSupportedExtension,
} from "@/lib/materials/extract";

const MAX_FILE_BYTES = 15 * 1024 * 1024; // 15 MB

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
    return {
      error: "Only teachers can manage materials." as const,
      supabase: null,
      userId: null,
    };
  }

  return { error: null, supabase, userId: userData.user.id };
}

export async function registerAndExtractMaterialAction(input: {
  title: string;
  storagePath: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
}) {
  const auth = await requireTeacher();
  if (auth.error || !auth.supabase || !auth.userId) {
    return { error: auth.error ?? "Unauthorized." };
  }

  const ext = getSupportedExtension(input.originalName);
  if (!ext) {
    await auth.supabase.storage.from("materials").remove([input.storagePath]);
    return { error: "Unsupported file type. Upload a PDF, DOCX, or PPTX file." };
  }

  if (input.sizeBytes <= 0 || input.sizeBytes > MAX_FILE_BYTES) {
    await auth.supabase.storage.from("materials").remove([input.storagePath]);
    return { error: "File must be between 1 byte and 15 MB." };
  }

  if (!input.storagePath.startsWith(`${auth.userId}/`)) {
    return { error: "Invalid storage path." };
  }

  const { data: blob, error: downloadError } = await auth.supabase.storage
    .from("materials")
    .download(input.storagePath);

  if (downloadError || !blob) {
    return { error: `Could not read uploaded file: ${downloadError?.message ?? "Unknown error"}` };
  }

  let extractedText = "";
  let extractWarning: string | null = null;

  try {
    const arrayBuffer = await blob.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    extractedText = await extractTextFromBuffer(buffer, ext);

    if (!extractedText) {
      extractWarning =
        "No readable text found in this file (it may be scanned or image-only).";
    }
  } catch (err) {
    extractWarning = `Could not extract text: ${
      err instanceof Error ? err.message : "Unknown parsing error"
    }`;
  }

  const title = input.title.trim() || input.originalName;

  const { data, error: insertError } = await auth.supabase
    .from("materials")
    .insert({
      teacher_id: auth.userId,
      title,
      file_name: input.originalName,
      file_type: ext,
      storage_path: input.storagePath,
      mime_type: input.mimeType || `application/${ext}`,
      size_bytes: input.sizeBytes,
      extracted_text: extractedText || null,
    })
    .select(
      "id, title, storage_path, mime_type, size_bytes, extracted_text, archived_at, created_at"
    )
    .single();

  if (insertError) {
    await auth.supabase.storage.from("materials").remove([input.storagePath]);
    return { error: insertError.message };
  }

  revalidatePath("/teacher/materials");
  return {
    error: null,
    data,
    warning: extractWarning,
  };
}

export async function archiveMaterialAction(
  materialId: string,
  archive: boolean
) {
  const auth = await requireTeacher();
  if (auth.error || !auth.supabase || !auth.userId) {
    return { error: auth.error ?? "Unauthorized." };
  }

  const { error } = await auth.supabase
    .from("materials")
    .update({
      archived_at: archive ? new Date().toISOString() : null,
    })
    .eq("id", materialId)
    .eq("teacher_id", auth.userId);

  if (error) {
    return { error: error.message };
  }

  revalidatePath("/teacher/materials");
  return { error: null };
}

export async function deleteMaterialAction(materialId: string) {
  const auth = await requireTeacher();
  if (auth.error || !auth.supabase || !auth.userId) {
    return { error: auth.error ?? "Unauthorized." };
  }

  const { data: existing, error: fetchError } = await auth.supabase
    .from("materials")
    .select("id, storage_path")
    .eq("id", materialId)
    .eq("teacher_id", auth.userId)
    .maybeSingle();

  if (fetchError || !existing) {
    return { error: "Material not found or you do not own it." };
  }

  const { error: storageError } = await auth.supabase.storage
    .from("materials")
    .remove([existing.storage_path]);

  if (storageError) {
    return { error: `Could not delete file from storage: ${storageError.message}` };
  }

  const { error: deleteError } = await auth.supabase
    .from("materials")
    .delete()
    .eq("id", existing.id)
    .eq("teacher_id", auth.userId);

  if (deleteError) {
    return { error: deleteError.message };
  }

  revalidatePath("/teacher/materials");
  return { error: null };
}
