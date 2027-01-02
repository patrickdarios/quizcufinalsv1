import { Suspense } from "react";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { ErrorState, LoadingState } from "@/components/shared/states";
import { MaterialsClient, type MaterialRow } from "./materials-client";

export const instant = false;

async function MaterialsData() {
  await connection();
  const supabase = await createClient();
  const { data: userData } = await supabase.auth.getUser();

  if (!userData.user) {
    return <ErrorState message="You must be signed in to view materials." />;
  }

  const { data: materials, error } = await supabase
    .from("materials")
    .select(
      "id, title, storage_path, mime_type, size_bytes, extracted_text, archived_at, created_at"
    )
    .eq("teacher_id", userData.user.id)
    .order("created_at", { ascending: false });

  if (error) {
    return (
      <ErrorState message={`Could not load materials: ${error.message}`} />
    );
  }

  return (
    <MaterialsClient
      teacherId={userData.user.id}
      initialMaterials={(materials ?? []) as MaterialRow[]}
    />
  );
}

export default function TeacherMaterialsPage() {
  return (
    <Suspense fallback={<LoadingState message="Loading materials..." />}>
      <MaterialsData />
    </Suspense>
  );
}
