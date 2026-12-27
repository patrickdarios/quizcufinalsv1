"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { generateMcqAction, type VerifiedMcq } from "./generate-actions";
import type { MaterialRow } from "./materials-client";

const SECTION_MAX_CHARS = 12_000;
const CHOICE_LETTERS = ["A", "B", "C", "D"];

export function GenerateMcqDialog({
  material,
  onClose,
}: {
  material: MaterialRow | null;
  onClose: () => void;
}) {
  const [count, setCount] = useState(5);
  const [difficulty, setDifficulty] = useState<"easy" | "medium" | "hard">(
    "medium"
  );
  const [sectionIndex, setSectionIndex] = useState(0);
  const [teacherRequest, setTeacherRequest] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [questions, setQuestions] = useState<VerifiedMcq[] | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [meta, setMeta] = useState<{ model: string; durationMs: number } | null>(
    null
  );

  const textLength = material?.extracted_text?.length ?? 0;
  const totalSections = Math.max(1, Math.ceil(textLength / SECTION_MAX_CHARS));

  function handleOpenChange(open: boolean) {
    if (!open) {
      setError(null);
      setQuestions(null);
      setWarnings([]);
      setMeta(null);
      setSectionIndex(0);
      onClose();
    }
  }

  async function handleGenerate(e: React.FormEvent) {
    e.preventDefault();
    if (!material) return;

    setBusy(true);
    setError(null);
    setQuestions(null);
    setWarnings([]);
    setMeta(null);

    const res = await generateMcqAction({
      materialId: material.id,
      sectionIndex,
      count,
      difficulty,
      teacherRequest: teacherRequest.trim() || undefined,
    });

    setBusy(false);

    if (!res.ok) {
      setError(res.error);
      return;
    }

    setQuestions(res.questions);
    setWarnings(res.warnings);
    setMeta({ model: res.model, durationMs: res.durationMs });
  }

  return (
    <Dialog open={Boolean(material)} onOpenChange={handleOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Generate Multiple Choice Questions</DialogTitle>
          <DialogDescription>
            Source: {material?.title ?? "—"} ({textLength.toLocaleString()}{" "}
            characters extracted)
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleGenerate} className="flex flex-col gap-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="mcq-count">Questions (1–20)</Label>
              <Input
                id="mcq-count"
                type="number"
                min={1}
                max={20}
                value={count}
                onChange={(e) => setCount(Number(e.target.value) || 5)}
                disabled={busy}
                required
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="mcq-difficulty">Difficulty</Label>
              <select
                id="mcq-difficulty"
                value={difficulty}
                onChange={(e) =>
                  setDifficulty(e.target.value as "easy" | "medium" | "hard")
                }
                disabled={busy}
                className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm text-foreground"
              >
                <option value="easy">Easy</option>
                <option value="medium">Medium</option>
                <option value="hard">Hard</option>
              </select>
            </div>

            {totalSections > 1 && (
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="mcq-section">Section</Label>
                <select
                  id="mcq-section"
                  value={sectionIndex}
                  onChange={(e) => setSectionIndex(Number(e.target.value))}
                  disabled={busy}
                  className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm text-foreground"
                >
                  {Array.from({ length: totalSections }, (_, idx) => (
                    <option key={idx} value={idx}>
                      Section {idx + 1} of {totalSections}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="mcq-request">Extra request (optional)</Label>
            <Input
              id="mcq-request"
              value={teacherRequest}
              onChange={(e) => setTeacherRequest(e.target.value)}
              placeholder="e.g., Focus on 1NF, 2NF, and 3NF examples"
              disabled={busy}
            />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" size="sm" disabled={busy}>
              {busy ? "Generating..." : "Generate MCQs"}
            </Button>
            {meta && (
              <span className="font-mono text-xs text-muted-foreground">
                {meta.model} · {(meta.durationMs / 1000).toFixed(1)}s
              </span>
            )}
            {error && (
              <p role="alert" className="text-xs text-destructive">
                {error}
              </p>
            )}
          </div>
        </form>

        {warnings.length > 0 && (
          <div className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-foreground">
            <p className="font-medium">Quote check warnings:</p>
            <ul className="mt-1 list-disc pl-4">
              {warnings.map((w, i) => (
                <li key={i}>{w}</li>
              ))}
            </ul>
          </div>
        )}

        {questions && (
          <div className="max-h-96 space-y-4 overflow-y-auto rounded-md border border-border bg-background p-4">
            {questions.map((q, idx) => (
              <div
                key={idx}
                className="space-y-2 border-b border-border pb-4 last:border-b-0 last:pb-0"
              >
                <p className="text-sm font-medium text-foreground">
                  {idx + 1}. {q.question}
                </p>
                <ul className="space-y-1 pl-2 text-xs">
                  {q.choices.map((choice, cIdx) => {
                    const isCorrect = cIdx === q.correctIndex;
                    return (
                      <li
                        key={cIdx}
                        className={
                          isCorrect
                            ? "font-semibold text-foreground"
                            : "text-muted-foreground"
                        }
                      >
                        {CHOICE_LETTERS[cIdx]}. {choice}
                        {isCorrect ? " (Correct)" : ""}
                      </li>
                    );
                  })}
                </ul>
                <p className="text-xs text-muted-foreground">
                  <span className="font-medium text-foreground">
                    Explanation:
                  </span>{" "}
                  {q.explanation}
                </p>
                <p className="text-xs text-muted-foreground">
                  <span className="font-medium text-foreground">
                    Source quote:
                  </span>{" "}
                  &ldquo;{q.sourceQuote}&rdquo;{" "}
                  {!q.quoteVerified && (
                    <span className="font-medium text-destructive">
                      [Not matched verbatim]
                    </span>
                  )}
                </p>
              </div>
            ))}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
