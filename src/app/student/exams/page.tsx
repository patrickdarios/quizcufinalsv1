import { Suspense } from "react";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { EmptyState, LoadingState } from "@/components/shared/states";
import {
  StudentExamsClient,
  type OpenPostingRow,
} from "./student-exams-client";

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

  return <StudentExamsClient openList={openList} />;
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
