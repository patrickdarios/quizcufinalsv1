import { Suspense } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { LibraryClient } from "./library-client";
import type { GenerationRow } from "./actions";
import { connection } from "next/server";

async function LibraryContent() {
  await connection();
  const supabase = await createClient();
  const { data: userData } = await supabase.auth.getUser();

  if (!userData.user) {
    redirect("/");
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", userData.user.id)
    .maybeSingle();

  if (profile?.role !== "teacher") {
    redirect("/");
  }

  const { data: items } = await supabase
    .from("generations")
    .select(
      "id, teacher_id, material_id, parent_id, kind, title, version, payload, model_name, archived_at, created_at, updated_at"
    )
    .eq("teacher_id", userData.user.id)
    .order("created_at", { ascending: false });

  return <LibraryClient initialItems={(items ?? []) as GenerationRow[]} />;
}

export default function TeacherLibraryPage() {
  return (
    <Suspense
      fallback={
        <div className="p-6 text-sm text-muted-foreground">
          Loading library...
        </div>
      }
    >
      <LibraryContent />
    </Suspense>
  );
}
