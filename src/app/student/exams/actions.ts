"use server";

import { createAdminClient } from "@/lib/supabase/admin";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

export type AttemptStatus = "in_progress" | "submitted" | "auto_submitted" | "blank";

export interface AttemptRow {
  id: string;
  posting_id: string;
  student_id: string;
  started_at: string;
  deadline_at: string;
  submitted_at: string | null;
  status: AttemptStatus;
  selected_language: string | null;
  draft: Record<string, unknown>;
  test_count: number;
  last_test_at: string | null;
  updated_at: string;
}

async function requireStudent() {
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

  if (profile?.role !== "student") {
    return {
      error: "Only students can take exams." as const,
      supabase: null,
      userId: null,
    };
  }
  return { error: null, supabase, userId: userData.user.id };
}

function isDraftEmpty(draft: Record<string, unknown> | null | undefined): boolean {
  if (!draft || typeof draft !== "object") return true;
  if (typeof draft.code === "string" && draft.code.trim().length > 0) return false;
  if (typeof draft.essay === "string" && draft.essay.trim().length > 0) return false;
  if (draft.answers && typeof draft.answers === "object") {
    const vals = Object.values(draft.answers as Record<string, unknown>);
    if (vals.some((v) => v !== null && v !== undefined && v !== "")) return false;
  }
  return true;
}

/**
 * Deterministic server-side MCQ scoring against exam_keys.answer_key.
 * Uses admin client strictly on the server so students never have read access to exam_keys.
 * Unanswered items are explicitly marked "blank".
 */
async function scoreMcqAttemptServerSide(attempt: AttemptRow): Promise<void> {
  try {
    const admin = createAdminClient();

    const { data: posting } = await admin
      .from("exam_postings")
      .select("exam_id, exam:exams(type, content)")
      .eq("id", attempt.posting_id)
      .maybeSingle();

    const exam = (
      posting as unknown as {
        exam_id: string;
        exam: { type: string; content: Record<string, unknown> } | null;
      } | null
    )?.exam;

    if (!posting || !exam || exam.type !== "mcq") return;

    const { data: keyRow } = await admin
      .from("exam_keys")
      .select("answer_key")
      .eq("exam_id", posting.exam_id)
      .maybeSingle();

    const answersKey = Array.isArray(
      (keyRow?.answer_key as { answers?: unknown[] } | null)?.answers
    )
      ? ((keyRow?.answer_key as {
          answers: Array<{ index: number; correctIndex: number }>;
        }).answers ?? [])
      : [];

    if (answersKey.length === 0) return;

    const studentAnswers = (
      attempt.draft && typeof attempt.draft.answers === "object"
        ? attempt.draft.answers
        : {}
    ) as Record<string, number | undefined>;

    let score = 0;
    let answeredCount = 0;
    const itemResults = answersKey.map((item) => {
      const rawChoice = studentAnswers[String(item.index)];
      const isBlank =
        rawChoice === undefined || rawChoice === null || Number.isNaN(Number(rawChoice));
      if (isBlank) {
        return { index: item.index, status: "blank", correct: false };
      }
      answeredCount += 1;
      const isCorrect = Number(rawChoice) === Number(item.correctIndex);
      if (isCorrect) score += 1;
      return {
        index: item.index,
        status: isCorrect ? "correct" : "incorrect",
        correct: isCorrect,
      };
    });

    const nowIso = new Date().toISOString();
    await admin.from("evaluations").upsert(
      {
        attempt_id: attempt.id,
        grading_status: answeredCount === 0 ? "blank" : "released",
        teacher_scores: {
          type: "mcq",
          correct: score,
          total: answersKey.length,
          answered: answeredCount,
          blank: answersKey.length - answeredCount,
          items: itemResults,
        },
        final_score: score,
        released_at: nowIso,
        updated_at: nowIso,
      },
      { onConflict: "attempt_id" }
    );
  } catch (err) {
    console.warn("[scoreMcqAttemptServerSide] failed:", err);
  }
}


/**
 * Finalizes an in_progress attempt if its server deadline has already passed.
 * Uses the last saved draft in the database so closed-browser timeouts lose no saved work.
 */
