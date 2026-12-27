"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRight } from "lucide-react";

export interface NavItem {
  label: string;
  href: string;
}

export function AppShell({
  roleLabel,
  navItems,
  children,
}: {
  roleLabel: "Teacher" | "Student";
  navItems: NavItem[];
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const activeItem = navItems.find(
    (item) => pathname === item.href || pathname.startsWith(`${item.href}/`)
  );

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      <aside className="flex w-56 shrink-0 flex-col border-r border-border bg-card">
        <div className="border-b border-border px-4 py-4">
          <Link
            href="/"
            className="text-base font-semibold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            QuizCU
          </Link>
          <p className="text-xs text-muted-foreground">{roleLabel}</p>
        </div>

        <nav aria-label={`${roleLabel} navigation`} className="flex flex-col gap-1 p-3">
          {navItems.map((item) => {
            const isActive =
              pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                className={`rounded-md px-3 py-2 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  isActive
                    ? "bg-secondary font-medium text-secondary-foreground"
                    : "text-foreground hover:bg-muted"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="mt-auto border-t border-border p-3">
          <form action="/auth/signout" method="post">
            <button
              type="submit"
              className="w-full rounded-md px-3 py-2 text-left text-sm text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Sign out
            </button>
          </form>
        </div>


      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-12 items-center border-b border-border bg-card px-6">
          <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-sm">
            <span className="text-muted-foreground">{roleLabel}</span>
            <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
            <span className="font-medium text-foreground">
              {activeItem?.label ?? "Overview"}
            </span>
          </nav>
          <span className="ml-auto rounded-md bg-secondary px-2 py-0.5 text-xs font-medium text-secondary-foreground">
            Sample data
          </span>
        </header>

        <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-6">
          {children}
        </main>
      </div>
    </div>
  );
}
