"use client";

import { GenerateCodingEssayDialog } from "./generate-coding-essay-dialog";
import { GenerateMcqDialog } from "./generate-mcq-dialog";
import { useState } from "react";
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
import {
  deleteMaterialAction,
  registerAndExtractMaterialAction,
} from "./actions";

const MAX_FILE_BYTES = 15 * 1024 * 1024; // 15 MB
const ALLOWED_EXTENSIONS = [".pdf", ".docx", ".pptx"];

export interface MaterialRow {
  id: string;
  title: string;
  storage_path: string;
  mime_type: string | null;
  size_bytes: number | null;
  extracted_text: string | null;
  created_at: string;
}

function formatBytes(bytes: number | null): string {
  if (!bytes || bytes <= 0) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function isAllowedFile(fileName: string): boolean {
  const lower = fileName.toLowerCase();
  return ALLOWED_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

function sanitizeFileName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, "_");
}

export function MaterialsClient({
  teacherId,
  initialMaterials,
}: {
  teacherId: string;
  initialMaterials: MaterialRow[];
}) {
  const [title, setTitle] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [viewTarget, setViewTarget] = useState<MaterialRow | null>(null);
  const [generateTarget, setGenerateTarget] = useState<MaterialRow | null>(null);
  const [codingEssayTarget, setCodingEssayTarget] = useState<MaterialRow | null>(null);

  async function handleUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!file) {
      setError("Please select a PDF, DOCX, or PPTX file.");
      return;
    }

    if (!isAllowedFile(file.name)) {
      setError("Unsupported file type. Only PDF, DOCX, and PPTX are allowed.");
      return;
    }

    if (file.size <= 0 || file.size > MAX_FILE_BYTES) {
      setError("File must be between 1 byte and 15 MB.");
      return;
    }

    setBusy(true);
    setError(null);
    setNotice(null);

    try {
      const supabase = createClient();
      const safeName = sanitizeFileName(file.name);
      const storagePath = `${teacherId}/${Date.now()}-${safeName}`;

      const { error: uploadError } = await supabase.storage
        .from("materials")
        .upload(storagePath, file, {
          contentType: file.type || undefined,
          upsert: false,
        });

      if (uploadError) {
        setError(`Upload failed: ${uploadError.message}`);
        setBusy(false);
        return;
      }

      const res = await registerAndExtractMaterialAction({
        title: title.trim() || file.name,
        storagePath,
        originalName: file.name,
        mimeType: file.type,
        sizeBytes: file.size,
      });

      if (res.error) {
        setError(res.error);
      } else if (res.warning) {
        setNotice(`Uploaded "${res.data?.title}". ${res.warning}`);
      } else {
        setNotice(`Uploaded and extracted text from "${res.data?.title}".`);
      }

      setTitle("");
      setFile(null);
      const fileInput = document.getElementById(
        "material-file"
      ) as HTMLInputElement | null;
      if (fileInput) fileInput.value = "";
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unexpected error during upload."
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(material: MaterialRow) {
    setBusy(true);
    setError(null);
    setNotice(null);

    const res = await deleteMaterialAction(material.id);
    setBusy(false);

    if (res.error) {
      setError(res.error);
      return;
    }

    setNotice(`Deleted "${material.title}" from storage.`);
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-xl font-semibold text-foreground">Materials</h1>
        <p className="text-sm text-muted-foreground">
          Upload PDF, DOCX, or PPTX lesson files to extract text for AI exam
          generation. Materials are shared across all of your classrooms.
        </p>
      </div>

      <form
        onSubmit={handleUpload}
        className="flex flex-col gap-4 rounded-md border border-border bg-card p-4"
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="material-title">Title (optional)</Label>
            <Input
              id="material-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Week 3: Network Security"
              disabled={busy}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="material-file">
              File (PDF, DOCX, or PPTX · max 15 MB)
            </Label>
            <Input
              id="material-file"
              type="file"
              accept=".pdf,.docx,.pptx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.presentationml.presentation"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              disabled={busy}
              required
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" size="sm" disabled={busy || !file}>
            {busy ? "Uploading & extracting..." : "Upload material"}
          </Button>
          {notice && <p className="text-xs text-foreground">{notice}</p>}
          {error && (
            <p role="alert" className="text-xs text-destructive">
              {error}
            </p>
          )}
        </div>
      </form>

      {initialMaterials.length === 0 ? (
        <EmptyState
          title="No materials uploaded yet"
          description="Upload a PDF, DOCX, or PPTX file above to extract its text."
        />
      ) : (
        <div className="rounded-md border border-border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Title</TableHead>
                <TableHead>Size</TableHead>
                <TableHead>Text status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {initialMaterials.map((row) => (
                <TableRow key={row.id}>
                  <TableCell className="font-medium text-foreground">
                    {row.title}
                  </TableCell>
                  <TableCell className="font-mono text-xs">
                    {formatBytes(row.size_bytes)}
                  </TableCell>
                  <TableCell className="text-xs">
                    {row.extracted_text ? "Ready" : "No readable text"}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={busy}
                        onClick={() => setViewTarget(row)}
                      >
                        View text
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={busy || !row.extracted_text}
                        onClick={() => setGenerateTarget(row)}
                      >
                        Generate MCQs
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={busy || !row.extracted_text}
                        onClick={() => setCodingEssayTarget(row)}
                      >
                        Coding &amp; Essay
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={busy}
                        onClick={() => handleDelete(row)}
                      >
                        Delete
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <Dialog
        open={Boolean(viewTarget)}
        onOpenChange={(open) => {
          if (!open) setViewTarget(null);
        }}
      >
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{viewTarget?.title}</DialogTitle>
            <DialogDescription>
              {viewTarget?.extracted_text
                ? `${viewTarget.extracted_text.length.toLocaleString()} characters extracted.`
                : "No readable text was found in this file (it may be scanned or image-only)."}
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-96 overflow-y-auto whitespace-pre-wrap rounded-md border border-border bg-background p-3 font-mono text-xs text-foreground">
            {viewTarget?.extracted_text ||
              "No readable text available to display."}
          </div>
        </DialogContent>
      </Dialog>

      <GenerateMcqDialog
        material={generateTarget}
        onClose={() => setGenerateTarget(null)}
      />
      <GenerateCodingEssayDialog
        material={codingEssayTarget}
        onClose={() => setCodingEssayTarget(null)}
      />
    </div>
  );
}
