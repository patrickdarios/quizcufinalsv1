import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { EmptyState, LoadingState } from "@/components/shared/states";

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

interface OpenPostingRow {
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

async function StudentExamsLoader() {
  await connection();
  const supabase = await createClient();
  const { data: userData } = await supabase.auth.getUser();
  const studentId = userData.user?.id ?? "";

  if (!studentId) {
    return (
      <EmptyState
        title="Not signed in"
        description="Sign in with your student account to view open exams."
      />
    );
  }

  // 1. Find classrooms the student is enrolled in
  const { data: enrollments } = await supabase
    .from("enrollments")
    .select("classroom_id")
    .eq("student_id", studentId);

  const classroomIds = (enrollments ?? []).map((e) => e.classroom_id);

  if (classroomIds.length === 0) {
    return (
      <EmptyState
        title="No open exams"
        description="Join a classroom first on the Classes page to see exams posted to you."
      />
    );
  }

  // 2. Fetch ONLY postings for those classrooms that are currently open
  const nowIso = new Date().toISOString();
  const { data: postings } = await supabase
    .from("exam_postings")
    .select(
      `
      id,
      duration_minutes,
      opens_at,
      closes_at,
      classroom:classrooms(name, section),
      exam:exams(id, title, type, max_points)
      `
    )
    .in("classroom_id", classroomIds)
    .lte("opens_at", nowIso)
    .gte("closes_at", nowIso)
    .order("closes_at", { ascending: true });

  const openList = ((postings ?? []) as unknown as OpenPostingRow[]).filter(
    (p) => p.exam !== null
  );

  if (openList.length === 0) {
    return (
      <EmptyState
        title="No exams open right now"
        description="Exams posted to your classes will appear here only during their open window (Philippine Time)."
      />
    );
  }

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
          {openList.map((posting) => {
            const exam = posting.exam!;
            return (
              <TableRow key={posting.id}>
                <TableCell className="font-medium text-foreground">
                  {exam.title}
                </TableCell>
                <TableCell className="uppercase text-xs text-muted-foreground">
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
                  <Button size="sm" nativeButton={false} render={<Link href={`/student/exams/${posting.id}`} />}>
                    Start / Resume
                  </Button>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}

export default function StudentExamsPage() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-xl font-semibold text-foreground">Exams</h1>
        <p className="text-sm text-muted-foreground">
          Showing only exams posted to your enrolled classes during their open
          schedule (Philippine Time).
        </p>
      </div>

      <Suspense fallback={<LoadingState message="Checking open exams..." />}>
        <StudentExamsLoader />
      </Suspense>
    </div>
  );
}
