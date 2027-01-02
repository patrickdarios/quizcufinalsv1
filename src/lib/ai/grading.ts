import "server-only";
import { z } from "zod";
import { callGeminiJson } from "@/lib/ai/gemini";
import {
  buildGradeCodingSystemPrompt,
  buildGradeCodingUserContent,
  buildGradeEssaySystemPrompt,
  buildGradeEssayUserContent,
} from "@/lib/ai/prompts";

export interface RubricCriterion {
  criterion: string;
  points: number;
  full?: string;
  partial?: string;
  zero?: string;
}

export interface ClampedCriterionScore {
  criterion: string;
  points: number;
  maxPoints: number;
  reason: string;
}

export interface NormalizedGrade {
  scores: ClampedCriterionScore[];
  totalPoints: number;
  maxPoints: number;
  feedback: string;
  needsReview: boolean;
}

export const gradeResponseZodSchema = z.object({
  scores: z.array(
    z.object({
      criterion: z.string().min(1),
      points: z.number().finite(),
      reason: z.string(),
    })
  ),
  feedback: z.string(),
  needsReview: z.boolean(),
});

export type GradeResponsePayload = z.infer<typeof gradeResponseZodSchema>;

export const GRADE_GEMINI_RESPONSE_SCHEMA: Record<string, unknown> = {
  type: "OBJECT",
  properties: {
    scores: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          criterion: { type: "STRING" },
          points: { type: "NUMBER" },
          reason: { type: "STRING" },
        },
        required: ["criterion", "points", "reason"],
      },
    },
    feedback: { type: "STRING" },
    needsReview: { type: "BOOLEAN" },
  },
  required: ["scores", "feedback", "needsReview"],
};

export function isBlankAnswer(value: string | null | undefined): boolean {
  return !value || value.trim().length === 0;
}

export function normalizeRubric(raw: unknown): RubricCriterion[] {
  if (!raw || typeof raw !== "object") return [];
  const obj = raw as { criteria?: unknown };
  const list = Array.isArray(obj.criteria)
    ? obj.criteria
    : Array.isArray(raw)
      ? raw
      : [];

  const result: RubricCriterion[] = [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const r = item as Record<string, unknown>;
    const criterion = typeof r.criterion === "string" ? r.criterion.trim() : "";
    const points = Number(r.points ?? 0);
    if (!criterion || !Number.isFinite(points) || points <= 0) continue;

    result.push({
      criterion,
      points,
      ...(typeof r.full === "string" ? { full: r.full } : {}),
      ...(typeof r.partial === "string" ? { partial: r.partial } : {}),
      ...(typeof r.zero === "string" ? { zero: r.zero } : {}),
    });
  }
  return result;
}

/**
 * Matches AI scores to the saved rubric, clamps each criterion to [0, max],
 * and computes the total strictly in code.
 */
export function clampAndTotalGrade(
  rubric: RubricCriterion[],
  aiResult: GradeResponsePayload
): NormalizedGrade {
  const byName = new Map<string, { points: number; reason: string }>();
  for (const s of aiResult.scores) {
    byName.set(s.criterion.trim().toLowerCase(), {
      points: s.points,
      reason: s.reason.trim(),
    });
  }

  let totalPoints = 0;
  let maxPoints = 0;
  let unmatched = false;

  const scores: ClampedCriterionScore[] = rubric.map((r, idx) => {
    const key = r.criterion.trim().toLowerCase();
    const matched = byName.get(key) ?? aiResult.scores[idx];
    if (!matched) unmatched = true;

    const rawPts = Number(matched?.points ?? 0);
    const clamped = Number.isFinite(rawPts)
      ? Math.max(0, Math.min(r.points, Math.round(rawPts * 100) / 100))
      : 0;

    totalPoints += clamped;
    maxPoints += r.points;

    return {
      criterion: r.criterion,
      points: clamped,
      maxPoints: r.points,
      reason: matched?.reason || "No reason returned for this criterion.",
    };
  });

  return {
    scores,
    totalPoints: Math.round(totalPoints * 100) / 100,
    maxPoints: Math.round(maxPoints * 100) / 100,
    feedback: aiResult.feedback.trim(),
    needsReview: Boolean(aiResult.needsReview || unmatched),
  };
}

export function buildBlankGrade(rubric: RubricCriterion[]): NormalizedGrade {
  const maxPoints = rubric.reduce((sum, r) => sum + r.points, 0);
  return {
    scores: rubric.map((r) => ({
      criterion: r.criterion,
      points: 0,
      maxPoints: r.points,
      reason: "Blank submission — graded 0 without AI call.",
    })),
    totalPoints: 0,
    maxPoints: Math.round(maxPoints * 100) / 100,
    feedback: "No answer submitted.",
    needsReview: false,
  };
}

export async function gradeCodingWithGemini(params: {
  language: string;
  instructions: string;
  rubric: RubricCriterion[];
  code: string;
}) {
  if (isBlankAnswer(params.code)) {
    return {
      ok: true as const,
      blank: true as const,
      grade: buildBlankGrade(params.rubric),
      model: "none",
      durationMs: 0,
    };
  }

  const res = await callGeminiJson({
    systemInstruction: buildGradeCodingSystemPrompt(),
    userContent: buildGradeCodingUserContent({
      language: params.language,
      instructions: params.instructions,
      rubricJson: JSON.stringify(params.rubric, null, 2),
      code: params.code,
    }),
    responseSchema: GRADE_GEMINI_RESPONSE_SCHEMA,
    zodSchema: gradeResponseZodSchema,
    purpose: "grade_coding",
  });

  if (!res.ok) {
    return res;
  }

  return {
    ok: true as const,
    blank: false as const,
    grade: clampAndTotalGrade(params.rubric, res.data),
    model: res.model,
    durationMs: res.durationMs,
  };
}

export async function gradeEssayWithGemini(params: {
  rubric: RubricCriterion[];
  code: string;
  essay: string;
}) {
  if (isBlankAnswer(params.essay)) {
    return {
      ok: true as const,
      blank: true as const,
      grade: buildBlankGrade(params.rubric),
      model: "none",
      durationMs: 0,
    };
  }

  const res = await callGeminiJson({
    systemInstruction: buildGradeEssaySystemPrompt(),
    userContent: buildGradeEssayUserContent({
      rubricJson: JSON.stringify(params.rubric, null, 2),
      code: params.code,
      essay: params.essay,
    }),
    responseSchema: GRADE_GEMINI_RESPONSE_SCHEMA,
    zodSchema: gradeResponseZodSchema,
    purpose: "grade_essay",
  });

  if (!res.ok) {
    return res;
  }

  return {
    ok: true as const,
    blank: false as const,
    grade: clampAndTotalGrade(params.rubric, res.data),
    model: res.model,
    durationMs: res.durationMs,
  };
}
