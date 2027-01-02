"use client";

import { useState } from "react";
import { User } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/components/shared/toast-provider";
import {
  updateMyProfileAction,
  type ProfileRow,
} from "@/app/profile/actions";

const MAX_AVATAR_BYTES = 2 * 1024 * 1024;

export function ProfileClient({
  initialProfile,
}: {
  initialProfile: ProfileRow;
}) {
  const toast = useToast();
  const [fullName, setFullName] = useState(initialProfile.full_name ?? "");
  const [avatarUrl, setAvatarUrl] = useState<string | null>(
    initialProfile.avatar_url ?? null
  );
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(
    initialProfile.avatar_url ?? null
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function handleFileChange(file: File | null) {
    setError(null);
    if (!file) {
      setAvatarFile(null);
      setPreviewUrl(avatarUrl);
      return;
    }
    if (!file.type.startsWith("image/")) {
      const msg = "Please choose a valid image file (PNG, JPG, or WEBP).";
      setError(msg);
      toast.error("Invalid file", msg);
      return;
    }
    if (file.size > MAX_AVATAR_BYTES) {
      const msg = "Profile picture must be 2 MB or smaller.";
      setError(msg);
      toast.error("Image too large", msg);
      return;
    }
    setAvatarFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!fullName.trim()) {
      const msg = "Your full name is required.";
      setError(msg);
      toast.error("Name required", msg);
      return;
    }

    setBusy(true);
    setError(null);

    try {
      let nextAvatarUrl: string | null | undefined = undefined;

      if (avatarFile) {
        const supabase = createClient();
        const ext = avatarFile.name.split(".").pop()?.toLowerCase() || "png";
        const path = `${initialProfile.id}/avatar_${Date.now()}.${ext}`;

        const { error: uploadErr } = await supabase.storage
          .from("avatars")
          .upload(path, avatarFile, {
            contentType: avatarFile.type,
            upsert: true,
          });

        if (uploadErr) {
          setError(uploadErr.message);
          toast.error("Upload failed", uploadErr.message);
          setBusy(false);
          return;
        }

        const { data: pub } = supabase.storage
          .from("avatars")
          .getPublicUrl(path);
        nextAvatarUrl = pub.publicUrl;
      }

      const res = await updateMyProfileAction({
        fullName,
        avatarUrl: nextAvatarUrl,
      });

      if (!res.ok) {
        setError(res.error);
        toast.error("Save failed", res.error);
        setBusy(false);
        return;
      }

      setAvatarUrl(res.profile.avatar_url);
      setPreviewUrl(res.profile.avatar_url);
      setAvatarFile(null);
      toast.success(
        "Profile updated!",
        `Saved as "${res.profile.full_name ?? fullName.trim()}".`
      );
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Could not save profile.";
      setError(msg);
      toast.error("Save failed", msg);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex max-w-xl flex-col gap-6">
      <div>
        <h1 className="text-xl font-semibold text-foreground">Profile</h1>
        <p className="text-sm text-muted-foreground">
          Your name is required and will be used to identify you in exams and
          results. Profile picture is optional.
        </p>
      </div>

      <form
        onSubmit={handleSave}
        className="flex flex-col gap-5 rounded-md border border-border bg-card p-6"
      >
        <div className="flex items-center gap-4">
          {previewUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={previewUrl}
              alt="Profile preview"
              className="h-16 w-16 rounded-full border border-border object-cover"
            />
          ) : (
            <div className="flex h-16 w-16 items-center justify-center rounded-full border border-border bg-muted text-muted-foreground">
              <User className="h-7 w-7" />
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="profile-avatar">Profile picture (optional)</Label>
            <Input
              id="profile-avatar"
              type="file"
              accept="image/*"
              disabled={busy}
              onChange={(e) => handleFileChange(e.target.files?.[0] ?? null)}
            />
            <span className="text-[11px] text-muted-foreground">
              PNG, JPG, or WEBP up to 2 MB.
            </span>
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="profile-name">Full name (required)</Label>
          <Input
            id="profile-name"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="e.g., Juan Dela Cruz"
            disabled={busy}
            required
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1">
            <Label>Email</Label>
            <p className="rounded-md border border-border bg-muted/40 px-3 py-2 font-mono text-xs text-muted-foreground">
              {initialProfile.email}
            </p>
          </div>
          <div className="flex flex-col gap-1">
            <Label>Role</Label>
            <p className="rounded-md border border-border bg-muted/40 px-3 py-2 text-xs uppercase text-muted-foreground">
              {initialProfile.role}
            </p>
          </div>
        </div>

        {error && (
          <p role="alert" className="text-xs text-destructive">
            {error}
          </p>
        )}

        <div>
          <Button type="submit" size="sm" disabled={busy}>
            {busy ? "Saving..." : "Save profile"}
          </Button>
        </div>
      </form>
    </div>
  );
}
