"use client";

import { useMemo, useState } from "react";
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
import { EmptyState } from "@/components/shared/states";
import { useToast } from "@/components/shared/toast-provider";
import { Pagination } from "@/components/shared/pagination";
import {
  archiveGenerationAction,
  deleteGenerationAction,
  duplicateGenerationAction,
  updateGenerationAction,
  type GenerationKind,
  type GenerationRow,
} from "./actions";

const KIND_LABELS: Record<GenerationKind, string> = {
  mcq: "Multiple Choice",
  coding: "Coding",
  essay: "Essay",
};

const CHOICE_LETTERS = ["A", "B", "C", "D"];
const PAGE_SIZE = 8;

interface McqQuestion {
  question: string;
  choices: [string, string, string, string];
  correctIndex: number;
  explanation: string;
  sourceQuote?: string;
  quoteVerified?: boolean;
}

interface RubricCriterion {
  criterion: string;
  points: number;
  full: string;
  partial: string;
  zero: string;
}

export function LibraryClient({
  initialItems,
}: {
  initialItems: GenerationRow[];
}) {
  const toast = useToast();
  const [search, setSearch] = useState("");
  const [kindFilter, setKindFilter] = useState<"all" | GenerationKind>("all");
  const [statusFilter, setStatusFilter] = useState<"active" | "archived" | "all">("active");
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [editTarget, setEditTarget] = useState<GenerationRow | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editMcqs, setEditMcqs] = useState<McqQuestion[]>([]);
  const [editCodingTitle, setEditCodingTitle] = useState("");
  const [editInstructions, setEditInstructions] = useState("");
  const [editSampleInput, setEditSampleInput] = useState("");
  const [editExpectedOutput, setEditExpectedOutput] = useState("");
  const [editEssayPrompt, setEditEssayPrompt] = useState("");
  const [editRubric, setEditRubric] = useState<RubricCriterion[]>([]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return initialItems.filter((item) => {
      const isArchived = Boolean(item.archived_at);
      if (statusFilter === "active" && isArchived) return false;
      if (statusFilter === "archived" && !isArchived) return false;
      if (kindFilter !== "all" && item.kind !== kindFilter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.kind.toLowerCase().includes(q) ||
        KIND_LABELS[item.kind].toLowerCase().includes(q)
      );
    });
  }, [initialItems, search, kindFilter, statusFilter]);

  const paginatedItems = filtered.slice(
    (page - 1) * PAGE_SIZE,
    page * PAGE_SIZE
  );

  function openEdit(item: GenerationRow) {
    setError(null);
    setEditTarget(item);
    setEditTitle(item.title);
    const p = item.payload ?? {};

    if (item.kind === "mcq") {
      const qs = Array.isArray(p.questions) ? (p.questions as McqQuestion[]) : [];
      setEditMcqs(
        qs.map((q) => ({
          question: q.question ?? "",
          choices: [
            q.choices?.[0] ?? "",
            q.choices?.[1] ?? "",
            q.choices?.[2] ?? "",
            q.choices?.[3] ?? "",
          ],
          correctIndex: typeof q.correctIndex === "number" ? q.correctIndex : 0,
          explanation: q.explanation ?? "",
          sourceQuote: q.sourceQuote,
          quoteVerified: q.quoteVerified,
        }))
      );
    } else if (item.kind === "coding") {
      setEditCodingTitle(typeof p.title === "string" ? p.title : "");
      setEditInstructions(
        typeof p.instructions === "string" ? p.instructions : ""
      );
      setEditSampleInput(
        typeof p.sampleInput === "string" ? p.sampleInput : ""
      );
      setEditExpectedOutput(
        typeof p.expectedOutput === "string" ? p.expectedOutput : ""
      );
      const r = Array.isArray(p.rubric) ? (p.rubric as RubricCriterion[]) : [];
      setEditRubric(r.map((c) => ({ ...c })));
    } else {
      setEditEssayPrompt(typeof p.prompt === "string" ? p.prompt : "");
      const r = Array.isArray(p.rubric) ? (p.rubric as RubricCriterion[]) : [];
      setEditRubric(r.map((c) => ({ ...c })));
    }
  }

  function updateMcqField(index: number, patch: Partial<McqQuestion>) {
    setEditMcqs((prev) =>
      prev.map((q, i) => (i === index ? { ...q, ...patch } : q))
    );
  }

  function updateMcqChoice(qIndex: number, cIndex: number, value: string) {
    setEditMcqs((prev) =>
      prev.map((q, i) => {
        if (i !== qIndex) return q;
        const next: [string, string, string, string] = [...q.choices];
        next[cIndex] = value;
        return { ...q, choices: next };
      })
    );
  }

  function updateRubricField(index: number, patch: Partial<RubricCriterion>) {
    setEditRubric((prev) =>
      prev.map((r, i) => (i === index ? { ...r, ...patch } : r))
    );
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editTarget) return;

    setBusy(true);
    setError(null);

    let nextPayload: Record<string, unknown> = { ...editTarget.payload };

    if (editTarget.kind === "mcq") {
      nextPayload = {
        ...nextPayload,
        count: editMcqs.length,
        questions: editMcqs,
      };
    } else if (editTarget.kind === "coding") {
      const totalPoints = editRubric.reduce(
        (sum, r) => sum + (Number(r.points) || 0),
        0
      );
      nextPayload = {
        ...nextPayload,
        title: editCodingTitle.trim(),
        instructions: editInstructions.trim(),
        sampleInput: editSampleInput.trim() || undefined,
        expectedOutput: editExpectedOutput.trim() || undefined,
        rubric: editRubric.map((r) => ({
          ...r,
          points: Math.max(1, Number(r.points) || 1),
        })),
        totalPoints,
      };
    } else {
      const totalPoints = editRubric.reduce(
        (sum, r) => sum + (Number(r.points) || 0),
        0
      );
      nextPayload = {
        ...nextPayload,
        prompt: editEssayPrompt.trim(),
        rubric: editRubric.map((r) => ({
          ...r,
          points: Math.max(1, Number(r.points) || 1),
        })),
        totalPoints,
      };
    }

    const res = await updateGenerationAction({
      id: editTarget.id,
      title: editTitle,
      payloadJson: JSON.stringify(nextPayload),
    });

    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      toast.error("Update failed", res.error);
      return;
    }

    toast.success("Changes saved!", `Updated "${editTitle.trim()}".`);
    setEditTarget(null);
  }

  async function handleDuplicate(item: GenerationRow) {
    setBusy(true);
    setError(null);

    const res = await duplicateGenerationAction(item.id);
    setBusy(false);

    if (!res.ok) {
      setError(res.error);
      toast.error("Duplicate failed", res.error);
      return;
    }

    toast.success(
      "Duplicated!",
      `Created a copy of "${item.title}" with no AI call.`
    );
    setPage(1);
  }

  async function handleArchiveToggle(item: GenerationRow) {
    const shouldArchive = !item.archived_at;
    setBusy(true);
    setError(null);

    const res = await archiveGenerationAction(item.id, shouldArchive);
    setBusy(false);

    if (!res.ok) {
      setError(res.error);
      toast.error(shouldArchive ? "Archive failed" : "Restore failed", res.error);
      return;
    }

    toast.success(
      shouldArchive ? "Archived" : "Restored",
      shouldArchive
        ? `"${item.title}" moved to archive.`
        : `"${item.title}" is active again.`
    );
  }

  async function handleDelete(item: GenerationRow) {
    setBusy(true);
    setError(null);

    const res = await deleteGenerationAction(item.id);
    setBusy(false);

    if (!res.ok) {
      setError(res.error);
      toast.error("Delete failed", res.error);
      return;
    }

    toast.success("Deleted from Library", `Removed "${item.title}".`);
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-xl font-semibold text-foreground">Library</h1>
        <p className="text-sm text-muted-foreground">
          Saved AI outputs. Search, filter, edit, archive, duplicate, or delete
          any item with no AI call.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Input
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          placeholder="Search title or type..."
          className="max-w-xs"
        />
        <select
          value={kindFilter}
          onChange={(e) => {
            setKindFilter(e.target.value as "all" | GenerationKind);
            setPage(1);
          }}
          className="flex h-9 rounded-md border border-input bg-background px-3 py-1 text-sm text-foreground"
        >
          <option value="all">All types</option>
          <option value="mcq">Multiple Choice</option>
          <option value="coding">Coding</option>
          <option value="essay">Essay</option>
        </select>
        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value as "active" | "archived" | "all");
            setPage(1);
          }}
          className="flex h-9 rounded-md border border-input bg-background px-3 py-1 text-sm text-foreground"
        >
          <option value="active">Active</option>
          <option value="archived">Archived</option>
          <option value="all">All statuses</option>
        </select>
        {error && (
          <p role="alert" className="text-xs text-destructive">
            {error}
          </p>
        )}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title={
            statusFilter === "archived"
              ? "No archived outputs"
              : "No saved outputs found"
          }
          description={
            statusFilter === "archived"
              ? "Archived library items will appear here when you archive them."
              : "Generate MCQs, a coding task, or an essay prompt from Materials, or adjust your filters."
          }
        />
      ) : (
        <div className="rounded-md border border-border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Title</TableHead>
                <TableHead>Type</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {paginatedItems.map((item) => {
                const isArchived = Boolean(item.archived_at);
                return (
                  <TableRow key={item.id}>
                    <TableCell className="font-medium text-foreground">
                      <span>{item.title}</span>
                      {isArchived && (
                        <span className="ml-2 rounded border border-border bg-muted px-1.5 py-0.5 text-[10px] uppercase text-muted-foreground">
                          Archived
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="text-xs">
                      {KIND_LABELS[item.kind]}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={busy}
                          onClick={() => openEdit(item)}
                        >
                          Open / Edit
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={busy}
                          onClick={() => handleDuplicate(item)}
                        >
                          Duplicate
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={busy}
                          onClick={() => handleArchiveToggle(item)}
                        >
                          {isArchived ? "Restore" : "Archive"}
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={busy}
                          onClick={() => handleDelete(item)}
                        >
                          Delete
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
          <div className="px-4 pb-3">
            <Pagination
              currentPage={page}
              totalItems={filtered.length}
              pageSize={PAGE_SIZE}
              onPageChange={setPage}
            />
          </div>
        </div>
      )}

      <Dialog
        open={Boolean(editTarget)}
        onOpenChange={(open) => {
          if (!open) setEditTarget(null);
        }}
      >
        <DialogContent className="max-h-[90vh] w-[95vw] overflow-y-auto sm:max-w-5xl">
          <DialogHeader>
            <DialogTitle>Edit Saved Output</DialogTitle>
            <DialogDescription>
              {editTarget ? KIND_LABELS[editTarget.kind] : ""}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveEdit} className="flex flex-col gap-5">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="lib-edit-title">Saved title</Label>
              <Input
                id="lib-edit-title"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                disabled={busy}
                required
              />
            </div>

            {editTarget?.kind === "mcq" && (
              <div className="space-y-4">
                <div className="rounded-md border border-border bg-card p-3">
                  <p className="mb-2 text-xs font-semibold text-foreground">
                    Answer Key (changing a letter here updates the question below, and vice versa)
                  </p>
                  <div className="grid grid-cols-5 gap-2 sm:grid-cols-10">
                    {editMcqs.map((q, qIdx) => (
                      <label
                        key={qIdx}
                        className="flex items-center justify-between gap-1 rounded border border-border bg-background px-2 py-1 text-xs"
                      >
                        <span className="font-mono text-muted-foreground">
                          {qIdx + 1}.
                        </span>
                        <select
                          value={q.correctIndex}
                          onChange={(e) =>
                            updateMcqField(qIdx, {
                              correctIndex: Number(e.target.value),
                            })
                          }
                          disabled={busy}
                          aria-label={`Answer key for question ${qIdx + 1}`}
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

                {editMcqs.map((q, qIdx) => (
                  <div
                    key={qIdx}
                    className="space-y-3 rounded-md border border-border bg-background p-4"
                  >
                    <div className="flex flex-col gap-1.5">
                      <Label htmlFor={`q-text-${qIdx}`}>
                        Question {qIdx + 1}
                      </Label>
                      <textarea
                        id={`q-text-${qIdx}`}
                        rows={2}
                        value={q.question}
                        onChange={(e) =>
                          updateMcqField(qIdx, { question: e.target.value })
                        }
                        disabled={busy}
                        className="w-full rounded-md border border-input bg-background p-2 text-sm text-foreground"
                        required
                      />
                    </div>

                    <div className="grid gap-2 sm:grid-cols-2">
                      {q.choices.map((choice, cIdx) => (
                        <div key={cIdx} className="flex items-center gap-2">
                          <input
                            type="radio"
                            name={`correct-${qIdx}`}
                            checked={q.correctIndex === cIdx}
                            onChange={() =>
                              updateMcqField(qIdx, { correctIndex: cIdx })
                            }
                            aria-label={`Mark choice ${CHOICE_LETTERS[cIdx]} correct`}
                          />
                          <span className="w-4 text-xs font-medium text-muted-foreground">
                            {CHOICE_LETTERS[cIdx]}.
                          </span>
                          <Input
                            value={choice}
                            onChange={(e) =>
                              updateMcqChoice(qIdx, cIdx, e.target.value)
                            }
                            disabled={busy}
                            required
                          />
                        </div>
                      ))}
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <Label htmlFor={`q-exp-${qIdx}`}>Explanation</Label>
                      <Input
                        id={`q-exp-${qIdx}`}
                        value={q.explanation}
                        onChange={(e) =>
                          updateMcqField(qIdx, { explanation: e.target.value })
                        }
                        disabled={busy}
                        required
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}

            {editTarget?.kind === "coding" && (
              <div className="space-y-4">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="coding-title-edit">Task title</Label>
                  <Input
                    id="coding-title-edit"
                    value={editCodingTitle}
                    onChange={(e) => setEditCodingTitle(e.target.value)}
                    disabled={busy}
                    required
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="coding-inst-edit">Instructions</Label>
                  <textarea
                    id="coding-inst-edit"
                    rows={4}
                    value={editInstructions}
                    onChange={(e) => setEditInstructions(e.target.value)}
                    disabled={busy}
                    className="w-full rounded-md border border-input bg-background p-2 text-sm text-foreground"
                    required
                  />
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="coding-sample-edit">Sample input</Label>
                    <textarea
                      id="coding-sample-edit"
                      rows={3}
                      value={editSampleInput}
                      onChange={(e) => setEditSampleInput(e.target.value)}
                      disabled={busy}
                      className="w-full rounded-md border border-input bg-background p-2 font-mono text-xs text-foreground"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="coding-out-edit">Estimated output</Label>
                    <textarea
                      id="coding-out-edit"
                      rows={3}
                      value={editExpectedOutput}
                      onChange={(e) => setEditExpectedOutput(e.target.value)}
                      disabled={busy}
                      className="w-full rounded-md border border-input bg-background p-2 font-mono text-xs text-foreground"
                    />
                  </div>
                </div>
              </div>
            )}

            {editTarget?.kind === "essay" && (
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="essay-prompt-edit">Essay prompt</Label>
                <textarea
                  id="essay-prompt-edit"
                  rows={4}
                  value={editEssayPrompt}
                  onChange={(e) => setEditEssayPrompt(e.target.value)}
                  disabled={busy}
                  className="w-full rounded-md border border-input bg-background p-2 text-sm text-foreground"
                  required
                />
              </div>
            )}

            {(editTarget?.kind === "coding" || editTarget?.kind === "essay") &&
              editRubric.length > 0 && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <Label>Rubric criteria</Label>
                    <span className="font-mono text-xs text-muted-foreground">
                      Total:{" "}
                      {editRubric.reduce(
                        (s, r) => s + (Number(r.points) || 0),
                        0
                      )}{" "}
                      pts
                    </span>
                  </div>
                  {editRubric.map((r, rIdx) => (
                    <div
                      key={rIdx}
                      className="space-y-2 rounded-md border border-border bg-background p-3"
                    >
                      <div className="flex gap-2">
                        <Input
                          value={r.criterion}
                          onChange={(e) =>
                            updateRubricField(rIdx, {
                              criterion: e.target.value,
                            })
                          }
                          placeholder="Criterion name"
                          disabled={busy}
                          required
                        />
                        <Input
                          type="number"
                          min={1}
                          value={r.points}
                          onChange={(e) =>
                            updateRubricField(rIdx, {
                              points: Number(e.target.value) || 1,
                            })
                          }
                          className="w-20"
                          disabled={busy}
                          required
                        />
                      </div>
                      <Input
                        value={r.full}
                        onChange={(e) =>
                          updateRubricField(rIdx, { full: e.target.value })
                        }
                        placeholder="Full credit"
                        disabled={busy}
                      />
                      <Input
                        value={r.partial}
                        onChange={(e) =>
                          updateRubricField(rIdx, { partial: e.target.value })
                        }
                        placeholder="Partial credit"
                        disabled={busy}
                      />
                      <Input
                        value={r.zero}
                        onChange={(e) =>
                          updateRubricField(rIdx, { zero: e.target.value })
                        }
                        placeholder="Zero credit"
                        disabled={busy}
                      />
                    </div>
                  ))}
                </div>
              )}

            <div className="flex items-center gap-3">
              <Button type="submit" size="sm" disabled={busy}>
                {busy ? "Saving..." : "Save changes"}
              </Button>
              {error && (
                <p role="alert" className="text-xs text-destructive">
                  {error}
                </p>
              )}
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
