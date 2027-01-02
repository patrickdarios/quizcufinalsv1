import { AppShell, type NavItem } from "@/components/shared/app-shell";

const STUDENT_NAV: NavItem[] = [
  { label: "My classes", href: "/student/classes" },
  { label: "Exams", href: "/student/exams" },
  { label: "Scores", href: "/student/scores" },
  { label: "Profile", href: "/student/profile" },
];


export default function StudentLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <AppShell roleLabel="Student" navItems={STUDENT_NAV}>
      {children}
    </AppShell>
  );
}
