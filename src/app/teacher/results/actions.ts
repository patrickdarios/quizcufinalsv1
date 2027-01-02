"use server";

import { createClient } from "@/lib/supabase/server";

export interface TeacherIntegrityEventRow {
  id: string;
  attempt_id: string;
  student_id: string;
  student_name: string;
  student_email: string;
  class_id: string;
  class_name: string;
  class_section: string | null;
  exam_title: string;
  event_type: "tab_hidden" | "window_blur" | "fullscreen_exit" | "page_unload";
  created_at: string;
}

export async function fetchTeacherIntegrityEventsAction(): Promise<
  | { ok: true; events: TeacherIntegrityEventRow[]; refreshedAt: string }
  | { ok: false; error: string }
> {
  const supabase = await createClient();
  const { data: userData } = await supabase.auth.getUser();
  const teacherId = userData.user?.id;
  if (!teacherId) return { ok: false, error: "Not signed in." };

  const { data, error } = await supabase
    .from("integrity_events")
    .select(
      `
      id,
      attempt_id,
      student_id,
      event_type,
      created_at,
      student:profiles(full_name, email),
      attempt:attempts!inner(
        id,
        posting:exam_postings!inner(
          classroom:classrooms!inner(
            id,
            name,
            section
          ),
          exam:exams!inner(
            title,
            teacher_id
          )
        )
      )
      `
    )
    .order("created_at", { ascending: false })
    .limit(500);

  if (error) {
    return { ok: false, error: error.message };
  }

  const rows: TeacherIntegrityEventRow[] = (data ?? []).map((row: unknown) => {
    const r = row as {
      id: string;
      attempt_id: string;
      student_id: string;
      event_type: "tab_hidden" | "window_blur" | "fullscreen_exit" | "page_unload";
      created_at: string;
      student?: { full_name?: string | null; email?: string | null } | null;
      attempt?: {
        posting?: {
          classroom?: { id?: string; name?: string; section?: string | null };
          exam?: { title?: string; teacher_id?: string };
        };
      };
    };

    const email = r.student?.email ?? "";
    const fullName = r.student?.full_name?.trim();
    const displayName =
      fullName && fullName.length > 0
        ? fullName
        : email
          ? email.split("@")[0]
          : `Student (${r.student_id.slice(0, 6)})`;

    return {
      id: r.id,
      attempt_id: r.attempt_id,
      student_id: r.student_id,
      student_name: displayName,
      student_email: email,
      class_id: r.attempt?.posting?.classroom?.id ?? "unknown",
      class_name: r.attempt?.posting?.classroom?.name ?? "Unknown Class",
      class_section: r.attempt?.posting?.classroom?.section ?? null,
      exam_title: r.attempt?.posting?.exam?.title ?? "Exam",
      event_type: r.event_type,
      created_at: r.created_at,
    };
  });

  return {
    ok: true,
    events: rows,
    refreshedAt: new Date().toISOString(),
  };
}
