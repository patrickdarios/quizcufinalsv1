import { Suspense } from "react";
import { connection } from "next/server";
import { LoadingState, EmptyState } from "@/components/shared/states";
import { fetchTeacherIntegrityEventsAction } from "./actions";
import { fetchTeacherGradingQueueAction } from "./grading-actions";
import { IntegrityMonitorClient } from "./integrity-monitor-client";
import { GradingQueueClient } from "./grading-queue-client";

async function ResultsLoader() {
  await connection();
  const [integrityRes, queueRes] = await Promise.all([
    fetchTeacherIntegrityEventsAction(),
    fetchTeacherGradingQueueAction(),
  ]);

  if (!integrityRes.ok) {
    return (
      <EmptyState
        title="Could not load results"
        description={integrityRes.error}
      />
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {queueRes.ok ? (
        <GradingQueueClient initialRows={queueRes.rows} />
      ) : (
        <EmptyState
          title="Could not load AI grading queue"
          description={queueRes.error}
        />
      )}

      <IntegrityMonitorClient
        initialEvents={integrityRes.events}
        initialRefreshedAt={integrityRes.refreshedAt}
      />
    </div>
  );
}

export default function TeacherResultsPage() {
  return (
    <Suspense fallback={<LoadingState message="Loading results..." />}>
      <ResultsLoader />
    </Suspense>
  );
}
