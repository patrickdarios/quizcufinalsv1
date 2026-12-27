import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

const SAMPLE_CLASSES = [
  { code: "IT401-A", name: "Web Systems and Technologies", students: 38, joinCode: "QCU-4821" },
  { code: "IT402-B", name: "Information Assurance", students: 35, joinCode: "QCU-9104" },
];

export default function TeacherClassesPage() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold text-foreground">Classes</h1>
          <p className="text-sm text-muted-foreground">
            Sample data. Real classroom management is wired in M3.
          </p>
        </div>
        <Button disabled>Create class</Button>
      </div>

      <div className="rounded-md border border-border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Code</TableHead>
              <TableHead>Class name</TableHead>
              <TableHead>Students</TableHead>
              <TableHead>Join code</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {SAMPLE_CLASSES.map((item) => (
              <TableRow key={item.code}>
                <TableCell className="font-mono text-xs">{item.code}</TableCell>
                <TableCell>{item.name}</TableCell>
                <TableCell>{item.students}</TableCell>
                <TableCell className="font-mono text-xs">{item.joinCode}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
