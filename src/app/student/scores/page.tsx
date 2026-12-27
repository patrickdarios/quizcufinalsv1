import { EmptyState } from "@/components/shared/states";

export default function StudentScoresPage() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-xl font-semibold text-foreground">Scores</h1>
        <p className="text-sm text-muted-foreground">
          Sample data. Released scores appear here after teacher review (M7).
        </p>
      </div>

      <EmptyState
        title="No released scores yet (sample state)"
        description="Scores stay hidden until your teacher reviews and releases them."
      />
    </div>
  );
}
