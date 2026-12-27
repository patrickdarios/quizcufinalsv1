import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/shared/states";

export default function TeacherMaterialsPage() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold text-foreground">Materials</h1>
          <p className="text-sm text-muted-foreground">
            Sample data. PDF, DOCX, and PPTX uploads are wired in M4.
          </p>
        </div>
        <Button disabled>Upload material</Button>
      </div>

      <EmptyState
        title="No materials uploaded (sample state)"
        description="Upload a PDF, DOCX, or PPTX file to extract text and generate questions."
      />
    </div>
  );
}
