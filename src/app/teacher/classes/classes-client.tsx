"use client";

import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { EmptyState } from "@/components/shared/states";
import {
  createClassroomAction,
  renameClassroomAction,
  setClassroomArchivedAction,
} from "./actions";

export interface ClassroomRow {
  id: string;
  name: string;
  section: string | null;
  join_code: string;
  archived_at: string | null;
  student_count: number;
}

export function ClassesClient({
  initialClassrooms,
}: {
  initialClassrooms: ClassroomRow[];
}) {
  const [showArchived, setShowArchived] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState("");
  const [section, setSection] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [renameTarget, setRenameTarget] = useState<ClassroomRow | null>(null);
  const [renameName, setRenameName] = useState("");
  const [renameSection, setRenameSection] = useState("");

  const visible = initialClassrooms.filter((c) =>
    showArchived ? Boolean(c.archived_at) : !c.archived_at
  );

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await createClassroomAction({ name, section });
    setBusy(false);
    if (res.error) {
      setError(res.error);
      return;
    }
    setName("");
    setSection("");
    setCreateOpen(false);
  }

  async function handleRename(e: React.FormEvent) {
    e.preventDefault();
    if (!renameTarget) return;
    setBusy(true);
    setError(null);
    const res = await renameClassroomAction({
      classroomId: renameTarget.id,
      name: renameName,
      section: renameSection,
    });
    setBusy(false);
    if (res.error) {
      setError(res.error);
      return;
    }
    setRenameTarget(null);
  }

  async function handleToggleArchive(row: ClassroomRow) {
    setBusy(true);
    setError(null);
    const res = await setClassroomArchivedAction({
      classroomId: row.id,
      archived: !row.archived_at,
    });
    setBusy(false);
    if (res.error) {
      setError(res.error);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-foreground">Classes</h1>
          <p className="text-sm text-muted-foreground">
            Create classes, manage join codes, and organize student rosters.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setShowArchived((prev) => !prev)}
          >
            {showArchived ? "Show active" : "Show archived"}
          </Button>

          <Dialog open={createOpen} onOpenChange={setCreateOpen}>
            <DialogTrigger render={<Button size="sm" />}>Create class</DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Create class</DialogTitle>
                <DialogDescription>
                  A unique join code will be generated automatically.
                </DialogDescription>
              </DialogHeader>
              <form onSubmit={handleCreate} className="flex flex-col gap-4">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="class-name">Class name</Label>
                  <Input
                    id="class-name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Web Systems and Technologies"
                    required
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="class-section">Section (optional)</Label>
                  <Input
                    id="class-section"
                    value={section}
                    onChange={(e) => setSection(e.target.value)}
                    placeholder="IT401-A"
                  />
                </div>
                {error && (
                  <p role="alert" className="text-xs text-destructive">
                    {error}
                  </p>
                )}
                <DialogFooter>
                  <Button type="submit" disabled={busy}>
                    {busy ? "Creating..." : "Create"}
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      {error && !createOpen && !renameTarget && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      {visible.length === 0 ? (
        <EmptyState
          title={showArchived ? "No archived classes" : "No classes yet"}
          description={
            showArchived
              ? "Archived classes stay here to preserve enrollment and exam records."
              : "Click Create class to add your first classroom and get a join code."
          }
        />
      ) : (
        <div className="rounded-md border border-border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Section</TableHead>
                <TableHead>Class name</TableHead>
                <TableHead>Students</TableHead>
                <TableHead>Join code</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {visible.map((row) => (
                <TableRow key={row.id}>
                  <TableCell className="font-mono text-xs">
                    {row.section ?? "—"}
                  </TableCell>
                  <TableCell>
                    <Link
                      href={`/teacher/classes/${row.id}`}
                      className="font-medium text-foreground underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {row.name}
                    </Link>
                  </TableCell>
                  <TableCell>{row.student_count}</TableCell>
                  <TableCell className="font-mono text-xs">{row.join_code}</TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={busy}
                        onClick={() => {
                          setRenameTarget(row);
                          setRenameName(row.name);
                          setRenameSection(row.section ?? "");
                          setError(null);
                        }}
                      >
                        Rename
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={busy}
                        onClick={() => handleToggleArchive(row)}
                      >
                        {row.archived_at ? "Restore" : "Archive"}
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <Dialog
        open={Boolean(renameTarget)}
        onOpenChange={(open) => {
          if (!open) setRenameTarget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Rename class</DialogTitle>
            <DialogDescription>
              Update the class name or section. Join code and roster stay unchanged.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleRename} className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="rename-name">Class name</Label>
              <Input
                id="rename-name"
                value={renameName}
                onChange={(e) => setRenameName(e.target.value)}
                required
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="rename-section">Section (optional)</Label>
              <Input
                id="rename-section"
                value={renameSection}
                onChange={(e) => setRenameSection(e.target.value)}
              />
            </div>
            {error && (
              <p role="alert" className="text-xs text-destructive">
                {error}
              </p>
            )}
            <DialogFooter>
              <Button type="submit" disabled={busy}>
                {busy ? "Saving..." : "Save changes"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
