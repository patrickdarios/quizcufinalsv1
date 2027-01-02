import { Suspense } from "react";
import { AppShell } from "@/components/shared/app-shell";

const TEACHER_NAV = [
  { href: "/teacher/classes", label: "Classes" },
  { href: "/teacher/materials", label: "Materials" },
  { href: "/teacher/library", label: "Library" },
  { href: "/teacher/exams", label: "Exams" },
  { href: "/teacher/results", label: "Results" },
  { href: "/teacher/profile", label: "Profile" },
];


export default function TeacherLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <Suspense fallback={<div className="min-h-screen bg-background" />}>
      <AppShell roleLabel="Teacher" navItems={TEACHER_NAV}>
        {children}
      </AppShell>
    </Suspense>
  );
}
