import { GoogleSignInButton } from "@/components/shared/google-sign-in-button";

export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center px-6 py-12">
      <div className="rounded-md border border-border bg-card p-6">
        <h1 className="text-2xl font-semibold text-foreground">QuizCU</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          AI-assisted assessment system for Quezon City University.
        </p>

        <div className="mt-6 flex flex-col gap-3">
          <GoogleSignInButton />
          <p className="text-xs text-muted-foreground">
            Google sign-in only. No passwords. Roles are assigned on the server.
          </p>
        </div>
      </div>
    </main>
  );
}
