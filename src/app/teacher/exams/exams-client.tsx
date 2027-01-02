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
  archiveExamAction,
  createExamFromGenerationAction,
  deleteExamAction,
  postExamAction,
  updateExamSettingsAction,
  type ExamPostingRow,
  type ExamRow,
  type ExamType,
} from "./actions";

const ALL_LANGUAGES = [
  "Java",
  "JavaScript",
  "PHP",
  "SQL",
  "Visual Basic",
  "C",
  "C++",
  "C#",
] as const;

const PAGE_SIZE = 8;

export interface LibraryPickRow {
  id: string;
  kind: ExamType;
  title: string;
}

export interface ClassroomPickRow {
  id: string;
  name: string;
  section: string | null;
}

function formatManila(iso: string): string {
  try {
    return new Intl.DateTimeFormat("en-PH", {
      timeZone: "Asia/Manila",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function ExamsClient({
  exams,
  postings,
  lockedExamIds,
  libraryItems,
  classrooms,
}: {
  exams: ExamRow[];
  postings: ExamPostingRow[];
  lockedExamIds: string[];
  libraryItems: LibraryPickRow[];
  classrooms: ClassroomPickRow[];
}) {
  const toast = useToast();
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<"all" | ExamType>("all");
  const [statusFilter, setStatusFilter] = useState<"active" | "archived" | "all">("active");
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Create exam dialog
  const [createOpen, setCreateOpen] = useState(false);
  const [newExamType, setNewExamType] = useState<ExamType>("mcq");
  const [genId, setGenId] = useState("");
  const [newTitle, setNewTitle] = useState("");
  const [newInstructions, setNewInstructions] = useState("");
  const [newLanguages, setNewLanguages] = useState<string[]>(["Java"]);
  const [newMaxTests, setNewMaxTests] = useState(10);
  const [newCooldown, setNewCooldown] = useState(30);
  const [newBlockPaste, setNewBlockPaste] = useState(true);
  const [newShuffle, setNewShuffle] = useState(false);

  // Post / Schedule dialog
  const [postTarget, setPostTarget] = useState<ExamRow | null>(null);
  const [selectedClassIds, setSelectedClassIds] = useState<string[]>([]);
  const [durationMinutes, setDurationMinutes] = useState(60);
  const [opensAtManila, setOpensAtManila] = useState("");
  const [closesAtManila, setClosesAtManila] = useState("");

  // Edit settings dialog
  const [editTarget, setEditTarget] = useState<ExamRow | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editInstructions, setEditInstructions] = useState("");
  const [editLanguages, setEditLanguages] = useState<string[]>([]);
  const [editMaxTests, setEditMaxTests] = useState(10);
  const [editBlockPaste, setEditBlockPaste] = useState(true);
  const [editShuffle, setEditShuffle] = useState(false);

  const filteredLibraryByType = useMemo(
    () => libraryItems.filter((item) => item.kind === newExamType),
    [libraryItems, newExamType]
  );

  const selectedGen =
    filteredLibraryByType.find((g) => g.id === genId) ?? null;

  const filteredExams = useMemo(() => {
    const q = search.trim().toLowerCase();
    return exams.filter((exam) => {
      const isArchived = Boolean(exam.archived_at);
      if (statusFilter === "active" && isArchived) return false;
      if (statusFilter === "archived" && !isArchived) return false;
      if (typeFilter !== "all" && exam.type !== typeFilter) return false;
      if (!q) return true;
      return (
        exam.title.toLowerCase().includes(q) ||
        exam.type.toLowerCase().includes(q)
      );
    });
  }, [exams, search, typeFilter, statusFilter]);

  const paginatedExams = filteredExams.slice(
    (page - 1) * PAGE_SIZE,
    page * PAGE_SIZE
  );

  function openCreateDialog() {
    const firstType = libraryItems[0]?.kind ?? "mcq";
    const matching = libraryItems.filter((i) => i.kind === firstType);
    setNewExamType(firstType);
    setGenId(matching[0]?.id ?? "");
    setNewTitle(matching[0]?.title ?? "");
    setNewInstructions("");
    setNewBlockPaste(firstType !== "mcq");
    setError(null);
    setCreateOpen(true);
  }

  function handleExamTypeChange(nextType: ExamType) {
    setNewExamType(nextType);
    const matching = libraryItems.filter((i) => i.kind === nextType);
    setGenId(matching[0]?.id ?? "");
    setNewTitle(matching[0]?.title ?? "");
    if (nextType === "mcq") {
      setNewBlockPaste(false);
    } else {
      setNewBlockPaste(true);
    }
  }

  function toggleLang(
    list: string[],
    setList: (next: string[]) => void,
    lang: string
  ) {
    setList(list.includes(lang) ? list.filter((l) => l !== lang) : [...list, lang]);
  }

  function toggleClass(id: string) {
    setSelectedClassIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  async function handleCreateExam(e: React.FormEvent) {
    e.preventDefault();
    if (!genId) {
      const msg = "Please select a Library item matching this exam type.";
      setError(msg);
      toast.error("Missing Library item", msg);
      return;
    }
    setBusy(true);
    setError(null);

    const finalTitle = newTitle.trim() || selectedGen?.title || "Untitled Exam";
    const res = await createExamFromGenerationAction({
      generationId: genId,
      title: finalTitle,
      instructions: newInstructions.trim() || undefined,
      allowedLanguages: newExamType === "coding" ? newLanguages : [],
      maxTests: newMaxTests,
      testCooldownSeconds: newCooldown,
      blockPaste: newExamType === "mcq" ? false : newBlockPaste,
      shuffleQuestions: newShuffle,
    });

    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      toast.error("Could not create exam", res.error);
      return;
    }

    toast.success(
      "Exam created!",
      `"${finalTitle}" was copied from your Library snapshot.`
    );
    setCreateOpen(false);
    setNewTitle("");
    setNewInstructions("");
    setPage(1);
  }

  function openPostDialog(exam: ExamRow) {
    const existing = postings.filter((p) => p.exam_id === exam.id);
    setPostTarget(exam);
    setSelectedClassIds(existing.map((p) => p.classroom_id));
    setDurationMinutes(existing[0]?.duration_minutes ?? 60);
    setOpensAtManila("");
    setClosesAtManila("");
    setError(null);
  }

  async function handlePostExam(e: React.FormEvent) {
    e.preventDefault();
    if (!postTarget) return;
    setBusy(true);
    setError(null);

    const res = await postExamAction({
      examId: postTarget.id,
      classroomIds: selectedClassIds,
      durationMinutes,
      opensAtManila,
      closesAtManila,
    });

    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      toast.error("Posting failed", res.error);
      return;
    }

    toast.success(
      "Exam posted!",
      `"${postTarget.title}" is scheduled for ${selectedClassIds.length} class(es).`
    );
    setPostTarget(null);
  }

  function openEditDialog(exam: ExamRow) {
    setEditTarget(exam);
    setEditTitle(exam.title);
    setEditInstructions(exam.instructions);
    setEditLanguages(exam.allowed_languages ?? []);
    setEditMaxTests(exam.max_tests);
    setEditBlockPaste(exam.type === "mcq" ? false : exam.block_paste);
    setEditShuffle(exam.shuffle_questions);
    setError(null);
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    if (!editTarget) return;
    setBusy(true);
    setError(null);

    const res = await updateExamSettingsAction({
      examId: editTarget.id,
      title: editTitle,
      instructions: editInstructions,
      allowedLanguages: editLanguages,
      maxTests: editMaxTests,
      blockPaste: editTarget.type === "mcq" ? false : editBlockPaste,
      shuffleQuestions: editShuffle,
    });

    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      toast.error("Update failed", res.error);
      return;
    }

    toast.success("Exam updated!", `Saved settings for "${editTitle.trim()}".`);
    setEditTarget(null);
  }

  async function handleArchiveToggle(exam: ExamRow) {
    const shouldArchive = !exam.archived_at;
    setBusy(true);
    setError(null);

    const res = await archiveExamAction(exam.id, shouldArchive);
    setBusy(false);

    if (!res.ok) {
      setError(res.error);
      toast.error(shouldArchive ? "Archive failed" : "Restore failed", res.error);
      return;
    }

    toast.success(
      shouldArchive ? "Exam archived" : "Exam restored",
      shouldArchive
        ? `"${exam.title}" moved to archive.`
        : `"${exam.title}" is active again.`
    );
  }

  async function handleDelete(exam: ExamRow, isLocked: boolean) {
    const confirmMsg = isLocked
      ? `Delete "${exam.title}"? This exam has student attempts/postings which will also be removed.`
      : `Delete "${exam.title}" permanently?`;
    if (!window.confirm(confirmMsg)) return;

    setBusy(true);
    setError(null);

    const res = await deleteExamAction(exam.id);
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      toast.error("Delete failed", res.error);
      return;
    }
    toast.success("Exam deleted", `Removed "${exam.title}".`);
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-foreground">Exams</h1>
          <p className="text-sm text-muted-foreground">
            Create exams from your Saved AI Library and post them to classrooms
            using Philippine Time (Asia/Manila).
          </p>
        </div>
        <Button
          size="sm"
          disabled={libraryItems.length === 0}
          onClick={openCreateDialog}
        >
          Create exam
        </Button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <Input
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          placeholder="Search exam title..."
          className="max-w-xs"
        />
        <select
          value={typeFilter}
          onChange={(e) => {
            setTypeFilter(e.target.value as "all" | ExamType);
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
      </div>

      {error && (
        <p
          role="alert"
          className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive"
        >
          {error}
        </p>
      )}

      {filteredExams.length === 0 ? (
        <EmptyState
          title={
            statusFilter === "archived"
              ? "No archived exams"
              : "No exams found"
          }
          description={
            libraryItems.length === 0
              ? "Generate and save an item in your Library first, then create an exam here."
              : "Click 'Create exam' above or adjust your filters."
          }
        />
      ) : (
        <div className="rounded-md border border-border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Title</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Points</TableHead>
                <TableHead>Posted to (PH Time)</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {paginatedExams.map((exam) => {
                const isLocked = lockedExamIds.includes(exam.id);
                const isArchived = Boolean(exam.archived_at);
                const examPostings = postings.filter((p) => p.exam_id === exam.id);
                return (
                  <TableRow key={exam.id}>
                    <TableCell className="font-medium text-foreground">
                      <span>{exam.title}</span>
                      {isArchived && (
                        <span className="ml-2 rounded border border-border bg-muted px-1.5 py-0.5 text-[10px] uppercase text-muted-foreground">
                          Archived
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="text-xs uppercase text-muted-foreground">
                      {exam.type === "mcq" ? "Multiple Choice" : exam.type}
                    </TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground">
                      {exam.max_points} pts
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {examPostings.length === 0 ? (
                        "Not posted"
                      ) : (
                        <ul className="space-y-1">
                          {examPostings.map((p) => {
                            const cls = classrooms.find(
                              (c) => c.id === p.classroom_id
                            );
                            return (
                              <li key={p.id}>
                                <span className="font-medium text-foreground">
                                  {cls?.name ?? "Class"}
                                </span>{" "}
                                · {p.duration_minutes}m ·{" "}
                                {formatManila(p.opens_at)} –{" "}
                                {formatManila(p.closes_at)}
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </TableCell>
                    <TableCell className="text-xs">
                      {isLocked ? (
                        <span className="font-medium text-amber-600">
                          Locked (attempts started)
                        </span>
                      ) : (
                        <span className="text-muted-foreground">Editable</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={busy || classrooms.length === 0}
                          onClick={() => openPostDialog(exam)}
                        >
                          Post / Schedule
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={busy || isLocked}
                          onClick={() => openEditDialog(exam)}
                        >
                          Edit
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={busy}
                          onClick={() => handleArchiveToggle(exam)}
                        >
                          {isArchived ? "Restore" : "Archive"}
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={busy}
                          onClick={() => handleDelete(exam, isLocked)}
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
              totalItems={filteredExams.length}
              pageSize={PAGE_SIZE}
              onPageChange={setPage}
            />
          </div>
        </div>
      )}

      {/* Create Exam Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-h-[90vh] w-[95vw] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Create exam from Library</DialogTitle>
            <DialogDescription>
              Choose an exam type first to filter your Library items.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCreateExam} className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="exam-type-select">Exam type</Label>
              <select
                id="exam-type-select"
                value={newExamType}
                onChange={(e) =>
                  handleExamTypeChange(e.target.value as ExamType)
                }
                className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm text-foreground"
              >
                <option value="mcq">Multiple Choice (MCQ)</option>
                <option value="coding">Coding</option>
                <option value="essay">Essay</option>
              </select>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="exam-gen-select">Library item</Label>
              {filteredLibraryByType.length === 0 ? (
                <p className="rounded-md border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
                  No active {newExamType.toUpperCase()} items found in your
                  Library. Generate one from Materials first.
                </p>
              ) : (
                <select
                  id="exam-gen-select"
                  value={genId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setGenId(nextId);
                    const found = filteredLibraryByType.find(
                      (g) => g.id === nextId
                    );
                    if (found) setNewTitle(found.title);
                  }}
                  className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm text-foreground"
                  required
                >
                  {filteredLibraryByType.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.title}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="exam-new-title">Exam title</Label>
              <Input
                id="exam-new-title"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                required
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="exam-new-inst">Instructions (optional)</Label>
              <textarea
                id="exam-new-inst"
                rows={2}
                value={newInstructions}
                onChange={(e) => setNewInstructions(e.target.value)}
                className="w-full rounded-md border border-input bg-background p-2 text-sm text-foreground"
              />
            </div>

            {newExamType === "coding" && (
              <div className="space-y-3 rounded-md border border-border p-3">
                <Label>Allowed languages</Label>
                <div className="flex flex-wrap gap-2">
                  {ALL_LANGUAGES.map((lang) => (
                    <label key={lang} className="flex items-center gap-1.5 text-xs">
                      <input
                        type="checkbox"
                        checked={newLanguages.includes(lang)}
                        onChange={() =>
                          toggleLang(newLanguages, setNewLanguages, lang)
                        }
                      />
                      {lang}
                    </label>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1">
                    <Label htmlFor="exam-max-tests">Max AI test runs</Label>
                    <Input
                      id="exam-max-tests"
                      type="number"
                      min={0}
                      value={newMaxTests}
                      onChange={(e) =>
                        setNewMaxTests(Number(e.target.value) || 0)
                      }
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <Label htmlFor="exam-cooldown">Cooldown (sec)</Label>
                    <Input
                      id="exam-cooldown"
                      type="number"
                      min={0}
                      value={newCooldown}
                      onChange={(e) =>
                        setNewCooldown(Number(e.target.value) || 0)
                      }
                    />
                  </div>
                </div>
              </div>
            )}

            <div className="flex flex-wrap gap-4 text-xs">
              {newExamType !== "mcq" && (
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={newBlockPaste}
                    onChange={(e) => setNewBlockPaste(e.target.checked)}
                  />
                  Block paste
                </label>
              )}
              {newExamType === "mcq" && (
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={newShuffle}
                    onChange={(e) => setNewShuffle(e.target.checked)}
                  />
                  Shuffle questions
                </label>
              )}
            </div>

            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setCreateOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={busy || filteredLibraryByType.length === 0}
              >
                {busy ? "Creating..." : "Create exam"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Post / Schedule Dialog */}
      <Dialog
        open={Boolean(postTarget)}
        onOpenChange={(open) => {
          if (!open) setPostTarget(null);
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Post &amp; Schedule Exam</DialogTitle>
            <DialogDescription>
              {postTarget?.title} — times are saved in Philippine Time (UTC+8).
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handlePostExam} className="flex flex-col gap-4">
            <div className="space-y-2">
              <Label>Classrooms</Label>
              <div className="flex max-h-40 flex-col gap-1.5 overflow-y-auto rounded-md border border-border p-3">
                {classrooms.map((cls) => (
                  <label key={cls.id} className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={selectedClassIds.includes(cls.id)}
                      onChange={() => toggleClass(cls.id)}
                    />
                    {cls.name}
                    {cls.section ? ` (${cls.section})` : ""}
                  </label>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="post-duration">Duration (minutes)</Label>
              <Input
                id="post-duration"
                type="number"
                min={1}
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(Number(e.target.value) || 60)}
                required
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="post-open">Opens at (PH Time)</Label>
                <Input
                  id="post-open"
                  type="datetime-local"
                  value={opensAtManila}
                  onChange={(e) => setOpensAtManila(e.target.value)}
                  required
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="post-close">Closes at (PH Time)</Label>
                <Input
                  id="post-close"
                  type="datetime-local"
                  value={closesAtManila}
                  onChange={(e) => setClosesAtManila(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setPostTarget(null)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                {busy ? "Posting..." : "Post exam"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit Settings Dialog */}
      <Dialog
        open={Boolean(editTarget)}
        onOpenChange={(open) => {
          if (!open) setEditTarget(null);
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Edit Exam Settings</DialogTitle>
            <DialogDescription>
              Editable only before the first student attempt starts.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveSettings} className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="edit-title">Title</Label>
              <Input
                id="edit-title"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                required
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="edit-inst">Instructions</Label>
              <textarea
                id="edit-inst"
                rows={3}
                value={editInstructions}
                onChange={(e) => setEditInstructions(e.target.value)}
                className="w-full rounded-md border border-input bg-background p-2 text-sm text-foreground"
              />
            </div>

            {editTarget?.type === "coding" && (
              <div className="space-y-2">
                <Label>Allowed languages</Label>
                <div className="flex flex-wrap gap-2">
                  {ALL_LANGUAGES.map((lang) => (
                    <label key={lang} className="flex items-center gap-1.5 text-xs">
                      <input
                        type="checkbox"
                        checked={editLanguages.includes(lang)}
                        onChange={() =>
                          toggleLang(editLanguages, setEditLanguages, lang)
                        }
                      />
                      {lang}
                    </label>
                  ))}
                </div>
                <div className="flex flex-col gap-1">
                  <Label htmlFor="edit-max-tests">Max AI test runs</Label>
                  <Input
                    id="edit-max-tests"
                    type="number"
                    min={0}
                    value={editMaxTests}
                    onChange={(e) => setEditMaxTests(Number(e.target.value) || 0)}
                  />
                </div>
              </div>
            )}

            <div className="flex flex-wrap gap-4 text-xs">
              {editTarget?.type !== "mcq" && (
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={editBlockPaste}
                    onChange={(e) => setEditBlockPaste(e.target.checked)}
                  />
                  Block paste
                </label>
              )}
              {editTarget?.type === "mcq" && (
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={editShuffle}
                    onChange={(e) => setEditShuffle(e.target.checked)}
                  />
                  Shuffle questions
                </label>
              )}
            </div>

            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditTarget(null)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                {busy ? "Saving..." : "Save changes"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
