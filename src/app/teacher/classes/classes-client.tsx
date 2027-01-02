"use client";

import { useMemo, useState } from "react";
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
import { useToast } from "@/components/shared/toast-provider";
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
  const toast = useToast();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"active" | "archived" | "all">("active");
  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState("");
  const [section, setSection] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [renameTarget, setRenameTarget] = useState<ClassroomRow | null>(null);
  const [renameName, setRenameName] = useState("");
  const [renameSection, setRenameSection] = useState("");

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return initialClassrooms.filter((c) => {
      const isArchived = Boolean(c.archived_at);
      if (statusFilter === "active" && isArchived) return false;
      if (statusFilter === "archived" && !isArchived) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        (c.section ?? "").toLowerCase().includes(q) ||
        c.join_code.toLowerCase().includes(q)
      );
    });
  }, [initialClassrooms, search, statusFilter]);

  const groupedBySection = useMemo(() => {
    const map = new Map<string, ClassroomRow[]>();
    for (const row of filtered) {
      const key = row.section?.trim() || "No Section";
      const list = map.get(key) ?? [];
      list.push(row);
      map.set(key, list);
    }
    return Array.from(map.entries()).sort(([a], [b]) => {
      if (a === "No Section") return 1;
      if (b === "No Section") return -1;
      return a.localeCompare(b);
    });
  }, [filtered]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await createClassroomAction({ name, section });
    setBusy(false);
    if (res.error) {
      setError(res.error);
      toast.error("Could not create class", res.error);
      return;
    }
    toast.success(
      "Class created!",
      `"${name.trim()}" is ready with its join code.`
    );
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
      toast.error("Rename failed", res.error);
      return;
    }
    toast.success("Class updated!", `Renamed to "${renameName.trim()}".`);
    setRenameTarget(null);
  }

  async function handleToggleArchive(row: ClassroomRow) {
    setBusy(true);
    setError(null);
    const archiving = !row.archived_at;
    const res = await setClassroomArchivedAction({
      classroomId: row.id,
      archived: archiving,
    });
    setBusy(false);
    if (res.error) {
      setError(res.error);
      toast.error("Action failed", res.error);
      return;
    }
    toast.success(
      archiving ? "Class archived" : "Class restored!",
      archiving
        ? `"${row.name}" moved to archived classes.`
        : `"${row.name}" is active again.`
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-foreground">Classes</h1>
          <p className="text-sm text-muted-foreground">
            Grouped by section. Open any subject to manage its join code and student roster.
          </p>
        </div>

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
                <Label htmlFor="class-section">Section</Label>
                <Input
                  id="class-section"
                  value={section}
                  onChange={(e) => setSection(e.target.value)}
                  placeholder="IT401-A"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="class-name">Subject / Class name</Label>
                <Input
                  id="class-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Web Systems and Technologies"
                  required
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

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search section, subject, or join code..."
          className="max-w-xs"
        />
        <select
          value={statusFilter}
          onChange={(e) =>
            setStatusFilter(e.target.value as "active" | "archived" | "all")
          }
          className="flex h-9 rounded-md border border-input bg-background px-3 py-1 text-sm text-foreground"
        >
          <option value="active">Active</option>
          <option value="archived">Archived</option>
          <option value="all">All statuses</option>
        </select>
      </div>

      {error && !createOpen && !renameTarget && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      {groupedBySection.length === 0 ? (
        <EmptyState
          title={
            statusFilter === "archived"
              ? "No archived classes"
              : "No classes found"
          }
          description={
            statusFilter === "archived"
              ? "Archived classes stay here to preserve enrollment and exam records."
              : "Click Create class to add your first section and subject."
          }
        />
      ) : (
        <div className="flex flex-col gap-5">
          {groupedBySection.map(([sectionName, rows]) => (
            <section
              key={sectionName}
              className="rounded-md border border-border bg-card"
            >
              <div className="flex items-center justify-between border-b border-border px-4 py-3">
                <h2 className="font-mono text-sm font-semibold text-foreground">
                  {sectionName}
                </h2>
                <span className="text-xs text-muted-foreground">
                  {rows.length} subject{rows.length === 1 ? "" : "s"}
                </span>
              </div>

              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Subject / Class name</TableHead>
                    <TableHead>Students</TableHead>
                    <TableHead>Join code</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((row) => (
                    <TableRow key={row.id}>
                      <TableCell>
                        <Link
                          href={`/teacher/classes/${row.id}`}
                          className="font-medium text-foreground underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          {row.name}
                        </Link>
                        {row.archived_at && (
                          <span className="ml-2 rounded border border-border bg-muted px-1.5 py-0.5 text-[10px] uppercase text-muted-foreground">
                            Archived
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="text-sm">
                        {row.student_count}
                      </TableCell>
                      <TableCell className="font-mono text-xs">
                        {row.join_code}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-2">
                          <Link href={`/teacher/classes/${row.id}`}>
                            <Button type="button" variant="outline" size="sm">
                              Roster
                            </Button>
                          </Link>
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
            </section>
          ))}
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
              Update the section or subject name. Join code and roster stay unchanged.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleRename} className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="rename-section">Section</Label>
              <Input
                id="rename-section"
                value={renameSection}
                onChange={(e) => setRenameSection(e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="rename-name">Subject / Class name</Label>
              <Input
                id="rename-name"
                value={renameName}
                onChange={(e) => setRenameName(e.target.value)}
                required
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
