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
  generateCodingAction,
  generateEssayAction,
  saveCodingDraftAction,
  saveEssayDraftAction,
  type GeneratedCodingTask,
  type GeneratedEssayTask,
  type RubricItem,
} from "./generate-coding-essay-actions";
import type { MaterialRow } from "./materials-client";

const SECTION_MAX_CHARS = 45_000;
const LANGUAGES = [
  "Java",
  "JavaScript",
  "PHP",
  "SQL",
  "Visual Basic",
  "C",
  "C++",
  "C#",
] as const;

function EditableRubric({
  rubric,
  onChange,
  disabled,
}: {
  rubric: RubricItem[];
  onChange: (next: RubricItem[]) => void;
  disabled: boolean;
}) {
  const computedSum = rubric.reduce(
    (acc, r) => acc + (Number(r.points) || 0),
    0
  );

  function updateItem(index: number, patch: Partial<RubricItem>) {
    onChange(rubric.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <Label>Scoring rubric</Label>
        <span className="font-mono text-xs text-foreground">
          Total: {computedSum} pts
        </span>
      </div>
      {rubric.map((r, i) => (
        <div
          key={i}
          className="space-y-2 rounded-md border border-border bg-background p-3"
        >
          <div className="flex gap-2">
            <Input
              value={r.criterion}
              onChange={(e) => updateItem(i, { criterion: e.target.value })}
              placeholder="Criterion name"
              disabled={disabled}
            />
            <Input
              type="number"
              min={1}
              value={r.points}
              onChange={(e) =>
                updateItem(i, { points: Number(e.target.value) || 1 })
              }
              className="w-24"
              disabled={disabled}
            />
          </div>
          <Input
            value={r.full}
            onChange={(e) => updateItem(i, { full: e.target.value })}
            placeholder="Full credit"
            disabled={disabled}
          />
          <Input
            value={r.partial}
            onChange={(e) => updateItem(i, { partial: e.target.value })}
            placeholder="Partial credit"
            disabled={disabled}
          />
          <Input
            value={r.zero}
            onChange={(e) => updateItem(i, { zero: e.target.value })}
            placeholder="Zero credit"
            disabled={disabled}
          />
        </div>
      ))}
    </div>
  );
}

export function GenerateCodingEssayDialog({
  materials,
  onClose,
}: {
  materials: MaterialRow[];
  onClose: () => void;
}) {
  const [language, setLanguage] = useState<(typeof LANGUAGES)[number]>("Java");
  const [difficulty, setDifficulty] = useState<"easy" | "medium" | "hard">(
    "medium"
  );
  const [codingPoints, setCodingPoints] = useState(20);
  const [essayPoints, setEssayPoints] = useState(10);
  const [sectionIndex, setSectionIndex] = useState(0);
  const [teacherRequest, setTeacherRequest] = useState("");

  const [busyCoding, setBusyCoding] = useState(false);
  const [savingCoding, setSavingCoding] = useState(false);
  const [codingError, setCodingError] = useState<string | null>(null);
  const [codingNotice, setCodingNotice] = useState<string | null>(null);
  const [codingLibraryTitle, setCodingLibraryTitle] = useState("");
  const [codingTask, setCodingTask] = useState<GeneratedCodingTask | null>(
    null
  );
  const [codingMeta, setCodingMeta] = useState<{
    model: string;
    durationMs: number;
  } | null>(null);

  const [busyEssay, setBusyEssay] = useState(false);
  const [savingEssay, setSavingEssay] = useState(false);
  const [essayError, setEssayError] = useState<string | null>(null);
  const [essayNotice, setEssayNotice] = useState<string | null>(null);
  const [essayLibraryTitle, setEssayLibraryTitle] = useState("");
  const [essayInstructions, setEssayInstructions] = useState("");
  const [essayTask, setEssayTask] = useState<GeneratedEssayTask | null>(null);
  const [essayMeta, setEssayMeta] = useState<{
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

  function discardCoding() {
    setCodingTask(null);
    setCodingMeta(null);
    setCodingError(null);
    setCodingNotice(null);
    setCodingLibraryTitle("");
  }

  function discardEssay() {
    setEssayTask(null);
    setEssayMeta(null);
    setEssayError(null);
    setEssayNotice(null);
    setEssayLibraryTitle("");
  }

  function handleOpenChange(nextOpen: boolean) {
    if (!nextOpen) {
      discardCoding();
      discardEssay();
      setEssayInstructions("");
      setSectionIndex(0);
      onClose();
    }
  }

  async function handleGenerateCoding(e: React.FormEvent) {
    e.preventDefault();
    if (!primaryMaterial) return;

    setBusyCoding(true);
    discardCoding();

    const res = await generateCodingAction({
      materialId: primaryMaterial.id,
      materialIds,
      sectionIndex,
      language,
      difficulty,
      points: codingPoints,
      teacherRequest: teacherRequest.trim() || undefined,
    });

    setBusyCoding(false);

    if (!res.ok) {
      setCodingError(res.error);
      return;
    }

    setCodingTask(res.task);
    setCodingLibraryTitle(`${res.task.title} (${res.task.language})`);
    setCodingMeta({ model: res.model, durationMs: res.durationMs });
    setEssayInstructions(res.task.instructions);
  }

  async function handleSaveCoding() {
    if (!primaryMaterial || !codingTask) return;
    setSavingCoding(true);
    setCodingError(null);
    setCodingNotice(null);

    const res = await saveCodingDraftAction({
      materialId: primaryMaterial.id,
      libraryTitle: codingLibraryTitle,
      modelName: codingMeta?.model ?? null,
      task: codingTask,
    });

    setSavingCoding(false);
    if (!res.ok) {
      setCodingError(res.error);
      return;
    }
    setCodingNotice("Coding task saved to your Library.");
  }

  async function handleGenerateEssay(e: React.FormEvent) {
    e.preventDefault();
    setBusyEssay(true);
    discardEssay();

    const res = await generateEssayAction({
      codingInstructions: essayInstructions,
      points: essayPoints,
    });

    setBusyEssay(false);

    if (!res.ok) {
      setEssayError(res.error);
      return;
    }

    setEssayTask(res.task);
    setEssayLibraryTitle(`Essay Prompt (${res.task.totalPoints} pts)`);
    setEssayMeta({ model: res.model, durationMs: res.durationMs });
  }

  async function handleSaveEssay() {
    if (!essayTask) return;
    setSavingEssay(true);
    setEssayError(null);
    setEssayNotice(null);

    const res = await saveEssayDraftAction({
      libraryTitle: essayLibraryTitle,
      codingInstructions: essayInstructions,
      modelName: essayMeta?.model ?? null,
      task: essayTask,
    });

    setSavingEssay(false);
    if (!res.ok) {
      setEssayError(res.error);
      return;
    }
    setEssayNotice("Essay prompt saved to your Library.");
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-h-[90vh] w-[95vw] overflow-y-auto sm:max-w-5xl">
        <DialogHeader>
          <DialogTitle>Generate Coding Task &amp; Essay Prompt</DialogTitle>
          <DialogDescription>
            Source: {sourceLabel} ({textLength.toLocaleString()} characters
            extracted)
          </DialogDescription>
        </DialogHeader>

        {/* Section 1: Coding Task */}
        <form
          onSubmit={handleGenerateCoding}
          className="flex flex-col gap-3 rounded-md border border-border bg-card p-4"
        >
          <h3 className="text-sm font-semibold text-foreground">
            1. Coding Task &amp; Rubric
          </h3>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="coding-lang">Language</Label>
              <select
                id="coding-lang"
                value={language}
                onChange={(e) =>
                  setLanguage(e.target.value as (typeof LANGUAGES)[number])
                }
                disabled={busyCoding || savingCoding}
                className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm text-foreground"
              >
                {LANGUAGES.map((lang) => (
                  <option key={lang} value={lang}>
                    {lang}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="coding-diff">Difficulty</Label>
              <select
                id="coding-diff"
                value={difficulty}
                onChange={(e) =>
                  setDifficulty(e.target.value as "easy" | "medium" | "hard")
                }
                disabled={busyCoding || savingCoding}
                className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm text-foreground"
              >
                <option value="easy">Easy</option>
                <option value="medium">Medium</option>
                <option value="hard">Hard</option>
              </select>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="coding-pts">Total points (5–100)</Label>
              <Input
                id="coding-pts"
                type="number"
                min={5}
                max={100}
                value={codingPoints}
                onChange={(e) => setCodingPoints(Number(e.target.value) || 20)}
                disabled={busyCoding || savingCoding}
                required
              />
            </div>
          </div>

          {totalSections > 1 && (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="coding-section">Material section</Label>
              <select
                id="coding-section"
                value={sectionIndex}
                onChange={(e) => setSectionIndex(Number(e.target.value))}
                disabled={busyCoding || savingCoding}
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

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="coding-req">Extra instructions (optional)</Label>
            <Input
              id="coding-req"
              value={teacherRequest}
              onChange={(e) => setTeacherRequest(e.target.value)}
              placeholder="Example: Use simple SELECT and JOIN queries"
              disabled={busyCoding || savingCoding}
            />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" size="sm" disabled={busyCoding || savingCoding}>
              {busyCoding ? "Generating..." : "Generate Coding Task"}
            </Button>
            {codingMeta && (
              <span className="font-mono text-xs text-muted-foreground">
                {codingMeta.model} · {(codingMeta.durationMs / 1000).toFixed(1)}s
              </span>
            )}
            {codingError && (
              <p role="alert" className="text-xs text-destructive">
                {codingError}
              </p>
            )}
          </div>

          {codingTask && (
            <div className="mt-2 space-y-4 border-t border-border pt-4">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div className="flex flex-1 flex-col gap-1.5">
                  <Label htmlFor="coding-lib-title">Title for Library</Label>
                  <Input
                    id="coding-lib-title"
                    value={codingLibraryTitle}
                    onChange={(e) => {
                      setCodingLibraryTitle(e.target.value);
                      setCodingNotice(null);
                    }}
                    disabled={savingCoding}
                  />
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={savingCoding}
                    onClick={discardCoding}
                  >
                    Discard
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={savingCoding}
                    onClick={handleSaveCoding}
                  >
                    {savingCoding ? "Saving..." : "Save to Library"}
                  </Button>
                </div>
                {codingNotice && (
                  <p className="w-full text-xs font-medium text-foreground">
                    {codingNotice}
                  </p>
                )}
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="coding-task-title">Task title</Label>
                <Input
                  id="coding-task-title"
                  value={codingTask.title}
                  onChange={(e) => {
                    setCodingTask({ ...codingTask, title: e.target.value });
                    setCodingNotice(null);
                  }}
                  disabled={savingCoding}
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="coding-task-inst">Student instructions</Label>
                <textarea
                  id="coding-task-inst"
                  rows={3}
                  value={codingTask.instructions}
                  onChange={(e) => {
                    setCodingTask({
                      ...codingTask,
                      instructions: e.target.value,
                    });
                    setEssayInstructions(e.target.value);
                    setCodingNotice(null);
                  }}
                  disabled={savingCoding}
                  className="w-full rounded-md border border-input bg-background p-2 text-sm text-foreground"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="coding-sample-in">Sample input</Label>
                  <textarea
                    id="coding-sample-in"
                    rows={3}
                    value={codingTask.sampleInput ?? ""}
                    onChange={(e) => {
                      setCodingTask({
                        ...codingTask,
                        sampleInput: e.target.value,
                      });
                      setCodingNotice(null);
                    }}
                    disabled={savingCoding}
                    className="w-full rounded-md border border-input bg-background p-2 font-mono text-xs text-foreground"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="coding-sample-out">Estimated output</Label>
                  <textarea
                    id="coding-sample-out"
                    rows={3}
                    value={codingTask.expectedOutput ?? ""}
                    onChange={(e) => {
                      setCodingTask({
                        ...codingTask,
                        expectedOutput: e.target.value,
                      });
                      setCodingNotice(null);
                    }}
                    disabled={savingCoding}
                    className="w-full rounded-md border border-input bg-background p-2 font-mono text-xs text-foreground"
                  />
                </div>
              </div>

              <EditableRubric
                rubric={codingTask.rubric}
                onChange={(next) => {
                  setCodingTask({ ...codingTask, rubric: next });
                  setCodingNotice(null);
                }}
                disabled={savingCoding}
              />
            </div>
          )}
        </form>

        {/* Section 2: Essay Prompt */}
        <form
          onSubmit={handleGenerateEssay}
          className="flex flex-col gap-3 rounded-md border border-border bg-card p-4"
        >
          <h3 className="text-sm font-semibold text-foreground">
            2. Essay Prompt &amp; Rubric
          </h3>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="essay-instructions">
              Coding task instructions (auto-filled when you generate above)
            </Label>
            <textarea
              id="essay-instructions"
              rows={3}
              value={essayInstructions}
              onChange={(e) => setEssayInstructions(e.target.value)}
              placeholder="Generate a coding task above, or paste coding instructions here..."
              disabled={busyEssay || savingEssay}
              className="w-full rounded-md border border-input bg-background p-2 text-sm text-foreground"
              required
            />
          </div>

          <div className="flex flex-wrap items-end gap-3">
            <div className="flex w-44 flex-col gap-1.5">
              <Label htmlFor="essay-pts">Total points (4–100)</Label>
              <Input
                id="essay-pts"
                type="number"
                min={4}
                max={100}
                value={essayPoints}
                onChange={(e) => setEssayPoints(Number(e.target.value) || 10)}
                disabled={busyEssay || savingEssay}
                required
              />
            </div>
            <Button
              type="submit"
              size="sm"
              disabled={busyEssay || savingEssay || !essayInstructions.trim()}
            >
              {busyEssay ? "Generating..." : "Generate Essay Prompt"}
            </Button>
            {essayMeta && (
              <span className="font-mono text-xs text-muted-foreground">
                {essayMeta.model} · {(essayMeta.durationMs / 1000).toFixed(1)}s
              </span>
            )}
            {essayError && (
              <p role="alert" className="text-xs text-destructive">
                {essayError}
              </p>
            )}
          </div>

          {essayTask && (
            <div className="mt-2 space-y-4 border-t border-border pt-4">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div className="flex flex-1 flex-col gap-1.5">
                  <Label htmlFor="essay-lib-title">Title for Library</Label>
                  <Input
                    id="essay-lib-title"
                    value={essayLibraryTitle}
                    onChange={(e) => {
                      setEssayLibraryTitle(e.target.value);
                      setEssayNotice(null);
                    }}
                    disabled={savingEssay}
                  />
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={savingEssay}
                    onClick={discardEssay}
                  >
                    Discard
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={savingEssay}
                    onClick={handleSaveEssay}
                  >
                    {savingEssay ? "Saving..." : "Save to Library"}
                  </Button>
                </div>
                {essayNotice && (
                  <p className="w-full text-xs font-medium text-foreground">
                    {essayNotice}
                  </p>
                )}
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="essay-prompt-draft">
                  Essay prompt for students
                </Label>
                <textarea
                  id="essay-prompt-draft"
                  rows={4}
                  value={essayTask.prompt}
                  onChange={(e) => {
                    setEssayTask({ ...essayTask, prompt: e.target.value });
                    setEssayNotice(null);
                  }}
                  disabled={savingEssay}
                  className="w-full rounded-md border border-input bg-background p-2 text-sm text-foreground"
                />
              </div>

              <EditableRubric
                rubric={essayTask.rubric}
                onChange={(next) => {
                  setEssayTask({ ...essayTask, rubric: next });
                  setEssayNotice(null);
                }}
                disabled={savingEssay}
              />
            </div>
          )}
        </form>
      </DialogContent>
    </Dialog>
  );
}
