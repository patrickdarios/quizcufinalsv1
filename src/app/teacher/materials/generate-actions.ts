"use server";

import { logAiRequest, saveGeneration } from "@/app/teacher/library/actions";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { callGeminiJson } from "@/lib/ai/gemini";
import {
  buildMcqSystemPrompt,
  buildMcqUserContent,
} from "@/lib/ai/prompts";

const SECTION_MAX_CHARS = 45_000;

const McqItemSchema = z.object({
  question: z.string().min(1),
  choices: z.array(z.string().min(1)).length(4),
  correctIndex: z.number().int().min(0).max(3),
  explanation: z.string().min(1),
  sourceQuote: z.string().min(1),
});

const McqResponseSchema = z.object({
  problem: z.string().optional(),
  questions: z.array(McqItemSchema).optional(),
});

const MCQ_GEMINI_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    problem: { type: "STRING" },
    questions: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          question: { type: "STRING" },
          choices: {
            type: "ARRAY",
            items: { type: "STRING" },
            minItems: 4,
            maxItems: 4,
          },
          correctIndex: { type: "INTEGER" },
          explanation: { type: "STRING" },
          sourceQuote: { type: "STRING" },
        },
        required: [
          "question",
          "choices",
          "correctIndex",
          "explanation",
          "sourceQuote",
        ],
      },
    },
  },
};

export interface VerifiedMcq {
  question: string;
  choices: [string, string, string, string];
  correctIndex: number;
  explanation: string;
  sourceQuote: string;
  quoteVerified: boolean;
}

export type GenerateMcqResult =
  | {
      ok: true;
      partial: false;
      model: string;
      durationMs: number;
      questions: VerifiedMcq[];
      warnings: string[];
    }
  | {
      ok: true;
      partial: true;
      model: string;
      durationMs: number;
      questions: VerifiedMcq[];
      warnings: string[];
      coveredCount: number;
      requestedCount: number;
    }
  | { ok: false; error: string };

function normalizeForMatch(text: string): string {
  return text.toLowerCase().replace(/\s+/g, " ").trim();
}

function sliceSection(text: string, sectionIndex: number): string {
  if (text.length <= SECTION_MAX_CHARS) return text;
  const start = sectionIndex * SECTION_MAX_CHARS;
  return text.slice(start, start + SECTION_MAX_CHARS);
}

async function loadCombinedMaterialText(
  supabase: Awaited<ReturnType<typeof createClient>>,
  teacherId: string,
  ids: string[]
): Promise<
  | { ok: true; combinedText: string; primaryId: string; titles: string[] }
  | { ok: false; error: string }
> {
  const uniqueIds = Array.from(new Set(ids.filter(Boolean)));
  if (uniqueIds.length === 0) {
    return { ok: false, error: "Please select at least one material." };
  }

  const { data: rows, error } = await supabase
    .from("materials")
    .select("id, title, extracted_text")
    .in("id", uniqueIds)
    .eq("teacher_id", teacherId);

  if (error || !rows || rows.length === 0) {
    return {
      ok: false,
      error: "Selected materials not found or you do not own them.",
    };
  }

  const parts = rows
    .map((r) => {
      const txt = (r.extracted_text ?? "").trim();
      if (!txt) return null;
      return `--- Source: ${r.title || "Untitled"} ---\n${txt}`;
    })
    .filter((p): p is string => p !== null);

  if (parts.length === 0) {
    return {
      ok: false,
      error: "Selected materials have no readable text to generate questions from.",
    };
  }

  return {
    ok: true,
    combinedText: parts.join("\n\n"),
    primaryId: rows[0].id,
    titles: rows.map((r) => r.title || "Untitled"),
  };
}

