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
import {
  fillRemainingMcqAction,
  generateMcqAction,
  saveMcqDraftAction,
  type VerifiedMcq,
} from "./generate-actions";
import type { MaterialRow } from "./materials-client";

const SECTION_MAX_CHARS = 45_000;
const CHOICE_LETTERS = ["A", "B", "C", "D"];

function makeBlankQuestion(): VerifiedMcq {
  return {
    question: "",
    choices: ["", "", "", ""],
    correctIndex: 0,
    explanation: "",
    sourceQuote: "Added manually by teacher",
    quoteVerified: true,
  };
}

export function GenerateMcqDialog({
  materials,
  onClose,
}: {
  materials: MaterialRow[];
  onClose: () => void;
}) {
  const [count, setCount] = useState(5);
  const [difficulty, setDifficulty] = useState<"easy" | "medium" | "hard">(
    "medium"
  );
  const [sectionIndex, setSectionIndex] = useState(0);
  const [teacherRequest, setTeacherRequest] = useState("");
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [filling, setFilling] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [savedTitle, setSavedTitle] = useState("");
  const [questions, setQuestions] = useState<VerifiedMcq[] | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [coverageNote, setCoverageNote] = useState<string | null>(null);
  const [meta, setMeta] = useState<{ model: string; durationMs: number } | null>(
    null
  );

  // Confirmation dialog state when material covers fewer questions than requested
  const [partialPrompt, setPartialPrompt] = useState<{
    questions: VerifiedMcq[];
    warnings: string[];
    coveredCount: number;
    requestedCount: number;
    model: string;
    durationMs: number;
  } | null>(null);

  const open = materials.length > 0;
  const primaryMaterial = materials[0] ?? null;
  const materialIds = materials.map((m) => m.id);
  const sourceLabel =
    materials.length === 1
      ? materials[0].title ?? "Untitled"
      : `${materials.length} files (${materials.map((m) => m.title || "Untitled").join(", ")})`;
  const textLength = materials.reduce(
    (sum, m) => sum + (m.extracted_text?.length ?? 0),
    0
  );
  const totalSections = Math.max(1, Math.ceil(textLength / SECTION_MAX_CHARS));

  function resetDraft() {
    setError(null);
    setSaveNotice(null);
    setSavedTitle("");
    setQuestions(null);
    setWarnings([]);
    setCoverageNote(null);
    setMeta(null);
    setPartialPrompt(null);
  }

  function handleOpenChange(nextOpen: boolean) {
    if (!nextOpen) {
      resetDraft();
      setSectionIndex(0);
      onClose();
    }
  }

  async function handleGenerate(e: React.FormEvent) {
    e.preventDefault();
    if (!primaryMaterial) return;

    setBusy(true);
    resetDraft();

    const res = await generateMcqAction({
      materialId: primaryMaterial.id,
      materialIds,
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

    if (res.partial) {
      setPartialPrompt({
        questions: res.questions,
        warnings: res.warnings,
        coveredCount: res.coveredCount,
        requestedCount: res.requestedCount,
        model: res.model,
        durationMs: res.durationMs,
      });
      return;
    }

    const defaultLabel =
      materials.length === 1
        ? primaryMaterial.title || "Material"
        : `${materials.length} Materials`;

    setQuestions(res.questions);
    setWarnings(res.warnings);
    setSavedTitle(
      `${defaultLabel} — ${res.questions.length} Multiple Choice (${difficulty})`
    );
    setMeta({ model: res.model, durationMs: res.durationMs });
  }

  function handleChooseManualFill() {
    if (!partialPrompt || !primaryMaterial) return;
    const remaining = partialPrompt.requestedCount - partialPrompt.coveredCount;
    const blanks = Array.from({ length: remaining }, () => makeBlankQuestion());
    const defaultLabel =
      materials.length === 1
        ? primaryMaterial.title || "Material"
        : `${materials.length} Materials`;

    setQuestions([...partialPrompt.questions, ...blanks]);
    setWarnings(partialPrompt.warnings);
    setCoverageNote(
      `Your file(s) only covered questions 1–${partialPrompt.coveredCount}. Fill in the blank questions below, or leave them blank — any blank questions will be skipped when you save.`
    );
    setSavedTitle(
      `${defaultLabel} — ${partialPrompt.requestedCount} Multiple Choice (${difficulty})`
    );
    setMeta({
      model: partialPrompt.model,
      durationMs: partialPrompt.durationMs,
    });
    setPartialPrompt(null);
  }

  async function handleChooseAiFill() {
    if (!partialPrompt || !primaryMaterial) return;
    setFilling(true);
    setError(null);

    const neededCount =
      partialPrompt.requestedCount - partialPrompt.coveredCount;
    const res = await fillRemainingMcqAction({
      materialId: primaryMaterial.id,
      materialIds,
      neededCount,
      difficulty,
      existingQuestions: partialPrompt.questions.map((q) => q.question),
    });

    setFilling(false);

    if (!res.ok) {
      setError(res.error);
      setPartialPrompt(null);
      return;
    }

    const combined = [...partialPrompt.questions, ...res.questions];
    const defaultLabel =
      materials.length === 1
        ? primaryMaterial.title || "Material"
        : `${materials.length} Materials`;

    setQuestions(combined);
    setWarnings(partialPrompt.warnings);
    setCoverageNote(
      `Questions 1–${partialPrompt.coveredCount} came from your file(s). The remaining ${res.questions.length} questions were added by AI based on the topic — please review them before saving.`
    );
    setSavedTitle(
      `${defaultLabel} — ${combined.length} Multiple Choice (${difficulty})`
    );
    setMeta({
      model: res.model,
      durationMs: partialPrompt.durationMs + res.durationMs,
    });
    setPartialPrompt(null);
  }

  function updateQuestion(index: number, patch: Partial<VerifiedMcq>) {
    setQuestions((prev) =>
      prev ? prev.map((q, i) => (i === index ? { ...q, ...patch } : q)) : prev
    );
    setSaveNotice(null);
  }

  function updateChoice(qIndex: number, cIndex: number, value: string) {
    setQuestions((prev) =>
      prev
        ? prev.map((q, i) => {
            if (i !== qIndex) return q;
            const next: [string, string, string, string] = [...q.choices];
            next[cIndex] = value;
            return { ...q, choices: next };
          })
        : prev
    );
    setSaveNotice(null);
  }

  async function handleSaveToLibrary() {
    if (!primaryMaterial || !questions) return;
    setSaving(true);
    setError(null);
    setSaveNotice(null);

    const res = await saveMcqDraftAction({
      materialId: primaryMaterial.id,
      title: savedTitle,
      difficulty,
      teacherRequest: teacherRequest.trim() || null,
      modelName: meta?.model ?? null,
      questions,
      warnings,
    });

    setSaving(false);

    if (!res.ok) {
      setError(res.error);
      return;
    }

    setSaveNotice(
      `Saved ${res.savedCount} question(s) to your Library (blank questions were skipped).`
    );
  }

  return (
    <>
      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent className="max-h-[90vh] w-[95vw] overflow-y-auto sm:max-w-5xl">
          <DialogHeader>
            <DialogTitle>Generate Multiple Choice Questions</DialogTitle>
            <DialogDescription>
              Source: {sourceLabel} ({textLength.toLocaleString()} characters
              extracted)
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleGenerate} className="flex flex-col gap-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="mc-count">Number of questions (1–50)</Label>
                <Input
                  id="mc-count"
                  type="number"
                  min={1}
                  max={50}
                  value={count}
                  onChange={(e) => setCount(Number(e.target.value) || 5)}
                  disabled={busy || saving || filling}
                  required
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="mc-difficulty">Difficulty</Label>
                <select
                  id="mc-difficulty"
                  value={difficulty}
                  onChange={(e) =>
                    setDifficulty(e.target.value as "easy" | "medium" | "hard")
                  }
                  disabled={busy || saving || filling}
                  className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm text-foreground"
                >
                  <option value="easy">Easy</option>
                  <option value="medium">Medium</option>
                  <option value="hard">Hard</option>
                </select>
              </div>

              {totalSections > 1 && (
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="mc-section">Section</Label>
                  <select
                    id="mc-section"
                    value={sectionIndex}
                    onChange={(e) => setSectionIndex(Number(e.target.value))}
                    disabled={busy || saving || filling}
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
              <Label htmlFor="mc-request">Extra instructions (optional)</Label>
              <Input
                id="mc-request"
                value={teacherRequest}
                onChange={(e) => setTeacherRequest(e.target.value)}
                placeholder="Example: Focus on definitions and simple examples"
                disabled={busy || saving || filling}
              />
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <Button type="submit" size="sm" disabled={busy || saving || filling}>
                {busy ? "Generating..." : "Generate Multiple Choice"}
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

          {coverageNote && (
            <div className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-foreground">
              {coverageNote}
            </div>
          )}

          {warnings.length > 0 && (
            <div className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-foreground">
              <p className="font-medium">Please double-check these questions:</p>
              <ul className="mt-1 list-disc pl-4">
                {warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </div>
          )}

          {questions && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-end justify-between gap-3 rounded-md border border-border bg-card p-3">
                <div className="flex flex-1 flex-col gap-1.5">
                  <Label htmlFor="mc-saved-title">Title for Library</Label>
                  <Input
                    id="mc-saved-title"
                    value={savedTitle}
                    onChange={(e) => {
                      setSavedTitle(e.target.value);
                      setSaveNotice(null);
                    }}
                    disabled={saving}
                  />
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={saving}
                    onClick={resetDraft}
                  >
                    Discard
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={saving}
                    onClick={handleSaveToLibrary}
                  >
                    {saving ? "Saving..." : "Save to Library"}
                  </Button>
                </div>
                {saveNotice && (
                  <p className="w-full text-xs font-medium text-foreground">
                    {saveNotice}
                  </p>
                )}
              </div>

              <div className="rounded-md border border-border bg-card p-3">
                <p className="mb-2 text-xs font-semibold text-foreground">
                  Answer Key (changing a letter here updates the question below, and vice versa)
                </p>
                <div className="grid grid-cols-5 gap-2 sm:grid-cols-10">
                  {questions.map((q, idx) => (
                    <label
                      key={idx}
                      className="flex items-center justify-between gap-1 rounded border border-border bg-background px-2 py-1 text-xs"
                    >
                      <span className="font-mono text-muted-foreground">
                        {idx + 1}.
                      </span>
                      <select
                        value={q.correctIndex}
                        onChange={(e) =>
                          updateQuestion(idx, {
                            correctIndex: Number(e.target.value),
                          })
                        }
                        disabled={saving}
                        aria-label={`Answer key for question ${idx + 1}`}
                        className="bg-transparent font-medium text-foreground focus:outline-none"
                      >
                        {CHOICE_LETTERS.map((letter, cIdx) => (
                          <option key={letter} value={cIdx}>
                            {letter}
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
                </div>
              </div>

              {questions.map((q, idx) => (
                <div
                  key={idx}
                  className="space-y-3 rounded-md border border-border bg-background p-4"
                >
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor={`gen-q-${idx}`}>
                      Question {idx + 1}{" "}
                      {!q.question.trim() && (
                        <span className="text-xs font-normal text-muted-foreground">
                          (blank — fill in or leave blank to skip when saving)
                        </span>
                      )}
                    </Label>
                    <textarea
                      id={`gen-q-${idx}`}
                      rows={2}
                      value={q.question}
                      onChange={(e) =>
                        updateQuestion(idx, { question: e.target.value })
                      }
                      placeholder="Type question here..."
                      disabled={saving}
                      className="w-full rounded-md border border-input bg-background p-2 text-sm text-foreground"
                    />
                  </div>

                  <div className="grid gap-2 sm:grid-cols-2">
                    {q.choices.map((choice, cIdx) => (
                      <div key={cIdx} className="flex items-center gap-2">
                        <input
                          type="radio"
                          name={`gen-correct-${idx}`}
                          checked={q.correctIndex === cIdx}
                          onChange={() =>
                            updateQuestion(idx, { correctIndex: cIdx })
                          }
                          aria-label={`Mark choice ${CHOICE_LETTERS[cIdx]} as correct`}
                        />
                        <span className="w-4 text-xs font-medium text-muted-foreground">
                          {CHOICE_LETTERS[cIdx]}.
                        </span>
                        <Input
                          value={choice}
                          placeholder={`Choice ${CHOICE_LETTERS[cIdx]}`}
                          onChange={(e) =>
                            updateChoice(idx, cIdx, e.target.value)
                          }
                          disabled={saving}
                        />
                      </div>
                    ))}
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor={`gen-exp-${idx}`}>Explanation</Label>
                    <Input
                      id={`gen-exp-${idx}`}
                      value={q.explanation}
                      placeholder="Short explanation (optional)"
                      onChange={(e) =>
                        updateQuestion(idx, { explanation: e.target.value })
                      }
                      disabled={saving}
                    />
                  </div>

                  <p className="text-xs text-muted-foreground">
                    <span className="font-medium text-foreground">
                      From your file:
                    </span>{" "}
                    &ldquo;{q.sourceQuote}&rdquo;{" "}
                    {!q.quoteVerified && (
                      <span className="font-medium text-destructive">
                        (Not found exactly in your file — please double-check)
                      </span>
                    )}
                  </p>
                </div>
              ))}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Confirmation dialog when material only covers part of the requested count */}
      <Dialog
        open={Boolean(partialPrompt)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setPartialPrompt(null);
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Not enough content for all questions</DialogTitle>
            <DialogDescription>
              Your file(s) covered{" "}
              <span className="font-medium text-foreground">
                {partialPrompt?.coveredCount}
              </span>{" "}
              out of{" "}
              <span className="font-medium text-foreground">
                {partialPrompt?.requestedCount}
              </span>{" "}
              questions. How would you like to handle the remaining{" "}
              {(partialPrompt?.requestedCount ?? 0) -
                (partialPrompt?.coveredCount ?? 0)}{" "}
              questions?
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-2 pt-2">
            <Button
              type="button"
              onClick={handleChooseManualFill}
              disabled={filling}
            >
              Fill remaining questions manually
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={handleChooseAiFill}
              disabled={filling}
            >
              {filling
                ? "Creating remaining questions..."
                : "Let AI create the remaining questions"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
