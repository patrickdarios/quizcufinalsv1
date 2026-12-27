"use server";

import { randomBytes } from "crypto";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

function generateJoinCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = randomBytes(6);
  let code = "";
  for (let i = 0; i < bytes.length; i++) {
    code += alphabet[bytes[i] % alphabet.length];
  }
  return `QCU-${code}`;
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
    return { error: "Only teachers can manage classrooms." as const, supabase: null, userId: null };
  }

  return { error: null, supabase, userId: userData.user.id };
}

export async function createClassroomAction(input: {
  name: string;
  section?: string;
}) {
  const name = input.name.trim();
  const section = input.section?.trim() || null;

  if (!name) {
    return { error: "Class name is required." };
  }

  const auth = await requireTeacher();
  if (auth.error || !auth.supabase || !auth.userId) {
    return { error: auth.error ?? "Unauthorized." };
  }

  // Retry a few times in the rare case of a join_code collision
  for (let attempt = 0; attempt < 5; attempt++) {
    const joinCode = generateJoinCode();
    const { data, error } = await auth.supabase
      .from("classrooms")
      .insert({
        teacher_id: auth.userId,
        name,
        section,
        join_code: joinCode,
      })
      .select("id, name, section, join_code, archived_at, created_at")
      .single();

    if (!error) {
      revalidatePath("/teacher/classes");
      return { data, error: null };
    }

    if (error.code !== "23505") {
      return { error: error.message };
    }
  }

  return { error: "Could not generate a unique join code. Please try again." };
}

export async function renameClassroomAction(input: {
  classroomId: string;
  name: string;
  section?: string;
}) {
  const name = input.name.trim();
  const section = input.section?.trim() || null;

  if (!name) {
    return { error: "Class name is required." };
  }

  const auth = await requireTeacher();
  if (auth.error || !auth.supabase) {
    return { error: auth.error ?? "Unauthorized." };
  }

  const { data, error } = await auth.supabase
    .from("classrooms")
    .update({ name, section })
    .eq("id", input.classroomId)
    .select("id, name, section")
    .maybeSingle();

  if (error) {
    return { error: error.message };
  }

  if (!data) {
    return { error: "Classroom not found or you do not own it." };
  }

  revalidatePath("/teacher/classes");
  revalidatePath(`/teacher/classes/${input.classroomId}`);
  return { data, error: null };
}

export async function setClassroomArchivedAction(input: {
  classroomId: string;
  archived: boolean;
}) {
  const auth = await requireTeacher();
  if (auth.error || !auth.supabase) {
    return { error: auth.error ?? "Unauthorized." };
  }

  const { data, error } = await auth.supabase
    .from("classrooms")
    .update({ archived_at: input.archived ? new Date().toISOString() : null })
    .eq("id", input.classroomId)
    .select("id, archived_at")
    .maybeSingle();

  if (error) {
    return { error: error.message };
  }

  if (!data) {
    return { error: "Classroom not found or you do not own it." };
  }

  revalidatePath("/teacher/classes");
  revalidatePath(`/teacher/classes/${input.classroomId}`);
  return { data, error: null };
}

export async function regenerateJoinCodeAction(classroomId: string) {
  const auth = await requireTeacher();
  if (auth.error || !auth.supabase) {
    return { error: auth.error ?? "Unauthorized." };
  }

  for (let attempt = 0; attempt < 5; attempt++) {
    const newCode = generateJoinCode();
    const { data, error } = await auth.supabase
      .from("classrooms")
      .update({ join_code: newCode })
      .eq("id", classroomId)
      .select("id, join_code")
      .maybeSingle();

    if (!error) {
      if (!data) {
        return { error: "Classroom not found or you do not own it." };
      }
      revalidatePath("/teacher/classes");
      revalidatePath(`/teacher/classes/${classroomId}`);
      return { data, error: null };
    }

    if (error.code !== "23505") {
      return { error: error.message };
    }
  }

  return { error: "Could not generate a unique join code. Please try again." };
}

export async function addStudentsAction(input: {
  classroomId: string;
  rawEmails: string;
}) {
  const auth = await requireTeacher();
  if (auth.error || !auth.supabase) {
    return { error: auth.error ?? "Unauthorized." };
  }

  // Split by comma, semicolon, whitespace, or newline
  const parts = input.rawEmails
    .split(/[\s,;]+/)
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);

  const uniqueEmails = Array.from(new Set(parts));
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const validEmails = uniqueEmails.filter((e) => emailRegex.test(e));
  const invalidEmails = uniqueEmails.filter((e) => !emailRegex.test(e));

  if (validEmails.length === 0) {
    return {
      error: "No valid email addresses found.",
      added: 0,
      invalidEmails,
    };
  }

  const rows = validEmails.map((email) => ({
    classroom_id: input.classroomId,
    student_email: email,
    added_by: "teacher",
  }));

  const { error } = await auth.supabase
    .from("enrollments")
    .upsert(rows, { onConflict: "classroom_id,student_email", ignoreDuplicates: true });

  if (error) {
    return { error: error.message, added: 0, invalidEmails };
  }

  revalidatePath("/teacher/classes");
  revalidatePath(`/teacher/classes/${input.classroomId}`);
  return {
    error: null,
    added: validEmails.length,
    invalidEmails,
  };
}

export async function removeStudentAction(input: {
  classroomId: string;
  enrollmentId: string;
}) {
  const auth = await requireTeacher();
  if (auth.error || !auth.supabase) {
    return { error: auth.error ?? "Unauthorized." };
  }

  const { error } = await auth.supabase
    .from("enrollments")
    .delete()
    .eq("id", input.enrollmentId)
    .eq("classroom_id", input.classroomId);

  if (error) {
    return { error: error.message };
  }

  revalidatePath("/teacher/classes");
  revalidatePath(`/teacher/classes/${input.classroomId}`);
  return { error: null };
}
