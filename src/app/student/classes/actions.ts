"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

const MAX_FAILED_ATTEMPTS = 5;
const WINDOW_MS = 10 * 60 * 1000; // 10 minutes

const failedAttempts = new Map<string, number[]>();

function isRateLimited(userId: string): boolean {
  const now = Date.now();
  const recent = (failedAttempts.get(userId) ?? []).filter((t) => now - t < WINDOW_MS);
  failedAttempts.set(userId, recent);
  return recent.length >= MAX_FAILED_ATTEMPTS;
}

function recordFailedAttempt(userId: string) {
  const now = Date.now();
  const recent = (failedAttempts.get(userId) ?? []).filter((t) => now - t < WINDOW_MS);
  recent.push(now);
  failedAttempts.set(userId, recent);
}

function clearFailedAttempts(userId: string) {
  failedAttempts.delete(userId);
}

export async function joinClassByCodeAction(rawCode: string) {
  const code = rawCode.trim().toUpperCase();
  if (!code) {
    return { error: "Please enter a join code." };
  }

  const supabase = await createClient();
  const { data: userData, error: userError } = await supabase.auth.getUser();

  if (userError || !userData.user) {
    return { error: "You must be signed in to join a class." };
  }

  const userId = userData.user.id;
  const email = (userData.user.email ?? "").trim().toLowerCase();

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", userId)
    .maybeSingle();

  if (profile?.role !== "student") {
    return { error: "Only students can join classes by code." };
  }

  if (isRateLimited(userId)) {
    return {
      error: "Too many wrong join codes. Please wait 10 minutes and try again.",
    };
  }

  const admin = createAdminClient();
  const { data: classroom } = await admin
    .from("classrooms")
    .select("id, name, archived_at")
    .eq("join_code", code)
    .maybeSingle();

  if (!classroom || classroom.archived_at) {
    recordFailedAttempt(userId);
    return { error: "Invalid or expired join code." };
  }

  const { data: existing } = await admin
    .from("enrollments")
    .select("id, student_id")
    .eq("classroom_id", classroom.id)
    .ilike("student_email", email)
    .maybeSingle();

  if (existing) {
    if (!existing.student_id) {
      await admin
        .from("enrollments")
        .update({ student_id: userId })
        .eq("id", existing.id);
    }
    clearFailedAttempts(userId);
    revalidatePath("/student/classes");
    return { error: null, alreadyEnrolled: true, className: classroom.name };
  }

  const { error: insertError } = await admin.from("enrollments").insert({
    classroom_id: classroom.id,
    student_email: email,
    student_id: userId,
    added_by: "code",
  });

  if (insertError) {
    return { error: insertError.message };
  }

  clearFailedAttempts(userId);
  revalidatePath("/student/classes");
  return { error: null, alreadyEnrolled: false, className: classroom.name };
}
