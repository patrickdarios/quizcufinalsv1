import { Suspense } from "react";
import { connection } from "next/server";
import { LoadingState, EmptyState } from "@/components/shared/states";
import { fetchTeacherIntegrityEventsAction } from "./actions";
import { IntegrityMonitorClient } from "./integrity-monitor-client";

async function ResultsLoader() {
  await connection();
  const res = await fetchTeacherIntegrityEventsAction();
  if (!res.ok) {
    return (
      <EmptyState
        title="Could not load integrity events"
        description={res.error}
      />
    );
  }
  return (
    <IntegrityMonitorClient
      initialEvents={res.events}
      initialRefreshedAt={res.refreshedAt}
    />
  );
}

export default function TeacherResultsPage() {
  return (
    <Suspense
      fallback={<LoadingState message="Loading integrity monitor..." />}
    >
      <ResultsLoader />
    </Suspense>
  );
}
