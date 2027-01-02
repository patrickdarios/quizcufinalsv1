"use client";

import { useState } from "react";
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
  gradePendingBatchAction,
  type GradingQueueRow,
} from "./grading-actions";

const STATUS_BADGE: Record<string, string> = {
  waiting_to_grade: "border-amber-500/40 bg-amber-500/10 text-amber-700",
  pending: "border-amber-500/40 bg-amber-500/10 text-amber-700",
  ai_suggested: "border-blue-500/40 bg-blue-500/10 text-blue-700",
  reviewed: "border-emerald-500/40 bg-emerald-500/10 text-emerald-700",
  released: "border-emerald-600/40 bg-emerald-600/10 text-emerald-800",
  blank: "border-border bg-muted text-muted-foreground",
};

export function GradingQueueClient({
  initialRows,
}: {
  initialRows: GradingQueueRow[];
}) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  const waitingCount = initialRows.filter(
    (r) => r.grading_status === "waiting_to_grade" || r.grading_status === "pending"
  ).length;

  async function handleRunBatch() {
    setBusy(true);
    const res = await gradePendingBatchAction({ batchSize: 3 });
    setBusy(false);

    if (!res.ok) {
      toast.error("Grading batch failed", res.error);
      return;
    }

    if (res.rateLimited) {
      toast.error("Rate limit reached", res.message);
    } else if (res.failedCount > 0) {
      toast.error("Batch finished with errors", res.message);
    } else {
      toast.success("AI grading batch complete", res.message);
    }
  }

  return (
    <section className="flex flex-col gap-4 rounded-md border border-border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-foreground">
            AI Grading Queue (Coding &amp; Essay)
          </h2>
          <p className="text-xs text-muted-foreground">
            Scores stay as AI suggestions until reviewed and released. Blank answers
            get 0 with no AI call. {waitingCount} waiting to grade.
          </p>
        </div>

        <Button
          type="button"
          size="sm"
          disabled={busy || waitingCount === 0}
          onClick={handleRunBatch}
        >
          {busy ? "Grading batch..." : `Grade next batch (up to 3)`}
        </Button>
      </div>

      {initialRows.length === 0 ? (
        <EmptyState
          title="No coding or essay submissions yet"
          description="Submitted coding and essay attempts will appear here ready for AI grading."
        />
      ) : (
        <div className="overflow-x-auto rounded-md border border-border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Student</TableHead>
                <TableHead>Class</TableHead>
                <TableHead>Exam</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>AI Suggested</TableHead>
                <TableHead>Model</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {initialRows.map((row) => (
                <TableRow key={row.attempt_id}>
                  <TableCell className="font-medium text-foreground">
                    {row.student_name}
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {row.class_name}
                    {row.class_section ? ` (${row.class_section})` : ""}
                  </TableCell>
                  <TableCell className="text-xs">{row.exam_title}</TableCell>
                  <TableCell className="text-xs uppercase text-muted-foreground">
                    {row.exam_type}
                  </TableCell>
                  <TableCell>
                    <span
                      className={`inline-flex rounded border px-1.5 py-0.5 text-[10px] font-medium uppercase ${
                        STATUS_BADGE[row.grading_status] ?? STATUS_BADGE.blank
                      }`}
                    >
                      {row.grading_status.replace(/_/g, " ")}
                    </span>
                    {row.ai_needs_review && (
                      <span className="ml-1.5 text-[10px] font-medium text-amber-600">
                        Needs review
                      </span>
                    )}
                  </TableCell>
                  <TableCell className="font-mono text-xs">
                    {row.ai_total_points !== null
                      ? `${row.ai_total_points} / ${row.ai_max_points ?? row.max_points}`
                      : "—"}
                  </TableCell>
                  <TableCell className="font-mono text-[11px] text-muted-foreground">
                    {row.ai_model ?? "—"}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </section>
  );
}
