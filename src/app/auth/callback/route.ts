import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");

  if (!code) {
    return NextResponse.redirect(`${origin}/?error=missing_code`);
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);

  if (error || !data.user) {
    console.error("[auth/callback] exchangeCodeForSession failed:", error);
    return NextResponse.redirect(`${origin}/?error=auth_failed`);
  }

  const email = (data.user.email ?? "").trim().toLowerCase();
  const fullName =
    (data.user.user_metadata?.full_name as string | undefined) ??
    (data.user.user_metadata?.name as string | undefined) ??
    null;

  const admin = createAdminClient();

  const { data: allowRow, error: allowError } = await admin
    .from("teacher_allowlist")
    .select("email")
    .ilike("email", email)
    .maybeSingle();

  if (allowError) {
    console.error("[auth/callback] teacher_allowlist lookup failed:", allowError);
  }

  const role: "teacher" | "student" = allowRow ? "teacher" : "student";

  const { error: upsertError } = await admin.from("profiles").upsert(
    {
      id: data.user.id,
      email,
      full_name: fullName,
      role,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "id" }
  );

  if (upsertError) {
    console.error("[auth/callback] profiles upsert failed:", upsertError);
    return NextResponse.redirect(`${origin}/?error=profile_failed`);
  }

  // Link any pending email invitations for this account
  const { error: linkError } = await admin
    .from("enrollments")
    .update({ student_id: data.user.id })
    .ilike("student_email", email)
    .is("student_id", null);

  if (linkError) {
    console.error("[auth/callback] enrollment link failed:", linkError);
  }


  const destination = role === "teacher" ? "/teacher/classes" : "/student/classes";
  return NextResponse.redirect(`${origin}${destination}`);
}
