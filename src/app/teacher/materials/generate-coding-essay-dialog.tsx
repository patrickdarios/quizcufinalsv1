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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  generateCodingAction,
  generateEssayAction,
  type GeneratedCodingTask,
  type GeneratedEssayTask,
  type RubricItem,
} from "./generate-coding-essay-actions";
import type { MaterialRow } from "./materials-client";

const SECTION_MAX_CHARS = 12_000;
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

function RubricTable({
  rubric,
  totalPoints,
}: {
  rubric: RubricItem[];
  totalPoints: number;
}) {
  const computedSum = rubric.reduce((acc, r) => acc + r.points, 0);
  return (
    <div className="space-y-2">
      <div className="rounded-md border border-border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Criterion</TableHead>
              <TableHead className="w-16 text-right">Pts</TableHead>
              <TableHead>Full / Partial / Zero</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rubric.map((r, i) => (
              <TableRow key={i}>
                <TableCell className="align-top text-xs font-medium text-foreground">
                  {r.criterion}
                </TableCell>
                <TableCell className="align-top text-right font-mono text-xs">
                  {r.points}
                </TableCell>
                <TableCell className="space-y-1 text-xs text-muted-foreground">
                  <p>
                    <span className="font-medium text-foreground">Full:</span>{" "}
                    {r.full}
                  </p>
                  <p>
                    <span className="font-medium text-foreground">
                      Partial:
                    </span>{" "}
                    {r.partial}
                  </p>
                  <p>
                    <span className="font-medium text-foreground">Zero:</span>{" "}
                    {r.zero}
                  </p>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <p className="text-right font-mono text-xs text-foreground">
        Rubric total: {computedSum} / {totalPoints} pts
      </p>
    </div>
  );
}

export function GenerateCodingEssayDialog({
  material,
  onClose,
}: {
  material: MaterialRow | null;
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
  const [busyEssay, setBusyEssay] = useState(false);
  const [codingError, setCodingError] = useState<string | null>(null);
  const [essayError, setEssayError] = useState<string | null>(null);

  const [codingTask, setCodingTask] = useState<GeneratedCodingTask | null>(
    null
  );
  const [codingMeta, setCodingMeta] = useState<{
    model: string;
    durationMs: number;
  } | null>(null);

  const [essayInstructions, setEssayInstructions] = useState("");
  const [essayTask, setEssayTask] = useState<GeneratedEssayTask | null>(null);
  const [essayMeta, setEssayMeta] = useState<{
    model: string;
    durationMs: number;
  } | null>(null);

  const textLength = material?.extracted_text?.length ?? 0;
  const totalSections = Math.max(1, Math.ceil(textLength / SECTION_MAX_CHARS));

  function handleOpenChange(open: boolean) {
    if (!open) {
      setCodingError(null);
      setEssayError(null);
      setCodingTask(null);
      setCodingMeta(null);
      setEssayTask(null);
      setEssayMeta(null);
      setEssayInstructions("");
      setSectionIndex(0);
      onClose();
    }
  }

  async function handleGenerateCoding(e: React.FormEvent) {
    e.preventDefault();
    if (!material) return;

    setBusyCoding(true);
    setCodingError(null);
    setCodingTask(null);
    setCodingMeta(null);

    const res = await generateCodingAction({
      materialId: material.id,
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
    setCodingMeta({ model: res.model, durationMs: res.durationMs });
    setEssayInstructions(res.task.instructions);
  }

  async function handleGenerateEssay(e: React.FormEvent) {
    e.preventDefault();
    setBusyEssay(true);
    setEssayError(null);
    setEssayTask(null);
    setEssayMeta(null);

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
    setEssayMeta({ model: res.model, durationMs: res.durationMs });
  }

  return (
    <Dialog open={Boolean(material)} onOpenChange={handleOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Generate Coding Task &amp; Essay Prompt</DialogTitle>
          <DialogDescription>
            Source: {material?.title ?? "—"} ({textLength.toLocaleString()}{" "}
            characters extracted)
          </DialogDescription>
        </DialogHeader>

        {/* Section 1: Coding Task (Prompt B) */}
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
                disabled={busyCoding}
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
                disabled={busyCoding}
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
                disabled={busyCoding}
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
                disabled={busyCoding}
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
            <Label htmlFor="coding-req">Extra request (optional)</Label>
            <Input
              id="coding-req"
              value={teacherRequest}
              onChange={(e) => setTeacherRequest(e.target.value)}
              placeholder="e.g., Use basic loops and conditionals"
              disabled={busyCoding}
            />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" size="sm" disabled={busyCoding}>
              {busyCoding ? "Generating..." : "Generate coding task"}
            </Button>
            {codingMeta && (
              <span className="font-mono text-xs text-muted-foreground">
                {codingMeta.model} · {(codingMeta.durationMs / 1000).toFixed(1)}
                s
              </span>
            )}
            {codingError && (
              <p role="alert" className="text-xs text-destructive">
                {codingError}
              </p>
            )}
          </div>

          {codingTask && (
            <div className="mt-2 space-y-3 border-t border-border pt-3">
              <div>
                <p className="text-sm font-semibold text-foreground">
                  {codingTask.title} ({codingTask.language})
                </p>
                <p className="mt-1 whitespace-pre-wrap text-xs text-foreground">
                  {codingTask.instructions}
                </p>
              </div>
              {(codingTask.sampleInput || codingTask.expectedOutput) && (
                <div className="grid gap-2 sm:grid-cols-2">
                  {codingTask.sampleInput && (
                    <div className="rounded-md border border-border bg-background p-2 font-mono text-xs">
                      <p className="mb-1 font-sans font-medium text-foreground">
                        Sample input
                      </p>
                      <pre className="whitespace-pre-wrap">
                        {codingTask.sampleInput}
                      </pre>
                    </div>
                  )}
                  {codingTask.expectedOutput && (
                    <div className="rounded-md border border-border bg-background p-2 font-mono text-xs">
                      <p className="mb-1 font-sans font-medium text-foreground">
                        Expected output
                      </p>
                      <pre className="whitespace-pre-wrap">
                        {codingTask.expectedOutput}
                      </pre>
                    </div>
                  )}
                </div>
              )}
              <RubricTable
                rubric={codingTask.rubric}
                totalPoints={codingTask.totalPoints}
              />
            </div>
          )}
        </form>

        {/* Section 2: Essay Prompt (Prompt C) */}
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
              disabled={busyEssay}
              className="w-full rounded-md border border-input bg-background p-2 text-xs text-foreground"
              required
            />
          </div>

          <div className="flex flex-wrap items-end gap-3">
            <div className="flex w-40 flex-col gap-1.5">
              <Label htmlFor="essay-pts">Total points (4–100)</Label>
              <Input
                id="essay-pts"
                type="number"
                min={4}
                max={100}
                value={essayPoints}
                onChange={(e) => setEssayPoints(Number(e.target.value) || 10)}
                disabled={busyEssay}
                required
              />
            </div>
            <Button
              type="submit"
              size="sm"
              disabled={busyEssay || !essayInstructions.trim()}
            >
              {busyEssay ? "Generating..." : "Generate essay prompt"}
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
            <div className="mt-2 space-y-3 border-t border-border pt-3">
              <p className="whitespace-pre-wrap text-xs text-foreground">
                {essayTask.prompt}
              </p>
              <RubricTable
                rubric={essayTask.rubric}
                totalPoints={essayTask.totalPoints}
              />
            </div>
          )}
        </form>
      </DialogContent>
    </Dialog>
  );
}
