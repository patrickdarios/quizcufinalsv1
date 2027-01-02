"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

export type ExamType = "mcq" | "coding" | "essay";

export interface ExamRow {
  id: string;
  teacher_id: string;
  generation_id: string | null;
  type: ExamType;
  title: string;
  instructions: string;
  content: Record<string, unknown>;
  allowed_languages: string[];
  starter_code: string | null;
  max_points: number;
  block_paste: boolean;
  test_cooldown_seconds: number;
  max_tests: number;
  shuffle_questions: boolean;
  archived_at: string | null;
  created_at: string;
}

export interface ExamPostingRow {
  id: string;
  exam_id: string;
  classroom_id: string;
  duration_minutes: number;
  opens_at: string;
  closes_at: string;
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
    return {
      error: "Only teachers can manage exams." as const,
      supabase: null,
      userId: null,
    };
  }
  return { error: null, supabase, userId: userData.user.id };
}

function manilaToUtcIso(localDateTime: string): string | null {
  const trimmed = localDateTime.trim();
  if (!trimmed) return null;
  const withSeconds = trimmed.length === 16 ? `${trimmed}:00` : trimmed;
  const d = new Date(`${withSeconds}+08:00`);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString();
}

async function examHasAttempts(
  supabase: Awaited<ReturnType<typeof createClient>>,
  examId: string
): Promise<boolean> {
  const { data: postings } = await supabase
    .from("exam_postings")
    .select("id")
    .eq("exam_id", examId);

  if (!postings || postings.length === 0) return false;
  const postingIds = postings.map((p) => p.id);

  const { count } = await supabase
    .from("attempts")
    .select("id", { count: "exact", head: true })
    .in("posting_id", postingIds);

  return (count ?? 0) > 0;
}

export async function createExamFromGenerationAction(input: {
  generationId: string;
  title: string;
  instructions?: string;
  allowedLanguages?: string[];
  maxTests?: number;
  testCooldownSeconds?: number;
  blockPaste?: boolean;
  shuffleQuestions?: boolean;
}): Promise<{ ok: true; examId: string } | { ok: false; error: string }> {
  const auth = await requireTeacher();
  if (auth.error || !auth.supabase || !auth.userId) {
    return { ok: false, error: auth.error ?? "Unauthorized." };
  }

  const title = input.title.trim();
  if (!title) return { ok: false, error: "Exam title cannot be empty." };

  const { data: gen, error: genErr } = await auth.supabase
    .from("generations")
    .select("*")
    .eq("id", input.generationId)
    .eq("teacher_id", auth.userId)
    .maybeSingle();

  if (genErr || !gen) {
    return { ok: false, error: "Library item not found." };
  }

  const kind = gen.kind as ExamType;
  const payload = (gen.payload ?? {}) as Record<string, unknown>;

  let studentContent: Record<string, unknown> = {};
  let answerKey: Record<string, unknown> | null = null;
  let rubric: Record<string, unknown> | null = null;
  let maxPoints = 100;
  let defaultInstructions = input.instructions?.trim() ?? "";
  let allowedLanguages: string[] = input.allowedLanguages ?? [];

  if (kind === "mcq") {
    const rawQuestions = Array.isArray(payload.questions)
      ? (payload.questions as Array<{
          question?: string;
          choices?: string[];
          correctIndex?: number;
          explanation?: string;
        }>)
      : [];

    if (rawQuestions.length === 0) {
      return { ok: false, error: "Selected Library item has no questions." };
    }

    studentContent = {
      questions: rawQuestions.map((q, idx) => ({
        index: idx,
        question: q.question ?? "",
        choices: Array.isArray(q.choices) ? q.choices.slice(0, 4) : [],
      })),
    };

    answerKey = {
      answers: rawQuestions.map((q, idx) => ({
        index: idx,
        correctIndex: Number(q.correctIndex ?? 0),
        explanation: q.explanation ?? "",
      })),
    };

    maxPoints = rawQuestions.length;
    if (!defaultInstructions) {
      defaultInstructions = "Choose the best answer for each question.";
    }
  } else if (kind === "coding") {
    const taskTitle = typeof payload.title === "string" ? payload.title : title;
    const taskInst =
      typeof payload.instructions === "string" ? payload.instructions : "";
    const sampleInput =
      typeof payload.sampleInput === "string" ? payload.sampleInput : "";
    const expectedOutput =
      typeof payload.expectedOutput === "string" ? payload.expectedOutput : "";
    const lang =
      typeof payload.language === "string" ? payload.language : "Java";
    const totalPts = Number(payload.totalPoints ?? 20);

    studentContent = {
      title: taskTitle,
      instructions: taskInst,
      sampleInput,
      expectedOutput,
    };

    rubric = {
      criteria: Array.isArray(payload.rubric) ? payload.rubric : [],
      totalPoints: totalPts,
    };

    maxPoints = totalPts > 0 ? totalPts : 20;
    if (!defaultInstructions) defaultInstructions = taskInst;
    if (allowedLanguages.length === 0) allowedLanguages = [lang];
  } else if (kind === "essay") {
    const promptText =
      typeof payload.prompt === "string" ? payload.prompt : "";
    const totalPts = Number(payload.totalPoints ?? 10);

    studentContent = {
      prompt: promptText,
    };

    rubric = {
      criteria: Array.isArray(payload.rubric) ? payload.rubric : [],
      totalPoints: totalPts,
    };

    maxPoints = totalPts > 0 ? totalPts : 10;
    if (!defaultInstructions) defaultInstructions = promptText;
  }

  const { data: createdExam, error: examErr } = await auth.supabase
    .from("exams")
    .insert({
      teacher_id: auth.userId,
      generation_id: gen.id,
      type: kind,
      title,
      instructions: defaultInstructions,
      content: studentContent,
      allowed_languages: allowedLanguages,
      max_points: maxPoints,
      block_paste: kind === "mcq" ? false : (input.blockPaste ?? true),
      test_cooldown_seconds: Math.max(
        0,
        Math.floor(input.testCooldownSeconds ?? 30)
      ),
      max_tests: Math.max(0, Math.floor(input.maxTests ?? 10)),
      shuffle_questions: Boolean(input.shuffleQuestions ?? false),
    })
    .select("id")
    .single();

  if (examErr || !createdExam) {
    return { ok: false, error: examErr?.message ?? "Failed to create exam." };
  }

  const { error: keyErr } = await auth.supabase.from("exam_keys").insert({
    exam_id: createdExam.id,
    teacher_id: auth.userId,
    answer_key: answerKey,
    rubric,
  });

  if (keyErr) {
    await auth.supabase.from("exams").delete().eq("id", createdExam.id);
    return { ok: false, error: keyErr.message };
  }

  revalidatePath("/teacher/exams");
  return { ok: true, examId: createdExam.id };
}

