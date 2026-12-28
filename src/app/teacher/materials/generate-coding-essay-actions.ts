"use server";

import { logAiRequest, saveGeneration } from "@/app/teacher/library/actions";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { callGeminiJson } from "@/lib/ai/gemini";
import {
  buildCodingSystemPrompt,
  buildEssaySystemPrompt,
  buildEssayUserContent,
  buildMcqUserContent,
  SUPPORTED_LANGUAGES,
  type SupportedLanguage,
} from "@/lib/ai/prompts";

const SECTION_MAX_CHARS = 45_000;

const RubricItemSchema = z.object({
  criterion: z.string().min(1),
  points: z.number().int().min(1),
  full: z.string().min(1),
  partial: z.string().min(1),
  zero: z.string().min(1),
});

const CodingResponseSchema = z.object({
  problem: z.string().optional(),
  title: z.string().optional(),
  instructions: z.string().optional(),
  sampleInput: z.string().optional(),
  expectedOutput: z.string().optional(),
  rubric: z.array(RubricItemSchema).optional(),
});

const EssayResponseSchema = z.object({
  problem: z.string().optional(),
  prompt: z.string().optional(),
  rubric: z.array(RubricItemSchema).optional(),
});

const RUBRIC_SCHEMA_JSON = {
  type: "ARRAY",
  items: {
    type: "OBJECT",
    properties: {
      criterion: { type: "STRING" },
      points: { type: "INTEGER" },
      full: { type: "STRING" },
      partial: { type: "STRING" },
      zero: { type: "STRING" },
    },
    required: ["criterion", "points", "full", "partial", "zero"],
  },
};

const CODING_GEMINI_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    problem: { type: "STRING" },
    title: { type: "STRING" },
    instructions: { type: "STRING" },
    sampleInput: { type: "STRING" },
    expectedOutput: { type: "STRING" },
    rubric: {
      ...RUBRIC_SCHEMA_JSON,
      minItems: 3,
      maxItems: 5,
    },
  },
  required: ["title", "instructions", "sampleInput", "expectedOutput", "rubric"],
};

const ESSAY_GEMINI_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    problem: { type: "STRING" },
    prompt: { type: "STRING" },
    rubric: {
      ...RUBRIC_SCHEMA_JSON,
      minItems: 3,
      maxItems: 4,
    },
  },
  required: ["prompt", "rubric"],
};

export type RubricItem = z.infer<typeof RubricItemSchema>;

export interface GeneratedCodingTask {
  title: string;
  instructions: string;
  sampleInput?: string;
  expectedOutput?: string;
  rubric: RubricItem[];
  totalPoints: number;
  language: SupportedLanguage;
}

export interface GeneratedEssayTask {
  prompt: string;
  rubric: RubricItem[];
  totalPoints: number;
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
      error:
        "Selected materials have no readable text to generate a coding task from.",
    };
  }

  return {
    ok: true,
    combinedText: parts.join("\n\n"),
    primaryId: rows[0].id,
    titles: rows.map((r) => r.title || "Untitled"),
  };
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
      error: "Only teachers can generate tasks." as const,
      supabase: null,
      userId: null,
    };
  }

  return { error: null, supabase, userId: userData.user.id };
}

export async function generateCodingAction(input: {
  materialId: string;
  materialIds?: string[];
  sectionIndex?: number;
  language: string;
  difficulty: "easy" | "medium" | "hard";
  points: number;
  teacherRequest?: string;
}): Promise<
  | {
      ok: true;
      model: string;
      durationMs: number;
      task: GeneratedCodingTask;
    }
  | { ok: false; error: string }
> {
  if (!SUPPORTED_LANGUAGES.includes(input.language as SupportedLanguage)) {
    return { ok: false, error: "Please select a supported language." };
  }
  const language = input.language as SupportedLanguage;

  const points = Math.floor(input.points);
  if (!Number.isFinite(points) || points < 5 || points > 100) {
    return { ok: false, error: "Total points must be between 5 and 100." };
  }

  const auth = await requireTeacher();
  if (auth.error || !auth.supabase || !auth.userId) {
    return { ok: false, error: auth.error ?? "Unauthorized." };
  }

  const targetIds =
    input.materialIds && input.materialIds.length > 0
      ? input.materialIds
      : [input.materialId];

  const loaded = await loadCombinedMaterialText(
    auth.supabase,
    auth.userId,
    targetIds
  );
  if (!loaded.ok) return { ok: false, error: loaded.error };

  const selectedText = sliceSection(
    loaded.combinedText,
    Math.max(0, Math.floor(input.sectionIndex ?? 0))
  );

  const result = await callGeminiJson({
    systemInstruction: buildCodingSystemPrompt({
      language,
      difficulty: input.difficulty,
      points,
      teacherRequest: input.teacherRequest,
    }),
    userContent: buildMcqUserContent(selectedText),
    responseSchema: CODING_GEMINI_RESPONSE_SCHEMA,
    zodSchema: CodingResponseSchema,
    purpose: "generate_coding",
  });

  await logAiRequest({
    teacherId: auth.userId,
    purpose: "generate_coding",
    modelName: result.model,
    status: result.ok ? "ok" : result.rateLimited ? "rate_limited" : "error",
    errorMessage: result.ok ? null : result.error,
  });

  if (!result.ok) return { ok: false, error: result.error };
  if (result.data.problem?.trim()) {
    return { ok: false, error: result.data.problem.trim() };
  }

  const rubric = result.data.rubric ?? [];
  if (rubric.length < 3 || rubric.length > 5) {
    return {
      ok: false,
      error: `AI returned ${rubric.length} rubric criteria (expected 3 to 5). Output was rejected.`,
    };
  }

  const sum = rubric.reduce((acc, item) => acc + item.points, 0);
  if (sum !== points) {
    return {
      ok: false,
      error: `Rubric points totaled ${sum} instead of ${points}. Output was rejected.`,
    };
  }

  if (!result.data.title?.trim() || !result.data.instructions?.trim()) {
    return {
      ok: false,
      error: "AI omitted the coding task title or instructions. Output was rejected.",
    };
  }

  if (!result.data.expectedOutput?.trim()) {
    return {
      ok: false,
      error: "AI omitted the estimated output. Please try generating again.",
    };
  }

  return {
    ok: true,
    model: result.model,
    durationMs: result.durationMs,
    task: {
      title: result.data.title.trim(),
      instructions: result.data.instructions.trim(),
      sampleInput: result.data.sampleInput?.trim() || undefined,
      expectedOutput: result.data.expectedOutput.trim(),
      rubric,
      totalPoints: sum,
      language,
    },
  };
}

