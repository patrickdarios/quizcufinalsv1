"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { CodeEditor } from "@/components/shared/code-editor";
import { testCodeAction } from "../test-code-action";
import {
  saveAttemptDraftAction,
  submitAttemptAction,
  type AttemptRow,
} from "../actions";
import {
  logIntegrityEventAction,
  type IntegrityEventType,
} from "../integrity-actions";

const CHOICE_LETTERS = ["A", "B", "C", "D"];

interface McqQuestion {
  index: number;
  question: string;
  choices: string[];
}

export interface StudentExamData {
  id: string;
  type: "mcq" | "coding" | "essay";
  title: string;
  instructions: string;
  content: Record<string, unknown>;
  allowed_languages: string[];
  max_points: number;
  block_paste: boolean;
  max_tests?: number;
  test_cooldown_seconds?: number;
  linked_exam_id?: string | null;
}

function formatRemaining(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

export function AttemptRunnerClient({
  exam,
  initialAttempt,
  linkedCode = null,
  linkedLanguage = null,
}: {
  exam: StudentExamData;
  initialAttempt: AttemptRow;
  linkedCode?: string | null;
  linkedLanguage?: string | null;
}) {
  const storageKey = `quizcu_draft_${initialAttempt.id}`;
  const [attempt, setAttempt] = useState<AttemptRow>(initialAttempt);
  const [draft, setDraft] = useState<Record<string, unknown>>(
    initialAttempt.draft ?? {}
  );
  const [selectedLanguage, setSelectedLanguage] = useState<string>(
    initialAttempt.selected_language || exam.allowed_languages[0] || "Java"
  );

  const [saveState, setSaveState] = useState<
    "idle" | "saving" | "saved" | "offline" | "error"
  >("idle");
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(
    initialAttempt.updated_at ?? null
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [remainingMs, setRemainingMs] = useState<number>(() =>
    Math.max(0, new Date(initialAttempt.deadline_at).getTime() - Date.now())
  );

  const maxTests = exam.max_tests ?? 10;
  const cooldownSeconds = exam.test_cooldown_seconds ?? 30;
  const [testCount, setTestCount] = useState<number>(
    initialAttempt.test_count ?? 0
  );
  const [cooldownLeft, setCooldownLeft] = useState<number>(() => {
    if (!initialAttempt.last_test_at || cooldownSeconds <= 0) return 0;
    const elapsed = Math.floor(
      (Date.now() - new Date(initialAttempt.last_test_at).getTime()) / 1000
    );
    return Math.max(0, cooldownSeconds - elapsed);
  });
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{
    hasError: boolean;
    message: string;
    skipped?: boolean;
  } | null>(null);

  const [integrityCount, setIntegrityCount] = useState(0);
  const [integrityWarning, setIntegrityWarning] = useState<string | null>(null);
  const lastDepartureRef = useRef<number>(0);

  // Dedupe: count each departure from the exam view once (1.5s window prevents blur+visibilitychange double-count)
  function recordDeparture(eventType: IntegrityEventType, label: string) {
    if (attempt.status !== "in_progress") return;
    const now = Date.now();
    if (now - lastDepartureRef.current < 1500) return;
    lastDepartureRef.current = now;

    setIntegrityCount((c) => c + 1);
    setIntegrityWarning(
      `Warning: ${label} recorded. This is a flag for your teacher, not proof of cheating.`
    );

    void logIntegrityEventAction({
      attemptId: attempt.id,
      eventType,
    }).then((res) => {
      if (res.ok) setIntegrityCount(res.count);
    });
  }

  useEffect(() => {
    if (attempt.status !== "in_progress") return;

    function onVisibilityChange() {
      if (document.hidden) {
        recordDeparture("tab_hidden", "Tab hidden");
      }
    }
    function onBlur() {
      recordDeparture("window_blur", "Window lost focus");
    }
    function onFullscreenChange() {
      if (!document.fullscreenElement) {
        recordDeparture("fullscreen_exit", "Fullscreen exited");
      }
    }
    function onBeforeUnload() {
      recordDeparture("page_unload", "Page reload/close");
    }

    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("blur", onBlur);
    document.addEventListener("fullscreenchange", onFullscreenChange);
    window.addEventListener("beforeunload", onBeforeUnload);

    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("blur", onBlur);
      document.removeEventListener("fullscreenchange", onFullscreenChange);
      window.removeEventListener("beforeunload", onBeforeUnload);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt.status, attempt.id]);

  // Live cooldown countdown for Test button
  useEffect(() => {
    if (cooldownLeft <= 0) return;
    const t = setInterval(() => {
      setCooldownLeft((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(t);
  }, [cooldownLeft]);

  const dirtyRef = useRef(false);
  const autoSubmittedRef = useRef(false);
  const draftRef = useRef(draft);
  const langRef = useRef(selectedLanguage);

  useEffect(() => {
    draftRef.current = draft;
  }, [draft]);

  useEffect(() => {
    langRef.current = selectedLanguage;
  }, [selectedLanguage]);

  // Load any unsynced localStorage backup on mount (if still in_progress)
  useEffect(() => {
    if (attempt.status !== "in_progress") return;
    try {
      const raw = localStorage.getItem(storageKey);
      if (!raw) return;
      const parsed = JSON.parse(raw) as {
        draft?: Record<string, unknown>;
        selectedLanguage?: string;
        dirty?: boolean;
      };
      if (parsed.dirty && parsed.draft) {
        queueMicrotask(() => {
          setDraft(parsed.draft!);
          if (parsed.selectedLanguage) {
            setSelectedLanguage(parsed.selectedLanguage);
          }
          dirtyRef.current = true;
          setSaveState("offline");
        });
      }
    } catch {
      // ignore invalid storage
    }
  }, [attempt.status, storageKey]);

  async function flushSave() {
    if (attempt.status !== "in_progress") return;
    setSaveState("saving");
    setError(null);

    const res = await saveAttemptDraftAction({
      attemptId: attempt.id,
      draft: draftRef.current,
      selectedLanguage: exam.type === "coding" ? langRef.current : undefined,
    });

    if (!res.ok) {
      if (res.expired) {
        setAttempt((prev) => ({ ...prev, status: "auto_submitted" }));
        setError(res.error);
        try {
          localStorage.removeItem(storageKey);
        } catch {}
        return;
      }
      setSaveState("offline");
      setError(
        "Offline or save failed. Your work is backed up locally and will retry."
      );
      return;
    }

    dirtyRef.current = false;
    setSaveState("saved");
    setLastSavedAt(res.savedAt);
    try {
      localStorage.removeItem(storageKey);
    } catch {}
  }

  // Debounced autosave (1.5s after change)
  useEffect(() => {
    if (attempt.status !== "in_progress" || !dirtyRef.current) return;
    const t = setTimeout(() => {
      void flushSave();
    }, 1500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft, selectedLanguage, attempt.status]);

  // Retry automatically when browser reconnects
  useEffect(() => {
    function onOnline() {
      if (dirtyRef.current && attempt.status === "in_progress") {
        void flushSave();
      }
    }
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt.status]);

  // Server-deadline countdown + auto-submit at 00:00
  useEffect(() => {
    if (attempt.status !== "in_progress") return;

    const timer = setInterval(() => {
      const ms = Math.max(
        0,
        new Date(attempt.deadline_at).getTime() - Date.now()
      );
      setRemainingMs(ms);
      if (ms === 0 && !autoSubmittedRef.current) {
        autoSubmittedRef.current = true;
        clearInterval(timer);
        void handleSubmit(true);
      }
    }, 1000);

    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt.status, attempt.deadline_at]);

  function updateDraft(next: Record<string, unknown>, nextLang?: string) {
    setDraft(next);
    if (nextLang !== undefined) setSelectedLanguage(nextLang);
    dirtyRef.current = true;
    try {
      localStorage.setItem(
        storageKey,
        JSON.stringify({
          draft: next,
          selectedLanguage: nextLang ?? selectedLanguage,
          dirty: true,
        })
      );
    } catch {}
  }

  async function handleSubmit(auto = false) {
    if (attempt.status !== "in_progress" || submitting) return;

    if (!auto && exam.type === "mcq") {
      const qs = Array.isArray(exam.content.questions)
        ? (exam.content.questions as McqQuestion[])
        : [];
      const ans = (draft.answers ?? {}) as Record<string, number>;
      const unanswered = qs.filter(
        (_, idx) => ans[String(idx)] === undefined || ans[String(idx)] === null
      ).length;

      if (unanswered > 0) {
        const proceed = window.confirm(
          `You have ${unanswered} unanswered question${unanswered === 1 ? "" : "s"}. Unanswered items will be marked blank. Submit anyway?`
        );
        if (!proceed) return;
      }
    }

    setSubmitting(true);
    setError(null);

    const res = await submitAttemptAction({
      attemptId: attempt.id,
      draft: draftRef.current,
      selectedLanguage: exam.type === "coding" ? langRef.current : undefined,
      auto,
    });

    setSubmitting(false);

    if (!res.ok) {
      setError(res.error);
      return;
    }

    dirtyRef.current = false;
    setAttempt(res.attempt);
    try {
      localStorage.removeItem(storageKey);
    } catch {}
  }

  function handlePaste(e: React.ClipboardEvent) {
    if (exam.block_paste) {
      e.preventDefault();
      setError("Paste is disabled for this exam.");
    }
  }

  async function handleTestCode() {
    if (testing || attempt.status !== "in_progress") return;
    setTesting(true);
    setError(null);
    setTestResult(null);

    const res = await testCodeAction({
      attemptId: attempt.id,
      language: selectedLanguage,
      code: typeof draft.code === "string" ? draft.code : "",
    });

    setTesting(false);

    if (!res.ok) {
      if (res.retryAfterSeconds !== undefined) {
        setCooldownLeft(res.retryAfterSeconds);
      }
      if (res.testCount !== undefined) {
        setTestCount(res.testCount);
      }
      setError(res.error);
      return;
    }

    setTestResult({
      hasError: res.hasError,
      message: res.message,
      skipped: res.skipped,
    });
    if (!res.skipped) {
      setTestCount(res.testCount);
      setCooldownLeft(res.cooldownSeconds);
    }
  }

  if (attempt.status !== "in_progress") {
    return (
      <div className="flex flex-col gap-4 rounded-md border border-border bg-card p-6">
        <h1 className="text-xl font-semibold text-foreground">{exam.title}</h1>
        <p className="text-sm text-foreground">
          Status:{" "}
          <span className="font-semibold uppercase">
            {attempt.status.replace("_", " ")}
          </span>
        </p>
        {attempt.submitted_at && (
          <p className="text-xs text-muted-foreground">
            Submitted at:{" "}
            {new Intl.DateTimeFormat("en-PH", {
              timeZone: "Asia/Manila",
              month: "short",
              day: "numeric",
              hour: "numeric",
              minute: "2-digit",
              second: "2-digit",
            }).format(new Date(attempt.submitted_at))}{" "}
            (PH Time)
          </p>
        )}
        <p className="text-xs text-muted-foreground">
          Your saved work has been recorded. You cannot submit this attempt
          again.
        </p>
        <div>
          <Button
            variant="outline"
            size="sm"
            nativeButton={false}
            render={<Link href="/student/exams" />}
          >
            Back to Exams
          </Button>
        </div>
      </div>
    );
  }

  const questions =
    exam.type === "mcq" && Array.isArray(exam.content.questions)
      ? (exam.content.questions as McqQuestion[])
      : [];
  const answers = (draft.answers ?? {}) as Record<string, number>;

  return (
    <div className="flex flex-col gap-6">
      {/* Sticky header with server-synced timer and save status */}
      <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-card p-4">
        <div>
          <h1 className="text-lg font-semibold text-foreground">{exam.title}</h1>
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-xs text-muted-foreground">
              {exam.type === "mcq" ? "Multiple Choice" : exam.type.toUpperCase()}{" "}
              · {exam.max_points} pts
            </p>
            {integrityCount > 0 && (
              <span className="rounded-md border border-amber-500/50 bg-amber-500/10 px-2.5 py-0.5 font-mono text-xs font-medium text-foreground">
                Flags: {integrityCount}
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="text-right">
            <p className="font-mono text-lg font-semibold text-foreground">
              {formatRemaining(remainingMs)}
            </p>
            <p className="text-[11px] text-muted-foreground">
              {saveState === "saving"
                ? "Saving..."
                : saveState === "saved"
                  ? `Saved ${lastSavedAt ? new Date(lastSavedAt).toLocaleTimeString() : ""}`
                  : saveState === "offline"
                    ? "Offline backup (will retry)"
                    : "Autosave ready"}
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void flushSave()}
            disabled={saveState === "saving" || submitting}
          >
            Save now
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={() => void handleSubmit(false)}
            disabled={submitting}
          >
            {submitting ? "Submitting..." : "Submit exam"}
          </Button>
        </div>
      </div>

      {error && (
        <p
          role="alert"
          className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive"
        >
          {error}
        </p>
      )}

      {integrityWarning && (
        <div
          role="alert"
          className="rounded-md border border-amber-500/50 bg-amber-500/10 p-3 text-xs text-foreground"
        >
          {integrityWarning}
        </div>
      )}

      {exam.instructions && (
        <div className="rounded-md border border-border bg-card p-4 text-sm text-foreground">
          {exam.instructions}
        </div>
      )}

      {/* MCQ Body */}
      {exam.type === "mcq" && (
        <div className="flex flex-col gap-4">
          {/* Question Navigator */}
          <div className="rounded-md border border-border bg-card p-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
              <span className="font-medium text-foreground">
                Question Navigator
              </span>
              <span>
                {questions.filter((_, i) => answers[String(i)] !== undefined).length}
                {" / "}
                {questions.length} answered
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {questions.map((_, idx) => {
                const isAnswered = answers[String(idx)] !== undefined;
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() =>
                      document
                        .getElementById(`question-${idx}`)
                        ?.scrollIntoView({ behavior: "smooth", block: "center" })
                    }
                    className={`h-8 w-8 rounded border font-mono text-xs transition ${
                      isAnswered
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-background text-muted-foreground hover:border-foreground"
                    }`}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>
          </div>

          {questions.map((q, idx) => (
            <div
              key={idx}
              id={`question-${idx}`}
              className="space-y-3 rounded-md border border-border bg-card p-4"
            >
              <p className="text-sm font-medium text-foreground">
                {idx + 1}. {q.question}
              </p>
              <div className="grid gap-2">
                {q.choices.map((choice, cIdx) => {
                  const selected = answers[String(idx)] === cIdx;
                  return (
                    <label
                      key={cIdx}
                      className={`flex cursor-pointer items-center gap-2 rounded-md border p-2.5 text-sm ${
                        selected
                          ? "border-primary bg-primary/10 text-foreground"
                          : "border-border bg-background text-foreground"
                      }`}
                    >
                      <input
                        type="radio"
                        name={`q-${idx}`}
                        checked={selected}
                        onChange={() =>
                          updateDraft({
                            ...draft,
                            answers: { ...answers, [String(idx)]: cIdx },
                          })
                        }
                      />
                      <span className="font-mono text-xs text-muted-foreground">
                        {CHOICE_LETTERS[cIdx]}.
                      </span>
                      <span>{choice}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Coding Body */}
      {exam.type === "coding" && (
        <div className="grid gap-4 lg:grid-cols-12">
          {/* Left: Instructions & Sample I/O */}
          <div className="flex flex-col gap-3 rounded-md border border-border bg-card p-4 lg:col-span-5">
            <h2 className="text-sm font-semibold text-foreground">
              Instructions
            </h2>
            <p className="whitespace-pre-wrap text-sm text-foreground">
              {typeof exam.content.instructions === "string" &&
              exam.content.instructions
                ? exam.content.instructions
                : exam.instructions || "Write your solution in the editor."}
            </p>

            {typeof exam.content.sampleInput === "string" &&
              exam.content.sampleInput && (
                <div className="rounded-md border border-border bg-background p-3 text-xs">
                  <p className="mb-1 font-semibold text-foreground">
                    Sample input
                  </p>
                  <pre className="whitespace-pre-wrap font-mono text-muted-foreground">
                    {exam.content.sampleInput}
                  </pre>
                </div>
              )}

            {typeof exam.content.expectedOutput === "string" &&
              exam.content.expectedOutput && (
                <div className="rounded-md border border-border bg-background p-3 text-xs">
                  <p className="mb-1 font-semibold text-foreground">
                    Estimated output
                  </p>
                  <pre className="whitespace-pre-wrap font-mono text-muted-foreground">
                    {exam.content.expectedOutput}
                  </pre>
                </div>
              )}

            <p className="mt-auto text-[11px] text-muted-foreground">
              {exam.block_paste
                ? "Paste is blocked for this exam. Code is never executed here."
                : "Paste is allowed for this exam. Code is never executed here."}
            </p>
          </div>

          {/* Right: Language selector & Monaco Editor */}
          <div className="flex flex-col gap-3 rounded-md border border-border bg-card p-4 lg:col-span-7">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div className="flex w-52 flex-col gap-1.5">
                <Label htmlFor="code-lang">Language</Label>
                <select
                  id="code-lang"
                  value={selectedLanguage}
                  onChange={(e) => updateDraft(draft, e.target.value)}
                  className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm text-foreground"
                >
                  {(exam.allowed_languages.length > 0
                    ? exam.allowed_languages
                    : ["Java"]
                  ).map((lang) => (
                    <option key={lang} value={lang}>
                      {lang}
                    </option>
                  ))}
                </select>
              </div>
              <span className="text-xs text-muted-foreground">
                Switching languages keeps your code.
              </span>
            </div>

            <CodeEditor
              value={typeof draft.code === "string" ? draft.code : ""}
              language={selectedLanguage}
              blockPaste={exam.block_paste}
              onChange={(nextCode) => updateDraft({ ...draft, code: nextCode })}
              onPasteBlocked={() =>
                setError("Paste is disabled for this exam.")
              }
            />

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void handleTestCode()}
                  disabled={
                    testing || cooldownLeft > 0 || testCount >= maxTests
                  }
                >
                  {testing
                    ? "Checking..."
                    : cooldownLeft > 0
                      ? `Test (${cooldownLeft}s)`
                      : "Test"}
                </Button>
                <span className="text-[11px] text-muted-foreground">
                  AI check, not a real compiler.
                </span>
              </div>
              <span className="font-mono text-xs text-muted-foreground">
                {testCount} / {maxTests} checks used
              </span>
            </div>

            {testResult && (
              <div
                className={`rounded-md border p-3 text-xs ${
                  testResult.hasError
                    ? "border-amber-500/40 bg-amber-500/10 text-foreground"
                    : "border-primary/40 bg-primary/10 text-foreground"
                }`}
              >
                <p className="mb-1 font-semibold">
                  {testResult.skipped
                    ? "Nothing checked"
                    : testResult.hasError
                      ? "Error found (AI check, not a real compiler)"
                      : "Check result (AI check, not a real compiler)"}
                </p>
                <p>{testResult.message}</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Essay Body */}
      {exam.type === "essay" && (() => {
        const essayText = typeof draft.essay === "string" ? draft.essay : "";
        const wordCount = essayText.trim()
          ? essayText.trim().split(/\s+/).length
          : 0;
        const hasLinkedCode = linkedCode !== null;

        return (
          <div
            className={`grid gap-4 ${hasLinkedCode ? "lg:grid-cols-12" : ""}`}
          >
            {hasLinkedCode && (
              <div className="flex flex-col gap-2 rounded-md border border-border bg-card p-4 lg:col-span-6">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-foreground">
                    Your submitted code (read-only)
                  </h2>
                  {linkedLanguage && (
                    <span className="rounded bg-muted px-2 py-0.5 font-mono text-[11px] text-muted-foreground">
                      {linkedLanguage}
                    </span>
                  )}
                </div>
                <pre className="max-h-[420px] overflow-auto rounded-md border border-input bg-background p-3 font-mono text-xs text-foreground">
                  {linkedCode.trim().length > 0
                    ? linkedCode
                    : "// No code was submitted."}
                </pre>
              </div>
            )}

            <div
              className={`flex flex-col gap-2 rounded-md border border-border bg-card p-4 ${
                hasLinkedCode ? "lg:col-span-6" : ""
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="essay-editor">Your answer</Label>
                <span className="font-mono text-xs text-muted-foreground">
                  {wordCount} {wordCount === 1 ? "word" : "words"}
                </span>
              </div>
              <textarea
                id="essay-editor"
                rows={16}
                value={essayText}
                onChange={(e) =>
                  updateDraft({ ...draft, essay: e.target.value })
                }
                onPaste={handlePaste}
                placeholder="Type your response here..."
                className="w-full rounded-md border border-input bg-background p-3 text-sm text-foreground"
              />
              <p className="text-[11px] text-muted-foreground">
                {exam.block_paste
                  ? "Paste is disabled for this essay."
                  : "Paste is allowed for this essay."}
              </p>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
