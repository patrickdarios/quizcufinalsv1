import { Suspense } from "react";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { ErrorState, LoadingState } from "@/components/shared/states";
import { RosterClient } from "./roster-client";

export const instant = false;

async function RosterData({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: userData } = await supabase.auth.getUser();

  if (!userData.user) {
    return <ErrorState message="You must be signed in to view this class." />;
  }

  const { data: classroom, error: classError } = await supabase
    .from("classrooms")
    .select("id, name, section, join_code, archived_at")
    .eq("id", id)
    .eq("teacher_id", userData.user.id)
    .maybeSingle();

  if (classError) {
    return <ErrorState message={`Could not load class: ${classError.message}`} />;
  }

  if (!classroom) {
    notFound();
  }

  const { data: enrollments, error: enrollError } = await supabase
    .from("enrollments")
    .select("id, student_email, student_id, added_by, created_at")
    .eq("classroom_id", classroom.id)
    .order("created_at", { ascending: false });

  if (enrollError) {
    return <ErrorState message={`Could not load roster: ${enrollError.message}`} />;
  }

  return (
    <RosterClient
      classroom={classroom}
      initialEnrollments={enrollments ?? []}
    />
  );
}

export default function TeacherClassDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<LoadingState message="Loading class roster..." />}>
      <RosterData params={params} />
    </Suspense>
  );
}
