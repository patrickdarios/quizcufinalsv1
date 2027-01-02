import { Suspense } from "react";
import { connection } from "next/server";
import { EmptyState, LoadingState } from "@/components/shared/states";
import { getMyProfileAction } from "@/app/profile/actions";
import { ProfileClient } from "@/components/shared/profile-client";

async function ProfileLoader() {
  await connection();
  const res = await getMyProfileAction();
  if (!res.ok) {
    return (
      <EmptyState
        title="Could not load profile"
        description={res.error}
      />
    );
  }
  return <ProfileClient initialProfile={res.profile} />;
}

export default function ProfilePage() {
  return (
    <Suspense fallback={<LoadingState message="Loading profile..." />}>
      <ProfileLoader />
    </Suspense>
  );
}
