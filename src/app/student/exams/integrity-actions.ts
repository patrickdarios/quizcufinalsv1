"use server";

import { createClient } from "@/lib/supabase/server";

export type IntegrityEventType =
  | "tab_hidden"
  | "window_blur"
  | "fullscreen_exit"
  | "page_unload";

export async function logIntegrityEventAction(input: {
  attemptId: string;
  eventType: IntegrityEventType;
}): Promise<{ ok: true; count: number } | { ok: false; error: string }> {
  const supabase = await createClient();
  const { data: userData } = await supabase.auth.getUser();
  const userId = userData.user?.id;
  if (!userId) return { ok: false, error: "Not signed in." };

  const { error: insertError } = await supabase
    .from("integrity_events")
    .insert({
      attempt_id: input.attemptId,
      student_id: userId,
      event_type: input.eventType,
    });

  if (insertError) {
    return { ok: false, error: insertError.message };
  }

  const { count } = await supabase
    .from("integrity_events")
    .select("id", { count: "exact", head: true })
    .eq("attempt_id", input.attemptId);

  return { ok: true, count: count ?? 1 };
}
