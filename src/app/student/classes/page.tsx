import { connection } from "next/server";
import { Suspense } from "react";
import { createClient } from "@/lib/supabase/server";
import { ErrorState, LoadingState } from "@/components/shared/states";
import {
  StudentClassesClient,
  type StudentClassRow,
} from "./join-client";

export const instant = false;

async function StudentClassesData() {
  await connection();
  const supabase = await createClient();
  const { data: userData } = await supabase.auth.getUser();

  if (!userData.user) {
    return <ErrorState message="You must be signed in to view your classes." />;
  }

  const email = (userData.user.email ?? "").trim().toLowerCase();

  const { data: enrollments, error } = await supabase
    .from("enrollments")
    .select(
      "id, added_by, classroom_id, classrooms(id, name, section, archived_at)"
    )
    .or(`student_id.eq.${userData.user.id},student_email.ilike.${email}`)
    .order("created_at", { ascending: false });

  if (error) {
    return <ErrorState message={`Could not load classes: ${error.message}`} />;
  }

  const rows: StudentClassRow[] = (enrollments ?? [])
    .map((e) => {
      const cls = Array.isArray(e.classrooms) ? e.classrooms[0] : e.classrooms;
      if (!cls || cls.archived_at) return null;
      return {
        enrollment_id: e.id,
        classroom_id: cls.id,
        name: cls.name,
        section: cls.section,
        added_by: e.added_by,
      };
    })
    .filter((r): r is StudentClassRow => r !== null);

  return <StudentClassesClient initialClasses={rows} />;
}

export default function StudentClassesPage() {
  return (
    <Suspense fallback={<LoadingState message="Loading classes..." />}>
      <StudentClassesData />
    </Suspense>
  );
}