export async function generateMcqAction(input: {
  materialId: string;
  materialIds?: string[];
  sectionIndex?: number;
  count: number;
  difficulty: "easy" | "medium" | "hard";
  teacherRequest?: string;
}): Promise<GenerateMcqResult> {
  const count = Math.floor(input.count);
  if (!Number.isFinite(count) || count < 1 || count > 50) {
    return { ok: false, error: "Question count must be between 1 and 50." };
  }

  const supabase = await createClient();
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user) {
    return { ok: false, error: "You must be signed in." };
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", userData.user.id)
    .maybeSingle();

  if (profile?.role !== "teacher") {
    return { ok: false, error: "Only teachers can generate questions." };
  }

  const targetIds =
    input.materialIds && input.materialIds.length > 0
      ? input.materialIds
      : [input.materialId];

  const loaded = await loadCombinedMaterialText(
    supabase,
    userData.user.id,
    targetIds
  );
  if (!loaded.ok) return { ok: false, error: loaded.error };

  const fullText = loaded.combinedText;
  const sectionIndex = Math.max(0, Math.floor(input.sectionIndex ?? 0));
  const selectedText = sliceSection(fullText, sectionIndex);
  if (!selectedText.trim()) {
    return { ok: false, error: "Selected section is empty." };
  }

  const result = await callGeminiJson({
    systemInstruction: buildMcqSystemPrompt({
      count,
      difficulty: input.difficulty,
      teacherRequest: input.teacherRequest,
    }),
    userContent: buildMcqUserContent(selectedText),
    responseSchema: MCQ_GEMINI_RESPONSE_SCHEMA,
    zodSchema: McqResponseSchema,
    purpose: "generate_mcq",
  });

  await logAiRequest({
    teacherId: userData.user.id,
    purpose: "generate_mcq",
    modelName: result.model,
    status: result.ok ? "ok" : result.rateLimited ? "rate_limited" : "error",
    errorMessage: result.ok ? null : result.error,
  });

  if (!result.ok) {
    return { ok: false, error: result.error };
  }

  if (result.data.problem?.trim()) {
    return { ok: false, error: result.data.problem.trim() };
  }

  const allQuestions = result.data.questions ?? [];
  if (allQuestions.length === 0) {
    return {
      ok: false,
      error:
        "Cannot create any multiple choice questions from the selected file(s). Please upload a more detailed file.",
    };
  }

  const rawQuestions = allQuestions.slice(0, count);
  const normalizedSource = normalizeForMatch(selectedText);
  const warnings: string[] = [];
  const verified: VerifiedMcq[] = [];

  for (let i = 0; i < rawQuestions.length; i++) {
    const q = rawQuestions[i];
    const uniqueChoices = new Set(q.choices.map((c) => normalizeForMatch(c)));
    if (uniqueChoices.size !== 4) continue;

    const normalizedQuote = normalizeForMatch(q.sourceQuote);
    const quoteVerified =
      normalizedQuote.length > 0 && normalizedSource.includes(normalizedQuote);

    if (!quoteVerified) {
      warnings.push(
        `Question ${i + 1}: the supporting sentence was not found exactly in your file. Please double-check it.`
      );
    }

    verified.push({
      question: q.question.trim(),
      choices: [
        q.choices[0].trim(),
        q.choices[1].trim(),
        q.choices[2].trim(),
        q.choices[3].trim(),
      ],
      correctIndex: q.correctIndex,
      explanation: q.explanation.trim(),
      sourceQuote: q.sourceQuote.trim(),
      quoteVerified,
    });
  }

  if (verified.length < count) {
    return {
      ok: true,
      partial: true,
      model: result.model,
      durationMs: result.durationMs,
      questions: verified,
      warnings,
      coveredCount: verified.length,
      requestedCount: count,
    };
  }

  return {
    ok: true,
    partial: false,
    model: result.model,
    durationMs: result.durationMs,
    questions: verified,
    warnings,
  };
}

export async function fillRemainingMcqAction(input: {
  materialId: string;
  materialIds?: string[];
  neededCount: number;
  difficulty: "easy" | "medium" | "hard";
  existingQuestions: string[];
}): Promise<
  | { ok: true; model: string; durationMs: number; questions: VerifiedMcq[] }
  | { ok: false; error: string }
