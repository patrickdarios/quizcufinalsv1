"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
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
import {
  addStudentsAction,
  regenerateJoinCodeAction,
  removeStudentAction,
} from "../actions";

export interface EnrollmentRow {
  id: string;
  student_email: string;
  student_id: string | null;
  added_by: string;
  created_at: string;
}

export function RosterClient({
  classroom,
  initialEnrollments,
}: {
  classroom: {
    id: string;
    name: string;
    section: string | null;
    join_code: string;
    archived_at: string | null;
  };
  initialEnrollments: EnrollmentRow[];
}) {
  const toast = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [joinCode, setJoinCode] = useState(classroom.join_code);
  const [copied, setCopied] = useState(false);
  const [rawEmails, setRawEmails] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function handleCopy() {
    await navigator.clipboard.writeText(joinCode);
    setCopied(true);
    toast.success("Copied join code", joinCode);
    setTimeout(() => setCopied(false), 1500);
  }

  async function handleRegenerate() {
    setBusy(true);
    setError(null);
    setNotice(null);
    const res = await regenerateJoinCodeAction(classroom.id);
    setBusy(false);
    if (res.error || !res.data) {
      setError(res.error ?? "Could not regenerate join code.");
      toast.error("Failed", res.error ?? "Could not regenerate join code.");
      return;
    }
    setJoinCode(res.data.join_code);
    setNotice("Join code regenerated.");
    toast.success("Join code regenerated", res.data.join_code);
  }

  async function handleAddStudents(e: React.FormEvent) {
    e.preventDefault();
    if (!rawEmails.trim()) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    const res = await addStudentsAction({
      classroomId: classroom.id,
      rawEmails,
    });
    setBusy(false);
    if (res.error) {
      setError(res.error);
      toast.error("Could not add students", res.error);
      return;
    }
    setRawEmails("");
    const invalidNote =
      res.invalidEmails && res.invalidEmails.length > 0
        ? ` Skipped invalid: ${res.invalidEmails.join(", ")}.`
        : "";
    const msg = `Processed ${res.added} student email(s).${invalidNote}`;
    setNotice(msg);
    toast.success("Roster updated", msg);
  }

  async function handleCsvImport(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setError(null);
    setNotice(null);

    try {
      const text = await file.text();
      // Extract email-like tokens from any CSV/TXT format
      const matches = text.match(/[^\s,;:"'<>]+@[^\s,;:"'<>]+\.[^\s,;:"'<>]+/g) ?? [];
      if (matches.length === 0) {
        const msg = "No email addresses found in the selected CSV file.";
        setError(msg);
        toast.error("CSV import failed", msg);
        setBusy(false);
        return;
      }

      const res = await addStudentsAction({
        classroomId: classroom.id,
        rawEmails: matches.join("\n"),
      });

      if (res.error) {
        setError(res.error);
        toast.error("CSV import failed", res.error);
      } else {
        const msg = `Imported ${res.added} student email(s) from ${file.name}.`;
        setNotice(msg);
        toast.success("CSV imported", msg);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not read CSV file.";
      setError(msg);
      toast.error("CSV import failed", msg);
    } finally {
      setBusy(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  function handleCsvExport() {
    if (initialEnrollments.length === 0) {
      toast.error("Nothing to export", "No students enrolled yet.");
      return;
    }

    const header = "email,status,added_by,created_at";
    const rows = initialEnrollments.map((r) => {
      const status = r.student_id ? "joined" : "invited";
      return [
        `"${r.student_email.replace(/"/g, '""')}"`,
        status,
        r.added_by,
        r.created_at,
      ].join(",");
    });

    const csv = [header, ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const safeSection = (classroom.section ?? "class").replace(/[^a-zA-Z0-9_-]/g, "_");
    const safeName = classroom.name.replace(/[^a-zA-Z0-9_-]/g, "_");
    a.href = url;
    a.download = `${safeSection}_${safeName}_roster.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success("CSV exported", `Downloaded ${initialEnrollments.length} row(s).`);
  }

  async function handleRemove(enrollmentId: string) {
    setBusy(true);
    setError(null);
    setNotice(null);
    const res = await removeStudentAction({
      classroomId: classroom.id,
      enrollmentId,
    });
    setBusy(false);
    if (res.error) {
      setError(res.error);
      toast.error("Remove failed", res.error);
      return;
    }
    toast.success("Student removed", "Removed from this class roster.");
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link
            href="/teacher/classes"
            className="text-xs text-muted-foreground underline-offset-4 hover:underline"
          >
            ← Back to classes
          </Link>
          <h1 className="mt-1 text-xl font-semibold text-foreground">
            {classroom.name}
          </h1>
          <p className="text-sm text-muted-foreground">
            {classroom.section ? `Section ${classroom.section}` : "No section"}
            {classroom.archived_at ? " · Archived" : ""}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 rounded-md border border-border bg-card px-3 py-2">
          <span className="text-xs text-muted-foreground">Join code</span>
          <code className="font-mono text-sm font-semibold text-foreground">
            {joinCode}
          </code>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleCopy}
            disabled={busy}
          >
            {copied ? "Copied" : "Copy"}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleRegenerate}
            disabled={busy}
          >
            Regenerate
          </Button>
        </div>
      </div>

      <form
        onSubmit={handleAddStudents}
        className="flex flex-col gap-3 rounded-md border border-border bg-card p-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <label
              htmlFor="bulk-emails"
              className="text-sm font-medium text-foreground"
            >
              Add students by email or CSV
            </label>
            <p className="text-xs text-muted-foreground">
              Paste emails separated by commas, spaces, or new lines — or import a CSV file.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.txt"
              onChange={handleCsvImport}
              className="hidden"
              disabled={busy}
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => fileInputRef.current?.click()}
            >
              Import CSV
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy || initialEnrollments.length === 0}
              onClick={handleCsvExport}
            >
              Export CSV
            </Button>
          </div>
        </div>

        <textarea
          id="bulk-emails"
          rows={3}
          value={rawEmails}
          onChange={(e) => setRawEmails(e.target.value)}
          placeholder="juan@example.com, maria@example.com"
          className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" size="sm" disabled={busy || !rawEmails.trim()}>
            {busy ? "Adding..." : "Add students"}
          </Button>
          {notice && <p className="text-xs text-foreground">{notice}</p>}
          {error && (
            <p role="alert" className="text-xs text-destructive">
              {error}
            </p>
          )}
        </div>
      </form>

      <div className="flex flex-col gap-2">
        <h2 className="text-sm font-semibold text-foreground">
          Roster ({initialEnrollments.length})
        </h2>
        {initialEnrollments.length === 0 ? (
          <EmptyState
            title="No students enrolled yet"
            description="Share the join code above, paste emails, or import a CSV file."
          />
        ) : (
          <div className="rounded-md border border-border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Email</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Added via</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {initialEnrollments.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell className="font-mono text-xs">
                      {row.student_email}
                    </TableCell>
                    <TableCell className="text-xs">
                      {row.student_id ? "Joined" : "Invited (not signed in yet)"}
                    </TableCell>
                    <TableCell className="text-xs capitalize">
                      {row.added_by}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={busy}
                        onClick={() => handleRemove(row.id)}
                      >
                        Remove
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </div>
    </div>
  );
}
