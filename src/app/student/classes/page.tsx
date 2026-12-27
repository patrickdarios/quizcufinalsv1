import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

const SAMPLE_MY_CLASSES = [
  { code: "IT401-A", name: "Web Systems and Technologies", teacher: "Prof. Santos" },
  { code: "IT402-B", name: "Information Assurance", teacher: "Prof. Reyes" },
];

export default function StudentClassesPage() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold text-foreground">My classes</h1>
          <p className="text-sm text-muted-foreground">
            Sample data. Joining a class with a code is wired in M3.
          </p>
        </div>
        <Button disabled>Join class</Button>
      </div>

      <div className="rounded-md border border-border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Code</TableHead>
              <TableHead>Class name</TableHead>
              <TableHead>Teacher</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {SAMPLE_MY_CLASSES.map((item) => (
              <TableRow key={item.code}>
                <TableCell className="font-mono text-xs">{item.code}</TableCell>
                <TableCell>{item.name}</TableCell>
                <TableCell>{item.teacher}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
