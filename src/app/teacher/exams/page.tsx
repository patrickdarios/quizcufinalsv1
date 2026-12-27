import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

const SAMPLE_EXAMS = [
  { title: "Midterm Quiz 1", type: "MCQ", classCode: "IT401-A", status: "Draft" },
  { title: "Lab 2: Arrays", type: "Coding", classCode: "IT401-A", status: "Draft" },
  { title: "Lab 2 Reflection", type: "Essay", classCode: "IT401-A", status: "Draft" },
];

export default function TeacherExamsPage() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold text-foreground">Exams</h1>
          <p className="text-sm text-muted-foreground">
            Sample data. Exam posting and timers are wired in M5.
          </p>
        </div>
        <Button disabled>Create exam</Button>
      </div>

      <div className="rounded-md border border-border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Title</TableHead>
              <TableHead>Type</TableHead>
              <TableHead>Class</TableHead>
              <TableHead>Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {SAMPLE_EXAMS.map((item) => (
              <TableRow key={item.title}>
                <TableCell>{item.title}</TableCell>
                <TableCell>{item.type}</TableCell>
                <TableCell className="font-mono text-xs">{item.classCode}</TableCell>
                <TableCell>{item.status}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
