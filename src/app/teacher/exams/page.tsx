import { Suspense } from "react";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { LoadingState } from "@/components/shared/states";
import {
  ExamsClient,
  type ClassroomPickRow,
  type LibraryPickRow,
} from "./exams-client";
import type { ExamPostingRow, ExamRow } from "./actions";

async function TeacherExamsLoader() {
  await connection();
  const supabase = await createClient();
  const { data: userData } = await supabase.auth.getUser();
  const teacherId = userData.user?.id ?? "";

  const [{ data: exams }, { data: library }, { data: classrooms }] =
    await Promise.all([
      supabase
        .from("exams")
        .select("*")
        .eq("teacher_id", teacherId)
        .order("created_at", { ascending: false }),
      supabase
        .from("generations")
        .select("id, kind, title")
        .eq("teacher_id", teacherId)
        .is("archived_at", null)
        .order("created_at", { ascending: false }),
      supabase
        .from("classrooms")
        .select("id, name, section")
        .eq("teacher_id", teacherId)
        .is("archived_at", null)
        .order("name", { ascending: true }),
    ]);

  const examList = (exams ?? []) as ExamRow[];
  const examIds = examList.map((e) => e.id);

  let postings: ExamPostingRow[] = [];
  let lockedExamIds: string[] = [];

  if (examIds.length > 0) {
    const { data: postingRows } = await supabase
      .from("exam_postings")
      .select("id, exam_id, classroom_id, duration_minutes, opens_at, closes_at")
      .in("exam_id", examIds);

    postings = (postingRows ?? []) as ExamPostingRow[];

    if (postings.length > 0) {
      const postingIds = postings.map((p) => p.id);
      const { data: attemptRows } = await supabase
        .from("attempts")
        .select("posting_id")
        .in("posting_id", postingIds);

      const lockedPostingIds = new Set(
        (attemptRows ?? []).map((a) => a.posting_id)
      );
      lockedExamIds = Array.from(
        new Set(
          postings
            .filter((p) => lockedPostingIds.has(p.id))
            .map((p) => p.exam_id)
        )
      );
    }
  }

  return (
    <ExamsClient
      exams={examList}
      postings={postings}
      lockedExamIds={lockedExamIds}
      libraryItems={(library ?? []) as LibraryPickRow[]}
      classrooms={(classrooms ?? []) as ClassroomPickRow[]}
    />
  );
}

export default function TeacherExamsPage() {
  return (
    <Suspense fallback={<LoadingState message="Loading exams..." />}>
      <TeacherExamsLoader />
    </Suspense>
  );
}
