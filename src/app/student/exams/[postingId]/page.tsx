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
      "exam:exams(id, type, title, instructions, content, allowed_languages, max_points, block_paste, max_tests, test_cooldown_seconds)"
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

  return <AttemptRunnerClient exam={exam} initialAttempt={res.attempt} />;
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
