"use client";

import dynamic from "next/dynamic";
import { useRef } from "react";
import type { OnMount } from "@monaco-editor/react";

const MonacoEditor = dynamic(() => import("@monaco-editor/react"), {
  ssr: false,
  loading: () => (
    <div className="flex h-[420px] items-center justify-center rounded-md border border-border bg-background text-xs text-muted-foreground">
      Loading code editor...
    </div>
  ),
});

const MONACO_LANGUAGE_MAP: Record<string, string> = {
  Java: "java",
  JavaScript: "javascript",
  PHP: "php",
  SQL: "sql",
  "Visual Basic": "vb",
  C: "c",
  "C++": "cpp",
  "C#": "csharp",
};

export function toMonacoLanguage(lang: string): string {
  return MONACO_LANGUAGE_MAP[lang] ?? "plaintext";
}

export function CodeEditor({
  value,
  language,
  blockPaste,
  onChange,
  onPasteBlocked,
}: {
  value: string;
  language: string;
  blockPaste: boolean;
  onChange: (nextValue: string) => void;
  onPasteBlocked?: () => void;
}) {
  const editorRef = useRef<Parameters<OnMount>[0] | null>(null);

  const handleMount: OnMount = (editor) => {
    editorRef.current = editor;

    // Intercept Ctrl+V / Cmd+V inside Monaco when paste blocking is enabled
    editor.onKeyDown((e) => {
      if (!blockPaste) return;
      const isPasteCombo = (e.ctrlKey || e.metaKey) && e.keyCode === 52; // KeyV
      if (isPasteCombo) {
        e.preventDefault();
        e.stopPropagation();
        onPasteBlocked?.();
      }
    });
  };

  return (
    <div
      className="overflow-hidden rounded-md border border-input"
      onPasteCapture={(e) => {
        if (blockPaste) {
          e.preventDefault();
          e.stopPropagation();
          onPasteBlocked?.();
        }
      }}
    >
      <MonacoEditor
        height="420px"
        language={toMonacoLanguage(language)}
        value={value}
        theme="vs-light"
        onMount={handleMount}
        onChange={(val) => onChange(val ?? "")}
        options={{
          minimap: { enabled: false },
          fontSize: 13,
          lineNumbers: "on",
          scrollBeyondLastLine: false,
          automaticLayout: true,
          wordWrap: "on",
          contextmenu: !blockPaste,
          tabSize: 2,
        }}
      />
    </div>
  );
}
