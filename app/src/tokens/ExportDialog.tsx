import * as Dialog from "@radix-ui/react-dialog";
import * as Tabs from "@radix-ui/react-tabs";
import { useMemo, useState } from "react";
import type { PushToast } from "../lib/toasts.ts";
import type { DesignSystem } from "../systems/store.ts";
import {
  download,
  systemToDesignMd,
  systemToDtcgJson,
  systemToShadcnTraitCss,
  systemToTailwindV4,
  systemToThemedCss,
} from "./export.ts";
import "./ExportDialog.css";

interface ExportFormat {
  id: string;
  label: string;
  hint: string;
  filename: (slug: string) => string;
  type: string;
  /** Whether the `.dark` checkbox changes this format's output. */
  usesDark: boolean;
  build: (sys: DesignSystem, includeDark: boolean) => string;
}

const EXPORT_FORMATS: ExportFormat[] = [
  {
    id: "tailwind",
    label: "Tailwind v4",
    hint: "@import + tokens + @theme inline bridge",
    filename: (s) => `${s}-tailwind-v4.css`,
    type: "text/css",
    usesDark: true,
    build: (sys, includeDark) => systemToTailwindV4(sys, { includeDark }),
  },
  {
    id: "shadcn",
    label: "shadcn",
    hint: "shadcn/ui variable bridge + [data-slot] traits",
    filename: (s) => `${s}-shadcn-traits.css`,
    type: "text/css",
    usesDark: true,
    build: (sys, includeDark) => systemToShadcnTraitCss(sys, { includeDark }),
  },
  {
    id: "design-md",
    label: "DESIGN.md",
    hint: "Constitution for coding agents — drop it in the project root",
    filename: (s) => `${s}-DESIGN.md`,
    type: "text/markdown",
    usesDark: false,
    build: (sys) => systemToDesignMd(sys),
  },
  {
    id: "dtcg",
    label: "Figma DTCG",
    hint: "W3C Design Tokens 2025.10 — Figma Variables, Style Dictionary v4",
    filename: (s) => `${s}.tokens.json`,
    type: "application/json",
    usesDark: true,
    build: (sys, includeDark) => systemToDtcgJson(sys, { includeDark }),
  },
  {
    id: "css",
    label: "CSS",
    hint: ":root stylesheet (+ .dark)",
    filename: (s) => `${s}.css`,
    type: "text/css",
    usesDark: true,
    build: (sys, includeDark) => systemToThemedCss(sys, { includeDark }),
  },
];

function formatSize(text: string): string {
  const bytes = new TextEncoder().encode(text).length;
  const size = bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} KB`;
  const lines = text.split("\n").length - (text.endsWith("\n") ? 1 : 0);
  return `${size} · ${lines} lines`;
}

interface ExportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  system: DesignSystem | null;
  onToast: PushToast;
}

/** Multi-format export (M3): one dialog, one tab per target format. Output is
    generated only for the visible tab, and only while the dialog is open. */
export function ExportDialog({ open, onOpenChange, system, onToast }: ExportDialogProps) {
  const [tab, setTab] = useState(EXPORT_FORMATS[0].id);
  const [includeDark, setIncludeDark] = useState(true);
  const format = EXPORT_FORMATS.find((f) => f.id === tab) ?? EXPORT_FORMATS[0];
  const hasDark = (system?.themes?.dark?.length ?? 0) > 0;
  const text = useMemo(
    () => (open && system ? format.build(system, hasDark && includeDark) : ""),
    [open, system, format, hasDark, includeDark],
  );
  if (!system) return null;
  const filename = format.filename(system.slug);

  const copy = () => {
    if (!navigator.clipboard?.writeText) {
      onToast("Clipboard unavailable", "warn");
      return;
    }
    navigator.clipboard.writeText(text).then(
      () => onToast(`${format.label} copied`, "ok"),
      () => onToast("Clipboard unavailable", "warn"),
    );
  };

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="app-export-overlay" />
        <Dialog.Content className="app-export" aria-modal="true">
          <header className="app-export-head">
            <Dialog.Title className="app-export-title">Export {system.name}</Dialog.Title>
            <Dialog.Description className="app-export-desc">
              Tailwind · shadcn · DESIGN.md · Figma · CSS
            </Dialog.Description>
            <Dialog.Close className="app-export-close" aria-label="Close export">
              ×
            </Dialog.Close>
          </header>
          <Tabs.Root value={tab} onValueChange={setTab} className="app-export-tabs">
            <Tabs.List className="app-export-tablist" aria-label="Export format">
              {EXPORT_FORMATS.map((f) => (
                <Tabs.Trigger key={f.id} value={f.id} className="app-export-tab">
                  {f.label}
                </Tabs.Trigger>
              ))}
            </Tabs.List>
            {EXPORT_FORMATS.map((f) => (
              <Tabs.Content key={f.id} value={f.id} className="app-export-panel">
                {f.id === format.id ? (
                  <>
                    <div className="app-export-meta">
                      <span className="app-export-file">{filename}</span>
                      <span className="app-export-hint">{f.hint}</span>
                      <span className="app-export-size">{formatSize(text)}</span>
                    </div>
                    <pre className="app-export-code" tabIndex={0} aria-label={`${f.label} output`}>
                      <code>{text}</code>
                    </pre>
                  </>
                ) : null}
              </Tabs.Content>
            ))}
          </Tabs.Root>
          <footer className="app-export-foot">
            {hasDark ? (
              <label className="app-export-check" data-inactive={!format.usesDark || undefined}>
                <input
                  type="checkbox"
                  checked={includeDark}
                  disabled={!format.usesDark}
                  onChange={(e) => setIncludeDark(e.target.checked)}
                />
                Include .dark mode
              </label>
            ) : null}
            <div className="app-export-actions">
              <button type="button" className="app-export-btn" onClick={copy}>
                Copy
              </button>
              <button
                type="button"
                className="app-export-btn app-export-btn--primary"
                onClick={() => {
                  download(filename, text, format.type);
                  onToast(`Downloaded ${filename}`, "ok");
                }}
              >
                Download
              </button>
            </div>
          </footer>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
