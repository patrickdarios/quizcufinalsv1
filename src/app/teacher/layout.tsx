import { AppShell, type NavItem } from "@/components/shared/app-shell";

const TEACHER_NAV: NavItem[] = [
  { label: "Classes", href: "/teacher/classes" },
  { label: "Materials", href: "/teacher/materials" },
  { label: "Library", href: "/teacher/library" },
  { label: "Exams", href: "/teacher/exams" },
  { label: "Results", href: "/teacher/results" },
];

export default function TeacherLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <AppShell roleLabel="Teacher" navItems={TEACHER_NAV}>
      {children}
    </AppShell>
  );
}
