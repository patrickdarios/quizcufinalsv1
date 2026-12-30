import { Suspense } from "react";
import { connection } from "next/server";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { Button } from "@/components/ui/button";
import { EmptyState, LoadingState } from "@/components/shared/states";
import { startOrResumeAttemptAction } from "../actions";
import {
  AttemptRunnerClient,
  type StudentExamData,
} from "./attempt-runner-client";

export const instant = false;

async function AttemptPageLoader({ postingId }: { postingId: string }) {
  await connection();
  const res = await startOrResumeAttemptAction(postingId);

  if (!res.ok) {
    return (
      <div className="flex flex-col gap-4">
        <EmptyState title="Cannot open exam" description={res.error} />
        <div>
          <Button variant="outline" size="sm" nativeButton={false} render={<Link href="/student/exams" />}>
            Back to Exams
          </Button>
        </div>
      </div>
    );
  }

  const supabase = await createClient();
    const { data: posting } = await supabase
    .from("exam_postings")
    .select(
      "exam:exams(id, type, title, instructions, content, allowed_languages, max_points, block_paste, max_tests, test_cooldown_seconds, linked_exam_id)"
    )
    .eq("id", postingId)
    .maybeSingle();

  const exam = (posting as unknown as { exam: StudentExamData | null } | null)
    ?.exam;

  if (!exam) {
    return (
      <EmptyState
        title="Exam not found"
        description="The exam linked to this posting could not be loaded."
      />
    );
  }

  let linkedCode: string | null = null;
  let linkedLanguage: string | null = null;

  if (exam.type === "essay" && exam.linked_exam_id) {
    const { data: userData } = await supabase.auth.getUser();
    const studentId = userData.user?.id ?? "";
    if (studentId) {
      const { data: linkedPostings } = await supabase
        .from("exam_postings")
        .select("id")
        .eq("exam_id", exam.linked_exam_id);

      const linkedIds = (linkedPostings ?? []).map((p) => p.id);
      if (linkedIds.length > 0) {
        const { data: codingAttempt } = await supabase
          .from("attempts")
          .select("draft, selected_language")
          .eq("student_id", studentId)
          .in("posting_id", linkedIds)
          .in("status", ["submitted", "auto_submitted", "blank"])
          .order("submitted_at", { ascending: false })
          .limit(1)
          .maybeSingle();

        const draftObj = codingAttempt?.draft as { code?: unknown } | null;
        linkedCode = typeof draftObj?.code === "string" ? draftObj.code : "";
        linkedLanguage = codingAttempt?.selected_language ?? null;
      }
    }
  }

  return (
    <AttemptRunnerClient
      exam={exam}
      initialAttempt={res.attempt}
      linkedCode={linkedCode}
      linkedLanguage={linkedLanguage}
    />
  );
}

export default async function StudentAttemptPage({
  params,
}: {
  params: Promise<{ postingId: string }>;
}) {
  const { postingId } = await params;

  return (
    <Suspense fallback={<LoadingState message="Loading exam..." />}>
      <AttemptPageLoader postingId={postingId} />
    </Suspense>
  );
}