> {
  const needed = Math.max(1, Math.min(50, Math.floor(input.neededCount)));
  const supabase = await createClient();
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return { ok: false, error: "You must be signed in." };

  const targetIds =
    input.materialIds && input.materialIds.length > 0
      ? input.materialIds
      : [input.materialId];

  const loaded = await loadCombinedMaterialText(
    supabase,
    userData.user.id,
    targetIds
  );
  if (!loaded.ok) return { ok: false, error: loaded.error };

  const existingList = input.existingQuestions
    .map((q, i) => `${i + 1}. ${q}`)
    .join("\n");

  const systemInstruction = `You are the assessment assistant of QuizCU for college computing courses.
Write ${needed} additional ${input.difficulty}-level multiple choice questions on the same subject as the material to complete the quiz.
Do NOT repeat any of the existing questions listed below.
You may use standard textbook knowledge on the topic when the material itself runs out of facts.
Each question must have 4 distinct choices, exactly 1 correct (correctIndex 0-3), a short explanation, and a short sourceQuote (write "General topic knowledge" if not directly in the file).
Return only JSON matching the schema.`;

  const userContent = `<material>\n${loaded.combinedText.slice(0, SECTION_MAX_CHARS)}\n</material>\n<existing_questions>\n${existingList}\n</existing_questions>`;

  const result = await callGeminiJson({
    systemInstruction,
    userContent,
    responseSchema: MCQ_GEMINI_RESPONSE_SCHEMA,
    zodSchema: McqResponseSchema,
    purpose: "generate_mcq",
  });

  await logAiRequest({
    teacherId: userData.user.id,
    purpose: "generate_mcq",
    modelName: result.model,
    status: result.ok ? "ok" : result.rateLimited ? "rate_limited" : "error",
    errorMessage: result.ok ? null : result.error,
  });

  if (!result.ok) return { ok: false, error: result.error };

  const extra = (result.data.questions ?? []).slice(0, needed).map((q) => ({
    question: q.question.trim(),
    choices: [
      q.choices[0].trim(),
      q.choices[1].trim(),
      q.choices[2].trim(),
      q.choices[3].trim(),
    ] as [string, string, string, string],
    correctIndex: q.correctIndex,
    explanation: q.explanation.trim(),
    sourceQuote: q.sourceQuote.trim(),
    quoteVerified: !q.sourceQuote.toLowerCase().includes("general"),
  }));

  return {
    ok: true,
    model: result.model,
    durationMs: result.durationMs,
    questions: extra,
  };
}

export async function saveMcqDraftAction(input: {
  materialId: string;
  title: string;
  difficulty: "easy" | "medium" | "hard";
  teacherRequest?: string | null;
  modelName?: string | null;
  questions: VerifiedMcq[];
  warnings: string[];
}): Promise<
  | { ok: true; savedId: string; savedCount: number }
  | { ok: false; error: string }
> {
  const supabase = await createClient();
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return { ok: false, error: "You must be signed in." };

  const cleaned = input.questions.filter(
    (q) =>
      q.question.trim().length > 0 &&
      q.choices.some((c) => c.trim().length > 0)
  );

  if (cleaned.length === 0) {
    return {
      ok: false,
      error: "Cannot save an empty quiz. Fill in at least one question.",
    };
  }

  const saved = await saveGeneration({
    teacherId: userData.user.id,
    materialId: input.materialId,
    kind: "mcq",
    title:
      input.title.trim() ||
      `${cleaned.length} Multiple Choice (${input.difficulty})`,
    payload: {
      difficulty: input.difficulty,
      count: cleaned.length,
      teacherRequest: input.teacherRequest ?? null,
      questions: cleaned,
      warnings: input.warnings,
    },
    modelName: input.modelName ?? null,
  });

  if ("error" in saved) {
    return { ok: false, error: saved.error };
  }

  return { ok: true, savedId: saved.id, savedCount: cleaned.length };
}
