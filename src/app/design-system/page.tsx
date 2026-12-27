"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared/states";

const SAMPLE_CLASSES = [
  { code: "IT401-A", name: "Web Systems and Technologies", students: 38, status: "Active" },
  { code: "IT402-B", name: "Information Assurance", students: 35, status: "Draft" },
];

export default function DesignSystemPage() {
  const [className, setClassName] = useState("");
  const [open, setOpen] = useState(false);

  return (
    <main className="mx-auto flex w-full max-w-4xl flex-col gap-8 px-6 py-8">
      <header className="flex items-center justify-between border-b border-border pb-4">
        <div>
          <h1 className="text-2xl font-semibold text-foreground">QuizCU Design System</h1>
          <p className="text-sm text-muted-foreground">
            Temporary check page for shared components and green palette tokens.
          </p>
        </div>

        <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger render={<Button />}>Create class</DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Create class</DialogTitle>
              <DialogDescription>
                Sample dialog using default border, radius, and primary accent.
              </DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-2 py-2">
              <Label htmlFor="dialog-class-name">Class name</Label>
              <Input
                id="dialog-class-name"
                placeholder="e.g. IT401 - Section A"
                value={className}
                onChange={(e) => setClassName(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button onClick={() => setOpen(false)}>Save</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </header>

      <section className="flex flex-col gap-3">
        <h2 className="text-base font-semibold">Buttons & Form</h2>
        <div className="flex flex-wrap items-center gap-2 rounded-md border border-border bg-card p-4">
          <Button>Primary</Button>
          <Button variant="secondary">Secondary</Button>
          <Button variant="outline">Outline</Button>
          <Button variant="ghost">Ghost</Button>
          <Button variant="destructive">Delete</Button>
        </div>
        <div className="grid max-w-sm gap-2 rounded-md border border-border bg-card p-4">
          <Label htmlFor="sample-email">Student email</Label>
          <Input id="sample-email" type="email" placeholder="student@qcu.edu.ph" />
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-base font-semibold">Table</h2>
        <div className="rounded-md border border-border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Code</TableHead>
                <TableHead>Class name</TableHead>
                <TableHead>Students</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {SAMPLE_CLASSES.map((item) => (
                <TableRow key={item.code}>
                  <TableCell className="font-mono text-xs">{item.code}</TableCell>
                  <TableCell>{item.name}</TableCell>
                  <TableCell>{item.students}</TableCell>
                  <TableCell>{item.status}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-base font-semibold">Shared States</h2>
        <LoadingState message="Loading classes..." />
        <EmptyState
          title="No materials yet"
          description="Upload a PDF, DOCX, or PPTX file to generate questions."
          actionLabel="Upload material"
          onAction={() => {}}
        />
        <ErrorState
          message="Could not load exams."
          nextStep="Check your connection and select Try again."
          onRetry={() => {}}
        />
      </section>
    </main>
  );
}