export async function finalizeExpiredAttemptIfNeeded(
  supabase: Awaited<ReturnType<typeof createClient>>,
  attempt: AttemptRow
): Promise<AttemptRow> {
  if (attempt.status !== "in_progress") return attempt;

  const now = Date.now();
  const deadline = new Date(attempt.deadline_at).getTime();
  if (now <= deadline) return attempt;

  const nextStatus: AttemptStatus = isDraftEmpty(attempt.draft)
    ? "blank"
    : "auto_submitted";
  const nowIso = new Date(now).toISOString();

  const { data: updated } = await supabase
    .from("attempts")
    .update({
      status: nextStatus,
      submitted_at: nowIso,
      updated_at: nowIso,
    })
    .eq("id", attempt.id)
    .eq("status", "in_progress")
    .select("*")
    .maybeSingle();

      const finalizedRow =
    (updated as AttemptRow | null) ?? {
      ...attempt,
      status: nextStatus,
      submitted_at: nowIso,
    };
  await scoreMcqAttemptServerSide(finalizedRow);
  return (updated as AttemptRow | null) ?? { ...attempt, status: nextStatus, submitted_at: nowIso };
}

/**
 * Starts (or resumes) the single allowed attempt for a student on a posting.
 * Deadline is server-calculated as min(now + duration_minutes, closes_at).
 */
export async function startOrResumeAttemptAction(
  postingId: string
): Promise<{ ok: true; attempt: AttemptRow } | { ok: false; error: string }> {
  const auth = await requireStudent();
  if (auth.error || !auth.supabase || !auth.userId) {
    return { ok: false, error: auth.error ?? "Unauthorized." };
  }

  // 1. Check existing attempt first
  const { data: existing } = await auth.supabase
    .from("attempts")
    .select("*")
    .eq("posting_id", postingId)
    .eq("student_id", auth.userId)
    .maybeSingle();

  if (existing) {
    const finalized = await finalizeExpiredAttemptIfNeeded(
      auth.supabase,
      existing as AttemptRow
    );
    return { ok: true, attempt: finalized };
  }

  // 2. Verify posting exists and is currently open
  const { data: posting, error: postErr } = await auth.supabase
    .from("exam_postings")
    .select("id, exam_id, classroom_id, duration_minutes, opens_at, closes_at")
    .eq("id", postingId)
    .maybeSingle();

  if (postErr || !posting) {
    return { ok: false, error: "Exam posting not found." };
  }

  const nowMs = Date.now();
  const opensMs = new Date(posting.opens_at).getTime();
  const closesMs = new Date(posting.closes_at).getTime();
  if (nowMs < opensMs) {
    return { ok: false, error: "This exam is not open yet." };
  }
  if (nowMs > closesMs) {
    return { ok: false, error: "This exam has already closed." };
  }

  // 3. Verify enrollment
  const { data: enrollment } = await auth.supabase
    .from("enrollments")
    .select("id")
    .eq("classroom_id", posting.classroom_id)
    .eq("student_id", auth.userId)
    .maybeSingle();

  if (!enrollment) {
    return { ok: false, error: "You are not enrolled in this classroom." };
  }

  // 3b. If this is an essay exam linked to a coding exam, require that coding attempt to be submitted first
  const { data: examMeta } = await auth.supabase
    .from("exams")
    .select("type, linked_exam_id")
    .eq("id", posting.exam_id)
    .maybeSingle();

  if (examMeta?.type === "essay" && examMeta.linked_exam_id) {
    const { data: linkedPostings } = await auth.supabase
      .from("exam_postings")
      .select("id")
      .eq("exam_id", examMeta.linked_exam_id);

    const linkedPostingIds = (linkedPostings ?? []).map((p) => p.id);
    if (linkedPostingIds.length === 0) {
      return {
        ok: false,
        error: "This essay is locked until the linked coding exam is posted and submitted.",
      };
    }

    const { data: codingAttempt } = await auth.supabase
      .from("attempts")
      .select("id, status")
      .eq("student_id", auth.userId)
      .in("posting_id", linkedPostingIds)
      .in("status", ["submitted", "auto_submitted", "blank"])
      .limit(1)
      .maybeSingle();

    if (!codingAttempt) {
      return {
        ok: false,
        error: "Locked: please submit the linked coding exam first to unlock this essay.",
      };
    }
  }


  // 4. Create attempt with server deadline = min(now + duration, closes_at)
  const durationEndMs = nowMs + posting.duration_minutes * 60_000;
  const deadlineIso = new Date(Math.min(durationEndMs, closesMs)).toISOString();
  const startedIso = new Date(nowMs).toISOString();

  const { data: created, error: insertErr } = await auth.supabase
    .from("attempts")
    .insert({
      posting_id: posting.id,
      student_id: auth.userId,
      started_at: startedIso,
      deadline_at: deadlineIso,
      status: "in_progress",
      draft: {},
    })
    .select("*")
    .single();

  if (insertErr || !created) {
    // Handle race condition if double-clicked
    const { data: retry } = await auth.supabase
      .from("attempts")
      .select("*")
      .eq("posting_id", posting.id)
      .eq("student_id", auth.userId)
      .maybeSingle();

    if (retry) {
      return { ok: true, attempt: retry as AttemptRow };
    }
    return { ok: false, error: insertErr?.message ?? "Failed to start attempt." };
  }

  return { ok: true, attempt: created as AttemptRow };
}

