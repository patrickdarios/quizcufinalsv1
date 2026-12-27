"use server";

import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { callGeminiJson } from "@/lib/ai/gemini";
import {
  buildMcqSystemPrompt,
  buildMcqUserContent,
} from "@/lib/ai/prompts";

const SECTION_MAX_CHARS = 12_000;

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

function normalizeForMatch(text: string): string {
  return text.toLowerCase().replace(/\s+/g, " ").trim();
}

function sliceSection(text: string, sectionIndex: number): string {
  if (text.length <= SECTION_MAX_CHARS) return text;
  const start = sectionIndex * SECTION_MAX_CHARS;
  return text.slice(start, start + SECTION_MAX_CHARS);
}

export async function generateMcqAction(input: {
  materialId: string;
  sectionIndex?: number;
  count: number;
  difficulty: "easy" | "medium" | "hard";
  teacherRequest?: string;
}): Promise<
  | {
      ok: true;
      model: string;
      durationMs: number;
      questions: VerifiedMcq[];
      warnings: string[];
    }
  | { ok: false; error: string }
> {
  const count = Math.floor(input.count);
  if (!Number.isFinite(count) || count < 1 || count > 20) {
    return { ok: false, error: "Question count must be between 1 and 20." };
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

  const { data: material, error: matError } = await supabase
    .from("materials")
    .select("id, title, extracted_text")
    .eq("id", input.materialId)
    .eq("teacher_id", userData.user.id)
    .maybeSingle();

  if (matError || !material) {
    return { ok: false, error: "Material not found or you do not own it." };
  }

  const fullText = (material.extracted_text ?? "").trim();
  if (!fullText) {
    return {
      ok: false,
      error: "This material has no readable text to generate questions from.",
    };
  }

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

  if (!result.ok) {
    return { ok: false, error: result.error };
  }

  if (result.data.problem?.trim()) {
    return { ok: false, error: result.data.problem.trim() };
  }

  const rawQuestions = result.data.questions ?? [];
  if (rawQuestions.length !== count) {
    return {
      ok: false,
      error: `AI returned ${rawQuestions.length} question(s) instead of ${count}. Output was rejected.`,
    };
  }

  const normalizedSource = normalizeForMatch(selectedText);
  const warnings: string[] = [];
  const verified: VerifiedMcq[] = [];

  for (let i = 0; i < rawQuestions.length; i++) {
    const q = rawQuestions[i];
    const uniqueChoices = new Set(q.choices.map((c) => normalizeForMatch(c)));
    if (uniqueChoices.size !== 4) {
      return {
        ok: false,
        error: `Question ${i + 1} had duplicate choices. Output was rejected.`,
      };
    }

    const normalizedQuote = normalizeForMatch(q.sourceQuote);
    const quoteVerified =
      normalizedQuote.length > 0 && normalizedSource.includes(normalizedQuote);

    if (!quoteVerified) {
      warnings.push(
        `Question ${i + 1}: source quote could not be matched verbatim in the material.`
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

  return {
    ok: true,
    model: result.model,
    durationMs: result.durationMs,
    questions: verified,
    warnings,
  };
}
