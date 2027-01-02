"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

export interface ProfileRow {
  id: string;
  email: string;
  full_name: string | null;
  role: string;
  avatar_url: string | null;
}

export async function getMyProfileAction(): Promise<
  { ok: true; profile: ProfileRow } | { ok: false; error: string }
> {
  const supabase = await createClient();
  const { data: userData } = await supabase.auth.getUser();
  const userId = userData.user?.id;
  if (!userId) return { ok: false, error: "Not signed in." };

  const { data, error } = await supabase
    .from("profiles")
    .select("id, email, full_name, role, avatar_url")
    .eq("id", userId)
    .single();

  if (error || !data) {
    return { ok: false, error: error?.message ?? "Profile not found." };
  }

  return { ok: true, profile: data as ProfileRow };
}

export async function updateMyProfileAction(input: {
  fullName: string;
  avatarUrl?: string | null;
}): Promise<{ ok: true; profile: ProfileRow } | { ok: false; error: string }> {
  const trimmedName = input.fullName.trim();
  if (!trimmedName) {
    return { ok: false, error: "Full name is required." };
  }

  const supabase = await createClient();
  const { data: userData } = await supabase.auth.getUser();
  const userId = userData.user?.id;
  if (!userId) return { ok: false, error: "Not signed in." };

  const patch: { full_name: string; avatar_url?: string | null; updated_at: string } = {
    full_name: trimmedName,
    updated_at: new Date().toISOString(),
  };

  if (input.avatarUrl !== undefined) {
    patch.avatar_url = input.avatarUrl;
  }

  const { data, error } = await supabase
    .from("profiles")
    .update(patch)
    .eq("id", userId)
    .select("id, email, full_name, role, avatar_url")
    .single();

  if (error || !data) {
    return { ok: false, error: error?.message ?? "Could not update profile." };
  }

  revalidatePath("/teacher/profile");
  revalidatePath("/student/profile");
  revalidatePath("/teacher/results");
  return { ok: true, profile: data as ProfileRow };
}
