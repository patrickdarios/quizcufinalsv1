"use client";

import { useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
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
  archiveMaterialAction,
  deleteMaterialAction,
  registerAndExtractMaterialAction,
} from "./actions";
import { GenerateMcqDialog } from "./generate-mcq-dialog";
import { GenerateCodingEssayDialog } from "./generate-coding-essay-dialog";

export interface MaterialRow {
  id: string;
  teacher_id: string;
  title: string;
  original_name: string;
  mime_type: string;
  size_bytes: number;
  storage_path: string;
  extracted_text: string | null;
  archived_at: string | null;
  created_at: string;
}

const MAX_BYTES = 15 * 1024 * 1024;
const ALLOWED_EXTENSIONS = [".pdf", ".docx", ".pptx"];
const PAGE_SIZE = 8;

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function MaterialsClient({
  initialMaterials,
  teacherId,
}: {
  initialMaterials: MaterialRow[];
  teacherId: string;
}) {
  const toast = useToast();
  const [title, setTitle] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"active" | "archived" | "all">("active");
  const [page, setPage] = useState(1);
  const [viewTarget, setViewTarget] = useState<MaterialRow | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [mcqMaterials, setMcqMaterials] = useState<MaterialRow[]>([]);
  const [codingMaterials, setCodingMaterials] = useState<MaterialRow[]>([]);

  const filteredMaterials = useMemo(() => {
    const q = search.trim().toLowerCase();
    return initialMaterials.filter((item) => {
      const isArchived = Boolean(item.archived_at);
      if (statusFilter === "active" && isArchived) return false;
      if (statusFilter === "archived" && !isArchived) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        (item.original_name ?? "").toLowerCase().includes(q)
      );
    });
  }, [initialMaterials, search, statusFilter]);

  const paginatedMaterials = filteredMaterials.slice(
    (page - 1) * PAGE_SIZE,
    page * PAGE_SIZE
  );

  const allSelected =
    filteredMaterials.length > 0 &&
    filteredMaterials.every((m) => selectedIds.includes(m.id));

  function toggleSelectAll() {
    if (allSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(filteredMaterials.map((m) => m.id));
    }
  }

  function toggleSelect(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  function openSelectedMcq() {
    const picked = initialMaterials.filter((m) => selectedIds.includes(m.id));
    if (picked.length > 0) setMcqMaterials(picked);
  }

  function openSelectedCoding() {
    const picked = initialMaterials.filter((m) => selectedIds.includes(m.id));
    if (picked.length > 0) setCodingMaterials(picked);
  }

  async function handleUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!file) {
      const msg = "Please choose a PDF, DOCX, or PPTX file.";
      setError(msg);
      toast.error("No file selected", msg);
      return;
    }

    const lower = file.name.toLowerCase();
    const hasAllowedExt = ALLOWED_EXTENSIONS.some((ext) => lower.endsWith(ext));
    if (!hasAllowedExt) {
      const msg = "Only PDF, DOCX, and PPTX files are allowed.";
      setError(msg);
      toast.error("Invalid file type", msg);
      return;
    }

    if (file.size > MAX_BYTES) {
      const msg = "File must be 15 MB or smaller.";
      setError(msg);
      toast.error("File too large", msg);
      return;
    }

    setBusy(true);
    setError(null);

    try {
      const supabase = createClient();
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
      const storagePath = `${teacherId}/${Date.now()}_${safeName}`;

      const { error: uploadError } = await supabase.storage
        .from("materials")
        .upload(storagePath, file, {
          contentType: file.type || "application/octet-stream",
          upsert: false,
        });

      if (uploadError) {
        setError(uploadError.message);
        toast.error("Upload failed", uploadError.message);
        setBusy(false);
        return;
      }

      const uploadedName = title.trim() || file.name;
      const res = await registerAndExtractMaterialAction({
        title: uploadedName,
        originalName: file.name,
        mimeType: file.type || "application/octet-stream",
        sizeBytes: file.size,
        storagePath,
      });

      if (res.error) {
        setError(res.error);
        toast.error("Extraction failed", res.error);
        setBusy(false);
        return;
      }

      toast.success(
        "Material uploaded!",
        `Extracted text from "${uploadedName}".`
      );
      setPage(1);
      setTitle("");
      setFile(null);
      const inputEl = document.getElementById(
        "material-file-input"
      ) as HTMLInputElement | null;
      if (inputEl) inputEl.value = "";
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Failed to upload material.";
      setError(msg);
      toast.error("Upload failed", msg);
    } finally {
      setBusy(false);
    }
  }

  async function handleArchiveToggle(item: MaterialRow) {
    const shouldArchive = !item.archived_at;
    setBusy(true);
    setError(null);

    const res = await archiveMaterialAction(item.id, shouldArchive);
    setBusy(false);

    if (res.error) {
      setError(res.error);
      toast.error(shouldArchive ? "Archive failed" : "Restore failed", res.error);
      return;
    }

    setSelectedIds((prev) => prev.filter((id) => id !== item.id));
    toast.success(
      shouldArchive ? "Material archived" : "Material restored",
      shouldArchive
        ? `"${item.title}" moved to archive.`
        : `"${item.title}" is active again.`
    );
  }

  async function handleDelete(item: MaterialRow) {
    setBusy(true);
    setError(null);

    const res = await deleteMaterialAction(item.id);
    setBusy(false);

    if (res.error) {
      setError(res.error);
      toast.error("Delete failed", res.error);
      return;
    }

    setSelectedIds((prev) => prev.filter((id) => id !== item.id));
    toast.success("Material deleted", `Removed "${item.title}".`);
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-xl font-semibold text-foreground">Materials</h1>
        <p className="text-sm text-muted-foreground">
          Upload PDF, DOCX, or PPTX lesson files to extract text for AI exam
          generation. Search, filter, archive, or select files to generate together.
        </p>
      </div>

      <form
        onSubmit={handleUpload}
        className="flex flex-col gap-3 rounded-md border border-border bg-card p-4"
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="material-title">Title (optional)</Label>
            <Input
              id="material-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Week 3 Database Normalization"
              disabled={busy}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="material-file-input">
              File (PDF, DOCX, or PPTX — max 15 MB)
            </Label>
            <Input
              id="material-file-input"
              type="file"
              accept=".pdf,.docx,.pptx"
              disabled={busy}
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" size="sm" disabled={busy || !file}>
            {busy ? "Uploading & extracting..." : "Upload material"}
          </Button>
          {error && (
            <p role="alert" className="text-xs text-destructive">
              {error}
            </p>
          )}
        </div>
      </form>

      {/* Search & Status filter */}
      <div className="flex flex-wrap items-center gap-3">
        <Input
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          placeholder="Search material title..."
          className="max-w-xs"
        />
        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value as "active" | "archived" | "all");
            setSelectedIds([]);
            setPage(1);
          }}
          className="flex h-9 rounded-md border border-input bg-background px-3 py-1 text-sm text-foreground"
        >
          <option value="active">Active</option>
          <option value="archived">Archived</option>
          <option value="all">All statuses</option>
        </select>
      </div>

      {selectedIds.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-md border border-border bg-card p-3">
          <span className="text-xs font-medium text-foreground">
            {selectedIds.length} file(s) selected
          </span>
          <Button type="button" size="sm" onClick={openSelectedMcq}>
            Generate Multiple Choice ({selectedIds.length})
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={openSelectedCoding}
          >
            Coding &amp; Essay ({selectedIds.length})
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setSelectedIds([])}
          >
            Clear selection
          </Button>
        </div>
      )}

      {filteredMaterials.length === 0 ? (
        <EmptyState
          title={
            statusFilter === "archived"
              ? "No archived materials"
              : "No materials found"
          }
          description={
            statusFilter === "archived"
              ? "Archived lesson files will appear here."
              : "Upload a PDF, DOCX, or PPTX file above or adjust your filters."
          }
        />
      ) : (
        <div className="rounded-md border border-border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-10">
                  <input
                    type="checkbox"
                    checked={allSelected}
                    onChange={toggleSelectAll}
                    aria-label="Select all materials"
                  />
                </TableHead>
                <TableHead>Title</TableHead>
                <TableHead>Size</TableHead>
                <TableHead>Extracted</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {paginatedMaterials.map((item) => {
                const chars = item.extracted_text?.length ?? 0;
                const isArchived = Boolean(item.archived_at);
                return (
                  <TableRow key={item.id}>
                    <TableCell>
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(item.id)}
                        onChange={() => toggleSelect(item.id)}
                        aria-label={`Select ${item.title}`}
                      />
                    </TableCell>
                    <TableCell className="font-medium text-foreground">
                      <span>{item.title}</span>
                      {isArchived && (
                        <span className="ml-2 rounded border border-border bg-muted px-1.5 py-0.5 text-[10px] uppercase text-muted-foreground">
                          Archived
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {formatBytes(item.size_bytes)}
                    </TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground">
                      {chars.toLocaleString()} chars
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={busy}
                          onClick={() => setViewTarget(item)}
                        >
                          View text
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={busy || chars === 0}
                          onClick={() => setMcqMaterials([item])}
                        >
                          Generate Multiple Choice
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={busy || chars === 0}
                          onClick={() => setCodingMaterials([item])}
                        >
                          Coding &amp; Essay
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
              totalItems={filteredMaterials.length}
              pageSize={PAGE_SIZE}
              onPageChange={setPage}
            />
          </div>
        </div>
      )}

      <Dialog
        open={Boolean(viewTarget)}
        onOpenChange={(open) => {
          if (!open) setViewTarget(null);
        }}
      >
        <DialogContent className="max-h-[90vh] w-[95vw] overflow-y-auto sm:max-w-4xl">
          <DialogHeader>
            <DialogTitle>{viewTarget?.title ?? "Extracted text"}</DialogTitle>
            <DialogDescription>
              {viewTarget?.original_name ?? ""} ·{" "}
              {(viewTarget?.extracted_text?.length ?? 0).toLocaleString()}{" "}
              characters
            </DialogDescription>
          </DialogHeader>
          <pre className="whitespace-pre-wrap rounded-md border border-border bg-background p-4 font-mono text-xs text-foreground">
            {viewTarget?.extracted_text?.trim() || "No readable text found."}
          </pre>
        </DialogContent>
      </Dialog>

      <GenerateMcqDialog
        materials={mcqMaterials}
        onClose={() => setMcqMaterials([])}
      />

      <GenerateCodingEssayDialog
        materials={codingMaterials}
        onClose={() => setCodingMaterials([])}
      />
    </div>
  );
}
