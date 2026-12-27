import { connection } from "next/server";
import { Suspense } from "react";
import { createClient } from "@/lib/supabase/server";
import { ClassesClient, type ClassroomRow } from "./classes-client";
import { ErrorState, LoadingState } from "@/components/shared/states";

export const instant = false;

async function ClassesData() {
  await connection();
  const supabase = await createClient();
  const { data: userData } = await supabase.auth.getUser();

  if (!userData.user) {
    return <ErrorState message="You must be signed in to view classes." />;
  }

  const { data: classrooms, error } = await supabase
    .from("classrooms")
    .select("id, name, section, join_code, archived_at, created_at, enrollments(count)")
    .eq("teacher_id", userData.user.id)
    .order("created_at", { ascending: false });

  if (error) {
    return <ErrorState message={`Could not load classes: ${error.message}`} />;
  }

  const rows: ClassroomRow[] = (classrooms ?? []).map((c) => {
    const enrollCount =
      Array.isArray(c.enrollments) && c.enrollments[0]
        ? Number((c.enrollments[0] as { count?: number }).count ?? 0)
        : 0;
    return {
      id: c.id,
      name: c.name,
      section: c.section,
      join_code: c.join_code,
      archived_at: c.archived_at,
      student_count: enrollCount,
    };
  });

  return <ClassesClient initialClassrooms={rows} />;
}

export default function TeacherClassesPage() {
  return (
    <Suspense fallback={<LoadingState message="Loading classes..." />}>
      <ClassesData />
    </Suspense>
  );
}
