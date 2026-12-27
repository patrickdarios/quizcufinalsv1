import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

const SAMPLE_OUTPUTS = [
  { title: "SQL Joins MCQ Set", type: "MCQ", items: "10 items", version: "v1" },
  { title: "Java Array Loop Task", type: "Coding", items: "4 criteria", version: "v2" },
  { title: "Explain Your Loop", type: "Essay", items: "3 criteria", version: "v1" },
];

export default function TeacherLibraryPage() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold text-foreground">Library</h1>
          <p className="text-sm text-muted-foreground">
            Sample data. Saved AI outputs and versioning are wired in M4.
          </p>
        </div>
        <Button disabled>Generate output</Button>
      </div>

      <div className="rounded-md border border-border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Title</TableHead>
              <TableHead>Type</TableHead>
              <TableHead>Details</TableHead>
              <TableHead>Version</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {SAMPLE_OUTPUTS.map((item) => (
              <TableRow key={item.title}>
                <TableCell>{item.title}</TableCell>
                <TableCell>{item.type}</TableCell>
                <TableCell>{item.items}</TableCell>
                <TableCell className="font-mono text-xs">{item.version}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