export async function postExamAction(input: {
  examId: string;
  classroomIds: string[];
  durationMinutes: number;
  opensAtManila: string;
  closesAtManila: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const auth = await requireTeacher();
  if (auth.error || !auth.supabase || !auth.userId) {
    return { ok: false, error: auth.error ?? "Unauthorized." };
  }

  const classroomIds = Array.from(new Set(input.classroomIds.filter(Boolean)));
  if (classroomIds.length === 0) {
    return { ok: false, error: "Select at least one classroom." };
  }

  const duration = Math.floor(input.durationMinutes);
  if (!Number.isFinite(duration) || duration < 1) {
    return { ok: false, error: "Duration must be at least 1 minute." };
  }

  const opensAt = manilaToUtcIso(input.opensAtManila);
  const closesAt = manilaToUtcIso(input.closesAtManila);
  if (!opensAt || !closesAt) {
    return { ok: false, error: "Enter valid open and close dates." };
  }
  if (new Date(closesAt) <= new Date(opensAt)) {
    return { ok: false, error: "Close time must be after open time." };
  }

  const { data: exam } = await auth.supabase
    .from("exams")
    .select("id")
    .eq("id", input.examId)
    .eq("teacher_id", auth.userId)
    .maybeSingle();

  if (!exam) return { ok: false, error: "Exam not found." };

  const rows = classroomIds.map((classroomId) => ({
    exam_id: input.examId,
    classroom_id: classroomId,
    duration_minutes: duration,
    opens_at: opensAt,
    closes_at: closesAt,
  }));

  const { error } = await auth.supabase
    .from("exam_postings")
    .upsert(rows, { onConflict: "exam_id,classroom_id" });

  if (error) return { ok: false, error: error.message };

  revalidatePath("/teacher/exams");
  revalidatePath("/student/exams");
  return { ok: true };
}

export async function updateExamSettingsAction(input: {
  examId: string;
  title: string;
  instructions: string;
  allowedLanguages: string[];
  maxTests: number;
  blockPaste: boolean;
  shuffleQuestions: boolean;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const auth = await requireTeacher();
  if (auth.error || !auth.supabase || !auth.userId) {
    return { ok: false, error: auth.error ?? "Unauthorized." };
  }

  const locked = await examHasAttempts(auth.supabase, input.examId);
  if (locked) {
    return {
      ok: false,
      error: "This exam is locked because at least one student has already started an attempt.",
    };
  }

  const { error } = await auth.supabase
    .from("exams")
    .update({
      title: input.title.trim(),
      instructions: input.instructions.trim(),
      allowed_languages: input.allowedLanguages,
      max_tests: Math.max(0, Math.floor(input.maxTests)),
      block_paste: input.blockPaste,
      shuffle_questions: input.shuffleQuestions,
    })
    .eq("id", input.examId)
    .eq("teacher_id", auth.userId);

  if (error) return { ok: false, error: error.message };

  revalidatePath("/teacher/exams");
  return { ok: true };
}

export async function archiveExamAction(
  examId: string,
  archive: boolean
): Promise<{ ok: true } | { ok: false; error: string }> {
  const auth = await requireTeacher();
  if (auth.error || !auth.supabase || !auth.userId) {
    return { ok: false, error: auth.error ?? "Unauthorized." };
  }

  const { error } = await auth.supabase
    .from("exams")
    .update({
      archived_at: archive ? new Date().toISOString() : null,
    })
    .eq("id", examId)
    .eq("teacher_id", auth.userId);

  if (error) return { ok: false, error: error.message };

  revalidatePath("/teacher/exams");
  revalidatePath("/student/exams");
  return { ok: true };
}

export async function deleteExamAction(
  examId: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const auth = await requireTeacher();
  if (auth.error || !auth.supabase || !auth.userId) {
    return { ok: false, error: auth.error ?? "Unauthorized." };
  }

  // Allow deleting even if posted or started (cascades postings/attempts via FK)
  const { error } = await auth.supabase
    .from("exams")
    .delete()
    .eq("id", examId)
    .eq("teacher_id", auth.userId);

  if (error) return { ok: false, error: error.message };

  revalidatePath("/teacher/exams");
  revalidatePath("/student/exams");
  revalidatePath("/teacher/results");
  return { ok: true };
}