/**
 * Saves the student's draft while the attempt is in_progress and before deadline_at.
 * Rejects late saves and saves to already-submitted attempts.
 */
export async function saveAttemptDraftAction(input: {
  attemptId: string;
  draft: Record<string, unknown>;
  selectedLanguage?: string | null;
}): Promise<
  | { ok: true; savedAt: string }
  | { ok: false; expired?: boolean; error: string }
> {
  const auth = await requireStudent();
  if (auth.error || !auth.supabase || !auth.userId) {
    return { ok: false, error: auth.error ?? "Unauthorized." };
  }

  const { data: attempt } = await auth.supabase
    .from("attempts")
    .select("*")
    .eq("id", input.attemptId)
    .eq("student_id", auth.userId)
    .maybeSingle();

  if (!attempt) {
    return { ok: false, error: "Attempt not found." };
  }

  const row = attempt as AttemptRow;
  if (row.status !== "in_progress") {
    return { ok: false, expired: true, error: "This attempt is already submitted." };
  }

  const nowMs = Date.now();
  const deadlineMs = new Date(row.deadline_at).getTime();
  if (nowMs > deadlineMs) {
    await finalizeExpiredAttemptIfNeeded(auth.supabase, row);
    return { ok: false, expired: true, error: "Time is up. Late saves are rejected." };
  }

  const nowIso = new Date(nowMs).toISOString();
  const updatePayload: Record<string, unknown> = {
    draft: input.draft,
    updated_at: nowIso,
  };
  if (input.selectedLanguage !== undefined) {
    updatePayload.selected_language = input.selectedLanguage;
  }

  const { error } = await auth.supabase
    .from("attempts")
    .update(updatePayload)
    .eq("id", row.id)
    .eq("student_id", auth.userId)
    .eq("status", "in_progress");

  if (error) {
    return { ok: false, error: error.message };
  }

  return { ok: true, savedAt: nowIso };
}

/**
 * Submits the attempt once. Rejects double-submits.
 * If submitted at/after deadline_at, uses auto_submitted and preserves the last valid draft.
 */
export async function submitAttemptAction(input: {
  attemptId: string;
  draft?: Record<string, unknown>;
  selectedLanguage?: string | null;
  auto?: boolean;
}): Promise<{ ok: true; attempt: AttemptRow } | { ok: false; error: string }> {
  const auth = await requireStudent();
  if (auth.error || !auth.supabase || !auth.userId) {
    return { ok: false, error: auth.error ?? "Unauthorized." };
  }

  const { data: attempt } = await auth.supabase
    .from("attempts")
    .select("*")
    .eq("id", input.attemptId)
    .eq("student_id", auth.userId)
    .maybeSingle();

  if (!attempt) {
    return { ok: false, error: "Attempt not found." };
  }

  const row = attempt as AttemptRow;
  if (row.status !== "in_progress") {
    return { ok: false, error: "This attempt has already been submitted." };
  }

  const nowMs = Date.now();
  const deadlineMs = new Date(row.deadline_at).getTime();
  const isLateOrAuto = Boolean(input.auto) || nowMs >= deadlineMs;

  // Never overwrite DB draft with a late payload after deadline
  const finalDraft =
    !isLateOrAuto && input.draft !== undefined ? input.draft : row.draft;

  const nextStatus: AttemptStatus = isDraftEmpty(finalDraft)
    ? "blank"
    : isLateOrAuto
      ? "auto_submitted"
      : "submitted";

  const nowIso = new Date(nowMs).toISOString();
  const { data: updated, error } = await auth.supabase
    .from("attempts")
    .update({
      draft: finalDraft,
      selected_language:
        input.selectedLanguage !== undefined
          ? input.selectedLanguage
          : row.selected_language,
      status: nextStatus,
      submitted_at: nowIso,
      updated_at: nowIso,
    })
    .eq("id", row.id)
    .eq("student_id", auth.userId)
    .eq("status", "in_progress")
    .select("*")
    .maybeSingle();

  if (error || !updated) {
    return { ok: false, error: "Attempt was already submitted." };
  }

  await scoreMcqAttemptServerSide(updated as AttemptRow);
  revalidatePath("/student/exams");
  revalidatePath(`/student/exams/${row.posting_id}`);
  return { ok: true, attempt: updated as AttemptRow };
}
