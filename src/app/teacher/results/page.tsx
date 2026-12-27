import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/shared/states";

export default function TeacherResultsPage() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold text-foreground">Results</h1>
          <p className="text-sm text-muted-foreground">
            Sample data. AI grading review, integrity flags, and CSV export are wired in M7.
          </p>
        </div>
        <Button disabled variant="outline">Export CSV</Button>
      </div>

      <EmptyState
        title="No submissions yet (sample state)"
        description="Student attempts, review flags, and scores will appear here once exams are posted."
      />
    </div>
  );
}
