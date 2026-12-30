"use client";

import { useState } from "react";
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
import { Pagination } from "@/components/shared/pagination";

const PAGE_SIZE = 8;

export interface OpenPostingRow {
  id: string;
  duration_minutes: number;
  opens_at: string;
  closes_at: string;
  classroom: { name: string; section: string | null } | null;
  exam: {
    id: string;
    title: string;
    type: "mcq" | "coding" | "essay";
    max_points: number;
  } | null;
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

export function StudentExamsClient({
  openList,
}: {
  openList: OpenPostingRow[];
}) {
  const [page, setPage] = useState(1);

  const paginated = openList.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <div className="rounded-md border border-border bg-card">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Exam</TableHead>
            <TableHead>Type</TableHead>
            <TableHead>Class</TableHead>
            <TableHead>Duration</TableHead>
            <TableHead>Open window (PH Time)</TableHead>
            <TableHead className="text-right">Action</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {paginated.map((posting) => {
            const exam = posting.exam!;
            return (
              <TableRow key={posting.id}>
                <TableCell className="font-medium text-foreground">
                  {exam.title}
                </TableCell>
                <TableCell className="text-xs uppercase text-muted-foreground">
                  {exam.type === "mcq" ? "Multiple Choice" : exam.type}
                </TableCell>
                <TableCell className="text-xs text-muted-foreground">
                  {posting.classroom?.name ?? "Class"}
                  {posting.classroom?.section
                    ? ` (${posting.classroom.section})`
                    : ""}
                </TableCell>
                <TableCell className="font-mono text-xs text-muted-foreground">
                  {posting.duration_minutes}m
                </TableCell>
                <TableCell className="text-xs text-muted-foreground">
                  {formatManila(posting.opens_at)} –{" "}
                  {formatManila(posting.closes_at)}
                </TableCell>
                <TableCell className="text-right">
                  <Button
                    size="sm"
                    nativeButton={false}
                    render={<Link href={`/student/exams/${posting.id}`} />}
                  >
                    Start / Resume
                  </Button>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
      <div className="px-4 pb-3">
        <Pagination
          currentPage={page}
          totalItems={openList.length}
          pageSize={PAGE_SIZE}
          onPageChange={setPage}
        />
      </div>
    </div>
  );
}