export async function generateEssayAction(input: {
  codingInstructions: string;
  points: number;
}): Promise<
  | {
      ok: true;
      model: string;
      durationMs: number;
      task: GeneratedEssayTask;
    }
  | { ok: false; error: string }
> {
  const instructions = input.codingInstructions.trim();
  if (!instructions) {
    return {
      ok: false,
      error: "Generate or enter coding task instructions first.",
    };
  }

  const points = Math.floor(input.points);
  if (!Number.isFinite(points) || points < 4 || points > 100) {
    return { ok: false, error: "Total points must be between 4 and 100." };
  }

  const auth = await requireTeacher();
  if (auth.error || !auth.userId) {
    return { ok: false, error: auth.error ?? "Unauthorized." };
  }

  const result = await callGeminiJson({
    systemInstruction: buildEssaySystemPrompt({ points }),
    userContent: buildEssayUserContent(instructions),
    responseSchema: ESSAY_GEMINI_RESPONSE_SCHEMA,
    zodSchema: EssayResponseSchema,
    purpose: "generate_essay",
  });

  await logAiRequest({
    teacherId: auth.userId,
    purpose: "generate_essay",
    modelName: result.model,
    status: result.ok ? "ok" : result.rateLimited ? "rate_limited" : "error",
    errorMessage: result.ok ? null : result.error,
  });

  if (!result.ok) return { ok: false, error: result.error };
  if (result.data.problem?.trim()) {
    return { ok: false, error: result.data.problem.trim() };
  }

  const rubric = result.data.rubric ?? [];
  if (rubric.length < 3 || rubric.length > 4) {
    return {
      ok: false,
      error: `AI returned ${rubric.length} rubric criteria (expected 3 or 4). Output was rejected.`,
    };
  }

  const sum = rubric.reduce((acc, item) => acc + item.points, 0);
  if (sum !== points) {
    return {
      ok: false,
      error: `Essay rubric points totaled ${sum} instead of ${points}. Output was rejected.`,
    };
  }

  if (!result.data.prompt?.trim()) {
    return {
      ok: false,
      error: "AI omitted the essay prompt. Output was rejected.",
    };
  }

  return {
    ok: true,
    model: result.model,
    durationMs: result.durationMs,
    task: {
      prompt: result.data.prompt.trim(),
      rubric,
      totalPoints: sum,
    },
  };
}

export async function saveCodingDraftAction(input: {
  materialId: string;
  libraryTitle: string;
  modelName?: string | null;
  task: GeneratedCodingTask;
}): Promise<{ ok: true; savedId: string } | { ok: false; error: string }> {
  const auth = await requireTeacher();
  if (auth.error || !auth.userId) {
    return { ok: false, error: auth.error ?? "Unauthorized." };
  }

  const totalPoints = input.task.rubric.reduce(
    (sum, r) => sum + (Number(r.points) || 0),
    0
  );

  const saved = await saveGeneration({
    teacherId: auth.userId,
    materialId: input.materialId,
    kind: "coding",
    title:
      input.libraryTitle.trim() ||
      `${input.task.title} (${input.task.language})`,
    payload: {
      ...input.task,
      totalPoints,
    } as unknown as Record<string, unknown>,
    modelName: input.modelName ?? null,
  });

  if ("error" in saved) return { ok: false, error: saved.error };
  return { ok: true, savedId: saved.id };
}

export async function saveEssayDraftAction(input: {
  libraryTitle: string;
  codingInstructions: string;
  modelName?: string | null;
  task: GeneratedEssayTask;
}): Promise<{ ok: true; savedId: string } | { ok: false; error: string }> {
  const auth = await requireTeacher();
  if (auth.error || !auth.userId) {
    return { ok: false, error: auth.error ?? "Unauthorized." };
  }

  const totalPoints = input.task.rubric.reduce(
    (sum, r) => sum + (Number(r.points) || 0),
    0
  );

  const saved = await saveGeneration({
    teacherId: auth.userId,
    kind: "essay",
    title: input.libraryTitle.trim() || `Essay Prompt (${totalPoints} pts)`,
    payload: {
      codingInstructions: input.codingInstructions.trim(),
      ...input.task,
      totalPoints,
    },
    modelName: input.modelName ?? null,
  });

  if ("error" in saved) return { ok: false, error: saved.error };
  return { ok: true, savedId: saved.id };
}
