"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import {
  gradeCodingWithGemini,
  gradeEssayWithGemini,
  normalizeRubric,
  type NormalizedGrade,
} from "@/lib/ai/grading";

export type GradingQueueStatus =
  | "pending"
  | "waiting_to_grade"
  | "ai_suggested"
  | "reviewed"
  | "released"
  | "blank";

export interface GradingQueueRow {
  attempt_id: string;
  exam_id: string;
  exam_title: string;
  exam_type: "coding" | "essay";
  max_points: number;
  class_name: string;
  class_section: string | null;
  student_name: string;
  student_email: string;
  submitted_at: string | null;
  grading_status: GradingQueueStatus;
  ai_total_points: number | null;
  ai_max_points: number | null;
  ai_needs_review: boolean;
  ai_model: string | null;
  ai_graded_at: string | null;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function extractDraftText(draft: unknown, kind: "coding" | "essay"): string {
  if (!draft || typeof draft !== "object") return "";
  const d = draft as Record<string, unknown>;
  if (kind === "coding") {
    const code = d.code ?? d.sourceCode ?? d.answer ?? "";
    return typeof code === "string" ? code : "";
  }
  const essay = d.essay ?? d.text ?? d.answer ?? "";
  return typeof essay === "string" ? essay : "";
}

async function requireTeacher() {
  const supabase = await createClient();
  const { data: userData } = await supabase.auth.getUser();
  const userId = userData.user?.id;
  if (!userId) return { error: "Not signed in." as const, supabase: null, userId: null };

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", userId)
    .maybeSingle();

  if (profile?.role !== "teacher") {
    return {
      error: "Only teachers can run AI grading." as const,
      supabase: null,
      userId: null,
    };
  }
  return { error: null, supabase, userId };
}

export async function fetchTeacherGradingQueueAction(): Promise<
  | { ok: true; rows: GradingQueueRow[] }
  | { ok: false; error: string }
> {
  const auth = await requireTeacher();
  if (auth.error || !auth.supabase || !auth.userId) {
    return { ok: false, error: auth.error ?? "Unauthorized." };
  }

  const { data, error } = await auth.supabase
    .from("attempts")
    .select(
      `
      id,
      status,
      submitted_at,
      student:profiles(full_name, email),
      posting:exam_postings!inner(
        classroom:classrooms!inner(name, section),
        exam:exams!inner(id, title, type, max_points, teacher_id)
      ),
      evaluation:evaluations(
        grading_status,
        ai_scores,
        ai_needs_review,
        ai_model,
        ai_graded_at
      )
      `
    )
    .in("status", ["submitted", "auto_submitted", "blank"])
    .eq("posting.exam.teacher_id", auth.userId)
    .in("posting.exam.type", ["coding", "essay"])
    .order("submitted_at", { ascending: false })
    .limit(200);

  if (error) {
    return { ok: false, error: error.message };
  }

  const rows: GradingQueueRow[] = (data ?? []).map((raw: unknown) => {
    const r = raw as {
      id: string;
      status: string;
      submitted_at: string | null;
      student?: { full_name?: string | null; email?: string | null } | null;
      posting?: {
        classroom?: { name?: string; section?: string | null };
        exam?: { id?: string; title?: string; type?: "coding" | "essay"; max_points?: number };
      };
      evaluation?: Array<{
        grading_status?: GradingQueueStatus;
        ai_scores?: NormalizedGrade | null;
        ai_needs_review?: boolean;
        ai_model?: string | null;
        ai_graded_at?: string | null;
      }> | {
        grading_status?: GradingQueueStatus;
        ai_scores?: NormalizedGrade | null;
        ai_needs_review?: boolean;
        ai_model?: string | null;
        ai_graded_at?: string | null;
      } | null;
    };

    const ev = Array.isArray(r.evaluation) ? r.evaluation[0] : r.evaluation;
    const email = r.student?.email ?? "";
    const fullName = r.student?.full_name?.trim();
    const displayName =
      fullName && fullName.length > 0
        ? fullName
        : email
          ? email.split("@")[0]
          : "Student";

    const gradeObj = ev?.ai_scores as NormalizedGrade | null | undefined;
    const status: GradingQueueStatus =
      ev?.grading_status ?? (r.status === "blank" ? "blank" : "waiting_to_grade");

    return {
      attempt_id: r.id,
      exam_id: r.posting?.exam?.id ?? "",
      exam_title: r.posting?.exam?.title ?? "Exam",
      exam_type: (r.posting?.exam?.type ?? "coding") as "coding" | "essay",
      max_points: Number(r.posting?.exam?.max_points ?? 0),
      class_name: r.posting?.classroom?.name ?? "Class",
      class_section: r.posting?.classroom?.section ?? null,
      student_name: displayName,
      student_email: email,
      submitted_at: r.submitted_at,
      grading_status: status,
      ai_total_points:
        typeof gradeObj?.totalPoints === "number" ? gradeObj.totalPoints : null,
      ai_max_points:
        typeof gradeObj?.maxPoints === "number" ? gradeObj.maxPoints : null,
      ai_needs_review: Boolean(ev?.ai_needs_review ?? false),
      ai_model: ev?.ai_model ?? null,
      ai_graded_at: ev?.ai_graded_at ?? null,
    };
  });

  return { ok: true, rows };
}

export async function gradePendingBatchAction(input?: {
  batchSize?: number;
}): Promise<
  | {
      ok: true;
      gradedCount: number;
      blankCount: number;
      failedCount: number;
      rateLimited: boolean;
      message: string;
    }
  | { ok: false; error: string }
> {
  const auth = await requireTeacher();
  if (auth.error || !auth.supabase || !auth.userId) {
    return { ok: false, error: auth.error ?? "Unauthorized." };
  }

  const batchSize = Math.max(1, Math.min(5, Math.floor(input?.batchSize ?? 3)));

  // Fetch submitted coding/essay attempts for this teacher
  const { data: attempts, error: fetchErr } = await auth.supabase
    .from("attempts")
    .select(
      `
      id,
      student_id,
      status,
      selected_language,
      draft,
      posting:exam_postings!inner(
        exam:exams!inner(
          id,
          type,
          instructions,
          max_points,
          linked_coding_exam_id,
          teacher_id
        )
      ),
      evaluation:evaluations(grading_status)
      `
    )
    .in("status", ["submitted", "auto_submitted", "blank"])
    .eq("posting.exam.teacher_id", auth.userId)
    .in("posting.exam.type", ["coding", "essay"])
    .order("submitted_at", { ascending: true })
    .limit(50);

  if (fetchErr) {
    return { ok: false, error: fetchErr.message };
  }

  // Filter strictly to ungraded / waiting attempts
  const candidates = (attempts ?? []).filter((a: unknown) => {
    const r = a as {
      evaluation?: Array<{ grading_status?: string }> | { grading_status?: string } | null;
    };
    const ev = Array.isArray(r.evaluation) ? r.evaluation[0] : r.evaluation;
    const st = ev?.grading_status;
    return !st || st === "pending" || st === "waiting_to_grade";
  }).slice(0, batchSize);

  if (candidates.length === 0) {
    return {
      ok: true,
      gradedCount: 0,
      blankCount: 0,
      failedCount: 0,
      rateLimited: false,
      message: "No waiting coding or essay submissions to grade.",
    };
  }

  let gradedCount = 0;
  let blankCount = 0;
  let failedCount = 0;
  let rateLimited = false;

  for (let i = 0; i < candidates.length; i++) {
    const raw = candidates[i] as unknown as {
      id: string;
      student_id: string;
      status: string;
      selected_language: string | null;
      draft: unknown;
      posting?:
        | {
            exam?:
              | {
                  id: string;
                  type: "coding" | "essay";
                  instructions: string;
                  max_points: number;
                  linked_coding_exam_id: string | null;
                }
              | Array<{
                  id: string;
                  type: "coding" | "essay";
                  instructions: string;
                  max_points: number;
                  linked_coding_exam_id: string | null;
                }>;
          }
        | Array<{
            exam?:
              | {
                  id: string;
                  type: "coding" | "essay";
                  instructions: string;
                  max_points: number;
                  linked_coding_exam_id: string | null;
                }
              | Array<{
                  id: string;
                  type: "coding" | "essay";
                  instructions: string;
                  max_points: number;
                  linked_coding_exam_id: string | null;
                }>;
          }>;
    };

    const postingObj = Array.isArray(raw.posting) ? raw.posting[0] : raw.posting;
    const exam = Array.isArray(postingObj?.exam) ? postingObj.exam[0] : postingObj?.exam;
    if (!exam) continue;

    const { data: keyRow } = await auth.supabase
      .from("exam_keys")
      .select("rubric")
      .eq("exam_id", exam.id)
      .maybeSingle();

    const rubric = normalizeRubric(keyRow?.rubric);
    const effectiveRubric =
      rubric.length > 0
        ? rubric
        : [{ criterion: "Overall", points: Number(exam.max_points || 10) }];

    const answerText = extractDraftText(raw.draft, exam.type);

    // Rate-limit spacing between AI calls inside the batch
    if (i > 0 && answerText.trim().length > 0) {
      await sleep(1200);
    }

    if (exam.type === "coding") {
      const res = await gradeCodingWithGemini({
        language: raw.selected_language ?? "Java",
        instructions: exam.instructions ?? "",
        rubric: effectiveRubric,
        code: answerText,
      });

      if (!res.ok) {
        failedCount++;
        if (res.rateLimited) rateLimited = true;
        await auth.supabase.from("evaluations").upsert(
          {
            attempt_id: raw.id,
            grading_status: "waiting_to_grade",
            updated_at: new Date().toISOString(),
          },
          { onConflict: "attempt_id" }
        );
        await auth.supabase.from("ai_requests").insert({
          teacher_id: auth.userId,
          attempt_id: raw.id,
          purpose: "grade_coding",
          model_name: res.model,
          status: res.rateLimited ? "rate_limited" : "error",
          error_message: res.error,
        });
        if (res.rateLimited) break;
        continue;
      }

      if (res.blank) blankCount++;
      else gradedCount++;

      await auth.supabase.from("evaluations").upsert(
        {
          attempt_id: raw.id,
          grading_status: res.blank ? "blank" : "ai_suggested",
          ai_scores: res.grade,
          ai_feedback: res.grade.feedback,
          ai_needs_review: res.grade.needsReview,
          ai_model: res.model,
          ai_graded_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        { onConflict: "attempt_id" }
      );

      if (!res.blank) {
        await auth.supabase.from("ai_requests").insert({
          teacher_id: auth.userId,
          attempt_id: raw.id,
          purpose: "grade_coding",
          model_name: res.model,
          status: "ok",
        });
      }
    } else {
      // Essay: look up linked coding attempt if configured
      let linkedCode = "";
      if (exam.linked_coding_exam_id) {
        const { data: codingAttempt } = await auth.supabase
          .from("attempts")
          .select("draft, posting:exam_postings!inner(exam_id)")
          .eq("student_id", raw.student_id)
          .eq("posting.exam_id", exam.linked_coding_exam_id)
          .order("submitted_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        linkedCode = extractDraftText(codingAttempt?.draft, "coding");
      }

      const res = await gradeEssayWithGemini({
        rubric: effectiveRubric,
        code: linkedCode,
        essay: answerText,
      });

      if (!res.ok) {
        failedCount++;
        if (res.rateLimited) rateLimited = true;
        await auth.supabase.from("evaluations").upsert(
          {
            attempt_id: raw.id,
            grading_status: "waiting_to_grade",
            updated_at: new Date().toISOString(),
          },
          { onConflict: "attempt_id" }
        );
        await auth.supabase.from("ai_requests").insert({
          teacher_id: auth.userId,
          attempt_id: raw.id,
          purpose: "grade_essay",
          model_name: res.model,
          status: res.rateLimited ? "rate_limited" : "error",
          error_message: res.error,
        });
        if (res.rateLimited) break;
        continue;
      }

      if (res.blank) blankCount++;
      else gradedCount++;

      await auth.supabase.from("evaluations").upsert(
        {
          attempt_id: raw.id,
          grading_status: res.blank ? "blank" : "ai_suggested",
          ai_scores: res.grade,
          ai_feedback: res.grade.feedback,
          ai_needs_review: res.grade.needsReview,
          ai_model: res.model,
          ai_graded_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        { onConflict: "attempt_id" }
      );

      if (!res.blank) {
        await auth.supabase.from("ai_requests").insert({
          teacher_id: auth.userId,
          attempt_id: raw.id,
          purpose: "grade_essay",
          model_name: res.model,
          status: "ok",
        });
      }
    }
  }

  revalidatePath("/teacher/results");

  return {
    ok: true,
    gradedCount,
    blankCount,
    failedCount,
    rateLimited,
    message: `Graded ${gradedCount}, marked ${blankCount} blank (0 pts, no AI), failed ${failedCount}${rateLimited ? " (rate limited — retry shortly)" : ""}.`,
  };
}
