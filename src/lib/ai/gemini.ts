import "server-only";
import type { z } from "zod";

const DEFAULT_MODEL = "gemini-3.5-flash-lite";
const DEFAULT_TIMEOUT_MS = 30_000;
const MAX_RETRIES = 2;

export interface GeminiCallOptions<T> {
  systemInstruction: string;
  userContent: string;
  responseSchema: Record<string, unknown>;
  zodSchema: z.ZodType<T>;
  purpose: string;
  timeoutMs?: number;
}

export interface GeminiResult<T> {
  ok: true;
  data: T;
  model: string;
  durationMs: number;
}

export interface GeminiError {
  ok: false;
  error: string;
  status?: number;
  rateLimited?: boolean;
  model: string;
  durationMs: number;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function callGeminiJson<T>(
  opts: GeminiCallOptions<T>
): Promise<GeminiResult<T> | GeminiError> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const model = process.env.GEMINI_MODEL?.trim() || DEFAULT_MODEL;
  const startedAt = Date.now();

  if (!apiKey) {
    return {
      ok: false,
      error: "GEMINI_API_KEY is missing on the server.",
      model,
      durationMs: Date.now() - startedAt,
    };
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const body = JSON.stringify({
    systemInstruction: {
      parts: [{ text: opts.systemInstruction }],
    },
    contents: [
      {
        role: "user",
        parts: [{ text: opts.userContent }],
      },
    ],
    generationConfig: {
      responseMimeType: "application/json",
      responseSchema: opts.responseSchema,
      temperature: 0.2,
      maxOutputTokens: 1200,
    },
  });

  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  let lastError = "AI request failed.";
  let lastStatus: number | undefined;

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
        signal: controller.signal,
        cache: "no-store",
      });

      clearTimeout(timer);
      lastStatus = res.status;

      if (res.status === 429) {
        console.warn(
          `[gemini] purpose=${opts.purpose} model=${model} attempt=${attempt + 1} status=429`
        );
        if (attempt < MAX_RETRIES) {
          await sleep(1500 * Math.pow(2, attempt));
          continue;
        }
        return {
          ok: false,
          error:
            "Gemini rate limit reached. Please wait a minute and try again.",
          status: 429,
          rateLimited: true,
          model,
          durationMs: Date.now() - startedAt,
        };
      }

      if (res.status >= 500) {
        console.warn(
          `[gemini] purpose=${opts.purpose} model=${model} attempt=${attempt + 1} status=${res.status}`
        );
        if (attempt < MAX_RETRIES) {
          await sleep(1000 * Math.pow(2, attempt));
          continue;
        }
        lastError = `Gemini service error (${res.status}). Please try again.`;
        break;
      }

      if (!res.ok) {
        const errText = await res.text().catch(() => "");
        console.error(
          `[gemini] purpose=${opts.purpose} model=${model} status=${res.status} body=${errText.slice(0, 300)}`
        );
        return {
          ok: false,
          error: `Gemini rejected the request (${res.status}). Check your GEMINI_API_KEY and GEMINI_MODEL.`,
          status: res.status,
          model,
          durationMs: Date.now() - startedAt,
        };
      }

      const payload = (await res.json()) as {
        candidates?: Array<{
          content?: { parts?: Array<{ text?: string }> };
        }>;
      };

      const rawText = payload.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!rawText) {
        lastError = "Gemini returned an empty response.";
        if (attempt < MAX_RETRIES) continue;
        break;
      }

      let parsedJson: unknown;
      try {
        parsedJson = JSON.parse(rawText);
      } catch {
        console.warn(
          `[gemini] purpose=${opts.purpose} model=${model} attempt=${attempt + 1} invalid JSON`
        );
        lastError = "AI returned invalid JSON and it was rejected.";
        if (attempt < MAX_RETRIES) continue;
        break;
      }

      const validated = opts.zodSchema.safeParse(parsedJson);
      if (!validated.success) {
        console.warn(
          `[gemini] purpose=${opts.purpose} model=${model} attempt=${attempt + 1} schema mismatch:`,
          validated.error.issues[0]?.message
        );
        lastError = "AI output did not match the required schema and was rejected.";
        if (attempt < MAX_RETRIES) continue;
        break;
      }

      const durationMs = Date.now() - startedAt;
      console.info(
        `[gemini] ok purpose=${opts.purpose} model=${model} attempt=${attempt + 1} ms=${durationMs}`
      );
      return {
        ok: true,
        data: validated.data,
        model,
        durationMs,
      };
    } catch (err) {
      clearTimeout(timer);
      const isAbort = err instanceof Error && err.name === "AbortError";
      lastError = isAbort
        ? "AI request timed out. Try a smaller section of the material."
        : err instanceof Error
          ? err.message
          : "Network error contacting Gemini.";
      console.warn(
        `[gemini] purpose=${opts.purpose} model=${model} attempt=${attempt + 1} error=${lastError}`
      );
      if (attempt < MAX_RETRIES && !isAbort) {
        await sleep(1000 * Math.pow(2, attempt));
        continue;
      }
      break;
    }
  }

  return {
    ok: false,
    error: lastError,
    status: lastStatus,
    model,
    durationMs: Date.now() - startedAt,
  };
}
