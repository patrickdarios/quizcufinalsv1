"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
import { joinClassByCodeAction } from "./actions";

export interface StudentClassRow {
  enrollment_id: string;
  classroom_id: string;
  name: string;
  section: string | null;
  added_by: string;
}

const PAGE_SIZE = 8;

export function StudentClassesClient({
  initialClasses,
}: {
  initialClasses: StudentClassRow[];
}) {
  const toast = useToast();
  const [code, setCode] = useState("");
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const paginatedClasses = initialClasses.slice(
    (page - 1) * PAGE_SIZE,
    page * PAGE_SIZE
  );

  async function handleJoin(e: React.FormEvent) {
    e.preventDefault();
    if (!code.trim()) return;
    setBusy(true);
    setError(null);

    const res = await joinClassByCodeAction(code);
    setBusy(false);

    if (res.error) {
      setError(res.error);
      toast.error("Could not join class", res.error);
      return;
    }

    setCode("");
    setPage(1);
    if (res.alreadyEnrolled) {
      toast.info(
        "Already enrolled",
        `You are already enrolled in ${res.className}.`
      );
    } else {
      toast.success("Joined class!", `You are now enrolled in ${res.className}.`);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-xl font-semibold text-foreground">My classes</h1>
        <p className="text-sm text-muted-foreground">
          Join a class with a code from your teacher or view classes you were added to.
        </p>
      </div>

      <form
        onSubmit={handleJoin}
        className="flex flex-col gap-3 rounded-md border border-border bg-card p-4 sm:flex-row sm:items-end"
      >
        <div className="flex flex-1 flex-col gap-1.5">
          <Label htmlFor="join-code">Join code</Label>
          <Input
            id="join-code"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="QCU-XXXXXX"
            className="font-mono uppercase"
            required
          />
        </div>
        <Button type="submit" disabled={busy || !code.trim()}>
          {busy ? "Joining..." : "Join class"}
        </Button>
      </form>

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      {initialClasses.length === 0 ? (
        <EmptyState
          title="No classes yet"
          description="Enter a join code above or wait for your teacher to add your email."
        />
      ) : (
        <div className="rounded-md border border-border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Section</TableHead>
                <TableHead>Class name</TableHead>
                <TableHead>Enrollment</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {paginatedClasses.map((row) => (
                <TableRow key={row.enrollment_id}>
                  <TableCell className="font-mono text-xs">
                    {row.section ?? "—"}
                  </TableCell>
                  <TableCell className="font-medium text-foreground">
                    {row.name}
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {row.added_by === "code"
                      ? "Joined by code"
                      : "Added by teacher"}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <div className="px-4 pb-3">
            <Pagination
              currentPage={page}
              totalItems={initialClasses.length}
              pageSize={PAGE_SIZE}
              onPageChange={setPage}
            />
          </div>
        </div>
      )}
    </div>
  );
}
