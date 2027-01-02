"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronDown, ChevronRight, RefreshCw, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
  fetchTeacherIntegrityEventsAction,
  type TeacherIntegrityEventRow,
} from "./actions";

const EVENT_LABELS: Record<TeacherIntegrityEventRow["event_type"], string> = {
  tab_hidden: "Tab hidden",
  window_blur: "Window lost focus",
  fullscreen_exit: "Fullscreen exited",
  page_unload: "Page reload / close",
};

function formatManila(iso: string): string {
  try {
    return new Intl.DateTimeFormat("en-PH", {
      timeZone: "Asia/Manila",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      second: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

interface StudentAttemptGroup {
  attempt_id: string;
  student_name: string;
  student_email: string;
  exam_title: string;
  last_event: string;
  events: TeacherIntegrityEventRow[];
}

interface ClassGroup {
  class_key: string;
  class_label: string;
  students: StudentAttemptGroup[];
}

export function IntegrityMonitorClient({
  initialEvents,
  initialRefreshedAt,
}: {
  initialEvents: TeacherIntegrityEventRow[];
  initialRefreshedAt: string;
}) {
  const [events, setEvents] =
    useState<TeacherIntegrityEventRow[]>(initialEvents);
  const [refreshedAt, setRefreshedAt] = useState(initialRefreshedAt);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [classFilter, setClassFilter] = useState("all");
  const [selectedAttemptId, setSelectedAttemptId] = useState<string | null>(null);

  async function refresh() {
    setRefreshing(true);
    setError(null);
    const res = await fetchTeacherIntegrityEventsAction();
    setRefreshing(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setEvents(res.events);
    setRefreshedAt(res.refreshedAt);
  }

  // Auto-refresh every 10 seconds
  useEffect(() => {
    const id = setInterval(() => {
      void refresh();
    }, 10_000);
    return () => clearInterval(id);
  }, []);

  // Unique class options for filter dropdown
  const classOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const ev of events) {
      const label = ev.class_section
        ? `${ev.class_name} (${ev.class_section})`
        : ev.class_name;
      map.set(ev.class_id, label);
    }
    return Array.from(map.entries()).map(([id, label]) => ({ id, label }));
  }, [events]);

  // Filter events
  const filteredEvents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return events.filter((ev) => {
      if (classFilter !== "all" && ev.class_id !== classFilter) return false;
      if (!q) return true;
      return (
        ev.student_name.toLowerCase().includes(q) ||
        ev.student_email.toLowerCase().includes(q) ||
        ev.exam_title.toLowerCase().includes(q) ||
        ev.class_name.toLowerCase().includes(q) ||
        (ev.class_section ?? "").toLowerCase().includes(q)
      );
    });
  }, [events, search, classFilter]);

  // Group by Class Name & Section -> Student Attempt
  const groupedClasses: ClassGroup[] = useMemo(() => {
    const classMap = new Map<
      string,
      { label: string; attempts: Map<string, StudentAttemptGroup> }
    >();

    for (const ev of filteredEvents) {
      const label = ev.class_section
        ? `${ev.class_name} — ${ev.class_section}`
        : ev.class_name;

      let cGroup = classMap.get(ev.class_id);
      if (!cGroup) {
        cGroup = { label, attempts: new Map() };
        classMap.set(ev.class_id, cGroup);
      }

      let sGroup = cGroup.attempts.get(ev.attempt_id);
      if (!sGroup) {
        sGroup = {
          attempt_id: ev.attempt_id,
          student_name: ev.student_name,
          student_email: ev.student_email,
          exam_title: ev.exam_title,
          last_event: ev.created_at,
          events: [],
        };
        cGroup.attempts.set(ev.attempt_id, sGroup);
      }

      sGroup.events.push(ev);
      if (ev.created_at > sGroup.last_event) {
        sGroup.last_event = ev.created_at;
      }
    }

    return Array.from(classMap.entries()).map(([class_key, data]) => ({
      class_key,
      class_label: data.label,
      students: Array.from(data.attempts.values()),
    }));
  }, [filteredEvents]);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-foreground">
            Results &amp; Integrity Monitor
          </h1>
          <p className="text-sm text-muted-foreground">
            Grouped by class and section. Click any student card to view their
            detailed flag log. Refreshes every 10 seconds.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="font-mono text-xs text-muted-foreground">
            Updated {formatManila(refreshedAt)}
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={refreshing}
            onClick={() => void refresh()}
          >
            <RefreshCw
              className={`mr-1.5 h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
            />
            Refresh
          </Button>
        </div>
      </div>

      {/* Explicit non-penalty notice */}
      <div
        role="note"
        className="flex items-start gap-2.5 rounded-md border border-amber-500/50 bg-amber-500/10 p-3 text-xs text-foreground"
      >
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
        <p>
          <span className="font-semibold">Flag only — not proof.</span> These
          events indicate a student left or unfocused the exam window. No
          automatic penalty is applied. Review context before taking any action.
        </p>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search student name, email, or exam..."
          className="max-w-xs"
        />
        <select
          value={classFilter}
          onChange={(e) => {
            setClassFilter(e.target.value);
            setSelectedAttemptId(null);
          }}
          className="flex h-9 rounded-md border border-input bg-background px-3 py-1 text-sm text-foreground"
        >
          <option value="all">All classes &amp; sections</option>
          {classOptions.map((opt) => (
            <option key={opt.id} value={opt.id}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>

      {error && (
        <p
          role="alert"
          className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive"
        >
          {error}
        </p>
      )}

      {groupedClasses.length === 0 ? (
        <EmptyState
          title="No matching integrity flags"
          description={
            events.length === 0
              ? "When students leave the exam tab, lose window focus, exit fullscreen, or reload during an active attempt, events will appear here automatically."
              : "Try clearing your search or selecting a different class/section filter."
          }
        />
      ) : (
        <div className="flex flex-col gap-6">
          {groupedClasses.map((group) => (
            <section
              key={group.class_key}
              className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4"
            >
              <div className="flex items-center justify-between gap-2 border-b border-border pb-2">
                <h2 className="text-sm font-semibold text-foreground">
                  {group.class_label}
                </h2>
                <span className="font-mono text-xs text-muted-foreground">
                  {group.students.length}{" "}
                  {group.students.length === 1 ? "student" : "students"}
                </span>
              </div>

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {group.students.map((student) => {
                  const isOpen = selectedAttemptId === student.attempt_id;
                  return (
                    <button
                      key={student.attempt_id}
                      type="button"
                      onClick={() =>
                        setSelectedAttemptId(
                          isOpen ? null : student.attempt_id
                        )
                      }
                      className={`flex flex-col gap-1 rounded-md border p-3 text-left transition ${
                        isOpen
                          ? "border-primary bg-primary/5 ring-1 ring-primary"
                          : "border-border bg-background hover:border-foreground/40"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5 text-sm font-medium text-foreground">
                          {isOpen ? (
                            <ChevronDown className="h-4 w-4 text-primary" />
                          ) : (
                            <ChevronRight className="h-4 w-4 text-muted-foreground" />
                          )}
                          {student.student_name}
                        </span>
                        <span className="rounded bg-amber-500/15 px-2 py-0.5 font-mono text-xs font-semibold text-foreground">
                          {student.events.length}{" "}
                          {student.events.length === 1 ? "flag" : "flags"}
                        </span>
                      </div>
                      <p className="truncate pl-5 text-xs text-muted-foreground">
                        {student.exam_title}
                      </p>
                      <p className="pl-5 font-mono text-[11px] text-muted-foreground">
                        Last: {formatManila(student.last_event)}
                      </p>
                    </button>
                  );
                })}
              </div>

              {/* Expanded event table — ONLY visible when a student card in this class is clicked */}
              {group.students.some((s) => s.attempt_id === selectedAttemptId) &&
                (() => {
                  const activeStudent = group.students.find(
                    (s) => s.attempt_id === selectedAttemptId
                  )!;
                  return (
                    <div className="mt-2 rounded-md border border-border bg-background">
                      <div className="flex items-center justify-between border-b border-border px-4 py-2">
                        <p className="text-xs font-medium text-foreground">
                          Flag log for{" "}
                          <span className="font-semibold">
                            {activeStudent.student_name}
                          </span>{" "}
                          — {activeStudent.exam_title}
                        </p>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setSelectedAttemptId(null)}
                        >
                          Hide
                        </Button>
                      </div>
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Warning / Event</TableHead>
                            <TableHead className="text-right">
                              Time (PH Time)
                            </TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {activeStudent.events.map((ev) => (
                            <TableRow key={ev.id}>
                              <TableCell>
                                <span className="rounded border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-xs text-foreground">
                                  {EVENT_LABELS[ev.event_type] ?? ev.event_type}
                                </span>
                              </TableCell>
                              <TableCell className="text-right font-mono text-xs text-muted-foreground">
                                {formatManila(ev.created_at)}
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  );
                })()}
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
