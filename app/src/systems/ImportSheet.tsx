import { useEffect, useMemo, useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import * as Select from "@radix-ui/react-select";
import * as Tabs from "@radix-ui/react-tabs";
import { coverage } from "../../../src/core/schema.js";
import { slugify } from "../../../src/core/parse.js";
import {
  buildAiPrompt,
  compileDnaToCss,
  compileDnaTokens,
  isDarkTokenMap,
  resolveTokenMap,
} from "../../../src/core/compiler.js";
import type { AppTab } from "../shell/Shell.tsx";
import type { PushToast } from "../lib/toasts.ts";
import { Icon } from "../lib/icons.tsx";
import { CssPreview } from "../tokens/CssPreview.tsx";
import { countTokens } from "../tokens/tokenUtils.ts";
import { fetchCss, readCssFile } from "../lib/cssImport.ts";
import {
  detectImportFormat,
  detectPrefixes,
  readSystemJson,
  stripPrefix,
} from "../lib/systemImport.ts";
import { tokenValueMap } from "../lib/tokenCss.ts";
import type { CoverageInfo } from "../tokens/useTokensView.ts";
import {
  nextFreeSlug,
  systemTokenMap,
  type DesignSystem,
  type DesignSystemDna,
  type SourceDescriptor,
  type SourceProvenance,
} from "./store.ts";
import { readAfterSave } from "./afterSave.ts";
import { SchemaFill } from "./SchemaFill.tsx";
import "../tokens/TokenToolbar.css";
import "./ImportSheet.css";

/** What the current text came from. Shown beside the source line so the
    buffer never becomes anonymous after an upload or fetch. */
interface SourceStatus {
  kind: string;
  detail: string;
  bytes: number;
}

type ImportTab = "dna" | "css" | "clone";
type CssTargetMode = "new" | "merge";

/** A pending slug collision: the name the user typed, the system that already
    holds the slug, and the text/name to write once a choice is made. */
interface Collision {
  slug: string;
  existingName: string;
  name: string;
  css: string;
}

interface DnaPreset {
  id: string;
  label: string;
  meta: string;
  dna: DesignSystemDna;
  swatch: { bg: string; accent: string };
}

function presetSwatch(dna: DesignSystemDna): { bg: string; accent: string } {
  const resolved = resolveTokenMap(compileDnaTokens(dna));
  return {
    bg: resolved.get("--bg-canvas") ?? "#ffffff",
    accent: resolved.get("--accent-solid") ?? "#18181b",
  };
}

const RAW_PRESETS: Array<{ id: string; label: string; meta: string; dna: DesignSystemDna }> = [
  {
    id: "warm-paper",
    label: "Warm Paper",
    meta: "Light · Flat tonal",
    dna: {
      format: "dsv-dna-v2",
      slug: "warm-paper",
      name: "Warm Paper",
      mode: "light",
      thesis: {
        metaphor: "Sun-warmed cotton paper with tactile tonal layers and editorial serif poise.",
      },
      traits: {
        surface: "flat-tonal",
        ctaStrategy: "accent",
        navStyle: "surface",
        corners: "rounded",
        density: "comfortable",
        motion: "fluid",
        labelStyle: "editorial",
      },
      seeds: {
        neutral: { hue: 45, chroma: 0.014 },
        accent: "#B54B0D",
        danger: "#B4233C",
        success: "#1F7A4D",
        warning: "#A86400",
        info: "#2457A7",
      },
      typography: {
        heading: "'Newsreader', Georgia, serif",
        body: "'IBM Plex Sans', -apple-system, BlinkMacSystemFont, sans-serif",
        mono: "'IBM Plex Mono', ui-monospace, monospace",
      },
    },
  },
  {
    id: "obsidian-glass",
    label: "Obsidian Glass",
    meta: "Dark · Glass",
    dna: {
      format: "dsv-dna-v2",
      slug: "obsidian-glass",
      name: "Obsidian Glass",
      mode: "dark",
      thesis: {
        metaphor: "Smoked obsidian glass floating over deep indigo steel with luminous highlights.",
      },
      traits: {
        surface: "glass",
        ctaStrategy: "accent",
        navStyle: "canvas",
        corners: "rounded",
        density: "comfortable",
        motion: "fluid",
        labelStyle: "plain",
      },
      seeds: {
        neutral: { hue: 245, chroma: 0.016 },
        accent: "#5B7CFA",
        danger: "#D93B58",
        success: "#268A5C",
        warning: "#C47A16",
        info: "#3A7BD5",
      },
      typography: {
        heading: "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif",
        body: "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif",
        mono: "'JetBrains Mono', ui-monospace, monospace",
      },
    },
  },
  {
    id: "swiss-technical",
    label: "Swiss Technical",
    meta: "Light · Hard offset",
    dna: {
      format: "dsv-dna-v2",
      slug: "swiss-technical",
      name: "Swiss Technical",
      mode: "light",
      thesis: {
        metaphor: "Precision Swiss instrument panel with razor corners, offset shadows, and mono labels.",
      },
      traits: {
        surface: "hard-offset",
        ctaStrategy: "accent",
        navStyle: "inverse",
        corners: "sharp",
        density: "compact",
        motion: "crisp",
        labelStyle: "mono-caps",
      },
      seeds: {
        neutral: { hue: 40, chroma: 0.012 },
        accent: "#D9381E",
        danger: "#A90E4C",
        success: "#1B7A43",
        warning: "#B56800",
        info: "#1D56B8",
      },
      typography: {
        heading: "'IBM Plex Mono', ui-monospace, monospace",
        body: "'IBM Plex Sans', -apple-system, BlinkMacSystemFont, sans-serif",
        mono: "'IBM Plex Mono', ui-monospace, monospace",
      },
    },
  },
  {
    id: "editorial-serif",
    label: "Editorial Serif",
    meta: "Light · Hairline",
    dna: {
      format: "dsv-dna-v2",
      slug: "editorial-serif",
      name: "Editorial Serif",
      mode: "light",
      thesis: {
        metaphor: "Botanical print monograph defined by crisp hairline rules and generous breathing room.",
      },
      traits: {
        surface: "hairline",
        ctaStrategy: "ink",
        navStyle: "canvas",
        corners: "subtle",
        density: "spacious",
        motion: "none",
        labelStyle: "editorial",
      },
      seeds: {
        neutral: { hue: 95, chroma: 0.01 },
        accent: "#2B6A4F",
        danger: "#A62B38",
        success: "#1E744B",
        warning: "#9F6309",
        info: "#2A5A8C",
      },
      typography: {
        heading: "'Newsreader', Georgia, serif",
        body: "'Newsreader', Georgia, serif",
        mono: "'IBM Plex Mono', ui-monospace, monospace",
      },
    },
  },
];

const DNA_PRESETS: DnaPreset[] = RAW_PRESETS.map((p) => ({
  ...p,
  swatch: presetSwatch(p.dna),
}));

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  return `${(n / 1024).toFixed(1)} KB`;
}

function shortFontName(stack?: string): string {
  if (!stack) return "";
  const first = stack.split(",")[0]?.trim() ?? "";
  return first.replace(/^['"]|['"]$/g, "");
}

function systemVisuals(system: DesignSystem): {
  bg: string;
  accent: string;
  isDark: boolean;
  summary: string;
} {
  const resolved = resolveTokenMap(systemTokenMap(system));
  const bg = resolved.get("--bg-canvas") ?? resolved.get("--bg-surface") ?? "#ffffff";
  const accent = resolved.get("--accent-solid") ?? resolved.get("--fg-default") ?? "#18181b";
  const isDark = system.dna?.mode ? system.dna.mode === "dark" : isDarkTokenMap(resolved);
  const traits = system.dna?.traits;
  const traitBits = traits
    ? [traits.surface, traits.corners, traits.navStyle, traits.density].filter(Boolean).slice(0, 3)
    : [];
  const count = countTokens(system.css);
  const summary =
    traitBits.length > 0 ? traitBits.join(" · ") : `${count} token${count === 1 ? "" : "s"}`;
  return { bg, accent, isDark, summary };
}

function dnaPaletteSwatches(dna: DesignSystemDna): Array<{ label: string; color: string }> {
  const resolved = resolveTokenMap(compileDnaTokens(dna));
  return [
    { label: "Canvas", color: resolved.get("--bg-canvas") ?? "#ffffff" },
    { label: "Surface", color: resolved.get("--bg-surface") ?? "#ffffff" },
    { label: "Ink", color: resolved.get("--fg-default") ?? "#111111" },
    { label: "Accent", color: resolved.get("--accent-solid") ?? "#18181b" },
    { label: "Success", color: resolved.get("--success-solid") ?? "#1b7a43" },
    { label: "Danger", color: resolved.get("--danger-solid") ?? "#a90e4c" },
  ];
}

function SwatchDot({ bg, accent }: { bg: string; accent: string }) {
  return (
    <span className="app-sys-swatch" aria-hidden="true">
      <span className="app-sys-swatch-half" style={{ background: bg }} />
      <span className="app-sys-swatch-half" style={{ background: accent }} />
    </span>
  );
}

/** Resolve with `task` unless `signal` aborts first — then reject with an
    AbortError. `readCssFile`/`fetchCss` take no signal, so this is what stops
    the sheet's continuation the moment an import is superseded or the sheet
    closes, instead of letting a stale result sit and then land. */
function untilAborted<T>(task: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(new DOMException("Aborted", "AbortError"));
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(new DOMException("Aborted", "AbortError"));
    signal.addEventListener("abort", onAbort, { once: true });
    task.then(
      (value) => {
        signal.removeEventListener("abort", onAbort);
        resolve(value);
      },
      (err) => {
        signal.removeEventListener("abort", onAbort);
        reject(err);
      },
    );
  });
}

/**
 * Studio import dialog for both entry points:
 * - Unscoped (`!scopeSystem`): 3-tab DNA-first modal (`DNA & AI`, `Import CSS`, `Clone`).
 * - Scoped (`scopeSystem`): clean token-adding sheet targeting that system.
 */
export function ImportSheet({
  open,
  initialCss,
  scopeSystem,
  onOpenChange,
  onAdd,
  onMerge,
  onReplace,
  systems,
  onToast,
  onSaved,
}: {
  open: boolean;
  /** Pre-filled CSS or JSON (a dropped file); read each time the sheet opens. */
  initialCss?: string;
  /** When set, the sheet adds tokens to this system instead of creating one. */
  scopeSystem?: DesignSystem | null;
  onOpenChange: (open: boolean) => void;
  onAdd: (name: string, css: string, source?: SourceProvenance, dna?: DesignSystemDna) => void;
  onMerge?: (slug: string, css: string, source?: SourceProvenance) => void;
  onReplace?: (
    slug: string,
    name: string,
    css: string,
    source?: SourceProvenance,
    dna?: DesignSystemDna,
  ) => void;
  /** The systems a merge/clone target and a slug collision come from. */
  systems?: DesignSystem[];
  onToast: PushToast;
  onSaved: (tab: AppTab) => void;
}) {
  const scopeSlug = scopeSystem?.slug ?? null;
  const [activeTab, setActiveTab] = useState<ImportTab>("dna");
  const [cssTargetMode, setCssTargetMode] = useState<CssTargetMode>("new");
  const [name, setName] = useState("");
  const [nameTouched, setNameTouched] = useState(false);
  const [css, setCss] = useState("");
  const [dna, setDna] = useState<DesignSystemDna | undefined>(undefined);
  const [dnaDraft, setDnaDraft] = useState("");
  const [editingDnaJson, setEditingDnaJson] = useState(false);
  const [activePresetId, setActivePresetId] = useState<string | null>(null);
  const [status, setStatus] = useState<SourceStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [url, setUrl] = useState("");
  const [showUrlRow, setShowUrlRow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [strippedPrefixes, setStrippedPrefixes] = useState<string[]>([]);
  const [target, setTarget] = useState("");
  const [collision, setCollision] = useState<Collision | null>(null);
  /** Replace is irreversible, so it takes a second explicit confirmation. */
  const [confirmReplace, setConfirmReplace] = useState(false);
  /** A close that would discard a non-empty buffer asks first. */
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [promptCopied, setPromptCopied] = useState(false);
  const [source, setSource] = useState<SourceDescriptor | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const dnaFileInputRef = useRef<HTMLInputElement>(null);
  const urlRef = useRef<HTMLInputElement>(null);
  const cssTextareaRef = useRef<HTMLTextAreaElement>(null);
  const dnaTextareaRef = useRef<HTMLTextAreaElement>(null);

  // One in-flight import at a time. Starting a new one aborts the old and takes
  // over the ref; only the request still referenced here may write the buffer.
  const importReqRef = useRef<{ controller: AbortController } | null>(null);
  const beginImport = () => {
    importReqRef.current?.controller.abort();
    const request = { controller: new AbortController() };
    importReqRef.current = request;
    return request;
  };
  const isCurrentImport = (request: { controller: AbortController }) =>
    importReqRef.current === request && !request.controller.signal.aborted;
  const endImport = (request: { controller: AbortController }) => {
    if (importReqRef.current === request) importReqRef.current = null;
  };
  const cancelImport = () => {
    importReqRef.current?.controller.abort();
    importReqRef.current = null;
  };

  // Fresh buffer per open (a dropped file pre-fills it and routes to the right tab).
  useEffect(() => {
    if (!open) return;
    const initFmt = initialCss ? detectImportFormat(initialCss) : "unknown";
    if (initialCss && (initFmt === "system-json" || initFmt === "dna-json")) {
      try {
        const imported = readSystemJson(initialCss);
        setName(imported.name);
        setNameTouched(false);
        setCss(imported.css);
        const importedDna = imported.dna as DesignSystemDna | undefined;
        setDna(importedDna);
        setDnaDraft(initFmt === "dna-json" ? initialCss : "");
        setEditingDnaJson(false);
        setActiveTab(initFmt === "dna-json" ? "dna" : "css");
        setStatus({
          kind: initFmt === "dna-json" ? "DNA JSON" : "JSON export",
          detail: imported.name,
          bytes: imported.css.length,
        });
        setSource({ kind: initFmt === "dna-json" ? "dna" : "json" });
      } catch {
        setName("");
        setNameTouched(false);
        setCss(initialCss);
        setDna(undefined);
        setDnaDraft("");
        setEditingDnaJson(false);
        setActiveTab("css");
        setStatus({ kind: "Dropped file", detail: "page drop", bytes: initialCss.length });
        setSource({ kind: "drop" });
      }
    } else if (initialCss) {
      setName("");
      setNameTouched(false);
      setCss(initialCss);
      setDna(undefined);
      setDnaDraft("");
      setEditingDnaJson(false);
      setActiveTab("css");
      setStatus({ kind: "Dropped file", detail: "page drop", bytes: initialCss.length });
      setSource({ kind: "drop" });
    } else {
      setName("");
      setNameTouched(false);
      setCss("");
      setDna(undefined);
      setDnaDraft("");
      setEditingDnaJson(false);
      setActiveTab("dna");
      setStatus(null);
      setSource(null);
    }
    setActivePresetId(null);
    setCssTargetMode("new");
    setError(null);
    setUrl("");
    setShowUrlRow(false);
    setStrippedPrefixes([]);
    setBusy(false);
    setTarget("");
    setCollision(null);
    setConfirmReplace(false);
    setConfirmDiscard(false);
    return () => {
      importReqRef.current?.controller.abort();
      importReqRef.current = null;
    };
  }, [open, initialCss, scopeSlug]);

  const effectiveMode: "new" | "merge" | "clone" = scopeSystem
    ? "merge"
    : activeTab === "clone"
      ? "clone"
      : activeTab === "css" && cssTargetMode === "merge"
        ? "merge"
        : "new";

  const prefixes = useMemo(
    () => detectPrefixes(css).filter((p) => !strippedPrefixes.includes(p)),
    [css, strippedPrefixes],
  );
  const tokenCount = countTokens(css);
  const reviewValues = useMemo(() => tokenValueMap(css), [css]);
  const reviewCoverage = useMemo(
    () => coverage([...reviewValues.keys()]) as CoverageInfo,
    [reviewValues],
  );

  const systemRows = useMemo(
    () => (systems ?? []).map((s) => ({ system: s, visuals: systemVisuals(s) })),
    [systems],
  );

  const targetSystem = systems?.find((s) => s.slug === target) ?? null;
  const writeTarget = scopeSystem ?? (effectiveMode === "merge" || effectiveMode === "clone" ? targetSystem : null);
  const baseCss = writeTarget?.css ?? "";
  const renameSlug = collision
    ? nextFreeSlug(collision.slug, (systems ?? []).map((s) => s.slug))
    : "";
  const finalName = name.trim() || "Untitled";
  const isEmpty = css.trim().length === 0;

  const compareLine = scopeSystem
    ? `compares to ${scopeSystem.name}`
    : effectiveMode === "merge"
      ? targetSystem
        ? `compares to ${targetSystem.name}`
        : "choose a system to compare"
      : effectiveMode === "clone"
        ? targetSystem
          ? `compares to ${targetSystem.name} → ${finalName}`
          : "choose a system to clone"
        : "compares to an empty system";

  const effect = useMemo(() => {
    const base = writeTarget ? tokenValueMap(writeTarget.css) : new Map<string, string>();
    let added = 0;
    let overridden = 0;
    let unchanged = 0;
    for (const [token, value] of reviewValues) {
      if (!base.has(token)) added++;
      else if (base.get(token) === value) unchanged++;
      else overridden++;
    }
    let removed = 0;
    if (effectiveMode === "clone" && targetSystem) {
      for (const token of base.keys()) if (!reviewValues.has(token)) removed++;
    }
    return { added, overridden, unchanged, removed };
  }, [reviewValues, writeTarget, effectiveMode, targetSystem]);

  const dnaSwatches = useMemo(() => (dna ? dnaPaletteSwatches(dna) : []), [dna]);
  const dnaCovPct = reviewCoverage.expected
    ? Math.round((reviewCoverage.present / reviewCoverage.expected) * 100)
    : 0;

  const load = (
    text: string,
    from: SourceStatus,
    importedName?: string,
    origin?: SourceDescriptor,
    importedDna?: DesignSystemDna,
  ) => {
    setCss(text);
    setDna(importedDna);
    setStatus(from);
    if (origin) setSource(origin);
    if (importedName) {
      setName((current) => (!nameTouched || !current.trim() ? importedName : current));
    }
  };

  const selectPreset = (preset: DnaPreset) => {
    cancelImport();
    setError(null);
    setCollision(null);
    setConfirmReplace(false);
    setStrippedPrefixes([]);
    const compiled = compileDnaToCss(preset.dna);
    setActivePresetId(preset.id);
    setDna(preset.dna);
    setDnaDraft(JSON.stringify(preset.dna, null, 2));
    setEditingDnaJson(false);
    setCss(compiled);
    setSource({ kind: "dna" });
    setStatus({ kind: "DNA preset", detail: preset.label, bytes: compiled.length });
    if (!nameTouched) setName(preset.label);
  };

  const clearDna = () => {
    cancelImport();
    setDna(undefined);
    setDnaDraft("");
    setCss("");
    setActivePresetId(null);
    setEditingDnaJson(false);
    setStatus(null);
    setSource(null);
    setError(null);
    setCollision(null);
    if (!nameTouched) setName("");
  };

  const seedFromExisting = (slug: string) => {
    const found = (systems ?? []).find((s) => s.slug === slug);
    if (!found) return;
    cancelImport();
    setCss(found.css);
    setDna(found.dna);
    setStatus({ kind: "Cloned", detail: found.name, bytes: found.css.length });
    setSource({ kind: "clone" });
    setTarget(slug);
    if (!nameTouched) setName(`${found.name} copy`);
    setError(null);
    setCollision(null);
    setConfirmReplace(false);
    setStrippedPrefixes([]);
  };

  const copyAiPrompt = () => {
    const prompt = buildAiPrompt();
    const done = () => {
      setPromptCopied(true);
      onToast("AI prompt copied", "ok");
      window.setTimeout(() => setPromptCopied(false), 1800);
    };
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(prompt).then(done, () => onToast("Clipboard unavailable", "warn"));
    } else {
      onToast("Clipboard unavailable", "warn");
    }
  };

  const handleDnaTextChange = (text: string) => {
    cancelImport();
    setError(null);
    setCollision(null);
    setActivePresetId(null);
    setDnaDraft(text);
    const trimmed = text.trim();
    if (!trimmed) {
      setDna(undefined);
      setCss("");
      setStatus(null);
      setSource(null);
      return;
    }
    const fmt = detectImportFormat(text);
    if (fmt === "dna-json") {
      try {
        const imported = readSystemJson(text);
        const importedDna = imported.dna as DesignSystemDna | undefined;
        load(
          imported.css,
          { kind: "DNA JSON", detail: imported.name, bytes: imported.css.length },
          imported.name,
          { kind: "dna" },
          importedDna,
        );
        setEditingDnaJson(false);
        return;
      } catch (e) {
        setDna(undefined);
        setCss("");
        setError(e instanceof Error ? e.message : String(e));
        return;
      }
    }
    if (fmt === "system-json") {
      try {
        const imported = readSystemJson(text);
        const importedDna = imported.dna as DesignSystemDna | undefined;
        load(
          imported.css,
          { kind: "JSON export", detail: imported.name, bytes: imported.css.length },
          imported.name,
          { kind: "json" },
          importedDna,
        );
        if (importedDna) {
          setEditingDnaJson(false);
        } else {
          setActiveTab("css");
        }
        return;
      } catch (e) {
        setDna(undefined);
        setCss("");
        setError(e instanceof Error ? e.message : String(e));
        return;
      }
    }
    // Not yet valid DNA JSON: clear stale compiled CSS so we don't save old data.
    setDna(undefined);
    setCss("");
    setStatus(null);
  };

  /** A JSON export or `dsv-dna-v2` DNA is compiled/read into its `css` + `name`;
      anything else is kept as the CSS text it claims to be. */
  const applyCssText = (text: string) => {
    cancelImport();
    setError(null);
    setCollision(null);
    setActivePresetId(null);
    const fmt = detectImportFormat(text);
    if (fmt === "system-json" || fmt === "dna-json") {
      try {
        const imported = readSystemJson(text);
        load(
          imported.css,
          {
            kind: fmt === "dna-json" ? "DNA JSON" : "JSON export",
            detail: imported.name,
            bytes: imported.css.length,
          },
          imported.name,
          { kind: fmt === "dna-json" ? "dna" : "json" },
          imported.dna as DesignSystemDna | undefined,
        );
        if (fmt === "dna-json") setDnaDraft(text);
        return;
      } catch (e) {
        setCss(text);
        setDna(undefined);
        setError(e instanceof Error ? e.message : String(e));
        return;
      }
    }
    setCss(text);
    setDna(undefined);
    setSource({ kind: "paste" });
    setStatus({
      kind: "Pasted text",
      detail: fmt === "css" ? "CSS" : "unrecognised",
      bytes: text.length,
    });
  };

  /** A fill-pane edit is a manual buffer replacement too. */
  const editCss = (next: string) => {
    cancelImport();
    setCollision(null);
    setDna(undefined);
    setActivePresetId(null);
    setCss(next);
  };

  const onDnaJsonFile = async (file: File | undefined) => {
    if (!file) return;
    const request = beginImport();
    setError(null);
    try {
      const text = await untilAborted(file.text(), request.controller.signal);
      if (!isCurrentImport(request)) return;
      const fmt = detectImportFormat(text);
      const imported = readSystemJson(text);
      const importedDna = imported.dna as DesignSystemDna | undefined;
      setDnaDraft(text);
      setActivePresetId(null);
      load(
        imported.css,
        {
          kind: fmt === "dna-json" ? "DNA JSON" : "JSON export",
          detail: imported.name,
          bytes: imported.css.length,
        },
        imported.name,
        { kind: fmt === "dna-json" ? "dna" : "json", filename: file.name },
        importedDna,
      );
      setEditingDnaJson(false);
      if (!importedDna) setActiveTab("css");
      onToast(`Loaded ${file.name}`, "ok");
    } catch (e) {
      if (!isCurrentImport(request)) return;
      const msg = e instanceof Error ? e.message : String(e);
      setError(msg);
      onToast(msg, "err");
    } finally {
      endImport(request);
    }
  };

  const onAnyFile = async (file: File | undefined) => {
    if (!file) return;
    const request = beginImport();
    setError(null);
    try {
      const isJsonFile =
        file.name.toLowerCase().endsWith(".json") || file.type === "application/json";
      if (isJsonFile) {
        const text = await untilAborted(file.text(), request.controller.signal);
        if (!isCurrentImport(request)) return;
        const fmt = detectImportFormat(text);
        const imported = readSystemJson(text);
        load(
          imported.css,
          {
            kind: fmt === "dna-json" ? "DNA JSON" : "JSON export",
            detail: imported.name,
            bytes: imported.css.length,
          },
          imported.name,
          { kind: fmt === "dna-json" ? "dna" : "json", filename: file.name },
          imported.dna as DesignSystemDna | undefined,
        );
        if (fmt === "dna-json") setDnaDraft(text);
        onToast(`Loaded ${file.name}`, "ok");
        return;
      }
      const text = await untilAborted(readCssFile(file), request.controller.signal);
      if (!isCurrentImport(request)) return;
      const fmt = detectImportFormat(text);
      if (fmt === "system-json" || fmt === "dna-json") {
        const imported = readSystemJson(text);
        load(
          imported.css,
          {
            kind: fmt === "dna-json" ? "DNA JSON" : "JSON export",
            detail: imported.name,
            bytes: imported.css.length,
          },
          imported.name,
          { kind: fmt === "dna-json" ? "dna" : "json", filename: file.name },
          imported.dna as DesignSystemDna | undefined,
        );
      } else {
        load(text, { kind: "Uploaded file", detail: file.name, bytes: file.size }, undefined, {
          kind: "file",
          filename: file.name,
        });
      }
      onToast(`Loaded ${file.name}`, "ok");
    } catch (e) {
      if (!isCurrentImport(request)) return;
      const msg = e instanceof Error ? e.message : String(e);
      setError(msg);
      onToast(msg, "err");
    } finally {
      endImport(request);
    }
  };

  const fetchUrl = async () => {
    const urlTarget = url.trim();
    if (!urlTarget) {
      setError("Enter a stylesheet URL");
      return;
    }
    const request = beginImport();
    setError(null);
    setBusy(true);
    try {
      const text = await untilAborted(fetchCss(urlTarget), request.controller.signal);
      if (!isCurrentImport(request)) return;
      load(text, { kind: "Fetched URL", detail: urlTarget, bytes: text.length }, undefined, {
        kind: "url",
        url: urlTarget,
      });
      setShowUrlRow(false);
      onToast("CSS fetched", "ok");
    } catch (e) {
      if (!isCurrentImport(request)) return;
      const msg = `Fetch failed: ${e instanceof Error ? e.message : String(e)}`;
      setError(msg);
      onToast(msg, "err");
    } finally {
      if (isCurrentImport(request)) setBusy(false);
      endImport(request);
    }
  };

  const stampSource = (base: SourceDescriptor | "clone" | null): SourceProvenance | undefined => {
    if (base === null) return undefined;
    if (base === "clone") return { kind: "clone", importedAt: new Date().toISOString() };
    return { ...base, importedAt: new Date().toISOString() };
  };

  const finish = () => {
    onOpenChange(false);
    if (!scopeSystem) onSaved(readAfterSave());
  };

  const hasContent =
    css.trim().length > 0 || name.trim().length > 0 || dnaDraft.trim().length > 0;

  const handleOpenChange = (next: boolean) => {
    if (next) {
      setConfirmDiscard(false);
      onOpenChange(true);
      return;
    }
    if (hasContent) {
      setConfirmDiscard(true);
      return;
    }
    onOpenChange(false);
  };

  const fail = (e: unknown) => {
    const msg = e instanceof Error ? e.message : String(e);
    setError(msg);
    onToast(msg, "err");
  };

  const switchTab = (next: ImportTab) => {
    setActiveTab(next);
    setError(null);
    setCollision(null);
    setConfirmReplace(false);
    setShowUrlRow(false);
  };

  const save = () => {
    setError(null);

    if (scopeSystem) {
      if (!onMerge) {
        setError("No system to add these tokens to.");
        return;
      }
      if (tokenCount === 0) {
        setError("Nothing to add — paste at least one `--token: value;` line.");
        return;
      }
      try {
        onMerge(scopeSystem.slug, css, stampSource(source));
      } catch (e) {
        fail(e);
        return;
      }
      onToast("Tokens added", "ok");
      finish();
      return;
    }

    if (effectiveMode === "clone" && !targetSystem) {
      setError("Choose a system to clone.");
      return;
    }

    if (activeTab === "dna" && !dna && dnaDraft.trim().length > 0) {
      setError("Invalid DNA JSON — paste a valid `dsv-dna-v2` JSON object or pick a Quick Starter.");
      return;
    }

    if (reviewCoverage.present === 0) {
      setError("Nothing to save — the import has no schema tokens yet.");
      return;
    }

    if (effectiveMode === "merge") {
      if (!onMerge || !targetSystem) {
        setError("Choose a system to merge into.");
        return;
      }
      try {
        onMerge(targetSystem.slug, css, stampSource(source));
      } catch (e) {
        fail(e);
        return;
      }
      onToast(`Merged into ${targetSystem.name}`, "ok");
      finish();
      return;
    }

    const clash = systems?.find((s) => s.slug === slugify(finalName));
    if (clash) {
      setConfirmReplace(false);
      setCollision({ slug: clash.slug, existingName: clash.name, name: finalName, css });
      return;
    }
    try {
      onAdd(
        finalName,
        css,
        stampSource(effectiveMode === "clone" ? (source ?? "clone") : source),
        dna,
      );
    } catch (e) {
      fail(e);
      return;
    }
    onToast(effectiveMode === "clone" ? "System cloned" : "System added", "ok");
    finish();
  };

  const chooseCollision = (choice: "rename" | "merge" | "replace" | "cancel") => {
    if (!collision) return;
    if (choice === "cancel") {
      setCollision(null);
      setConfirmReplace(false);
      return;
    }
    const origin = stampSource(effectiveMode === "clone" ? (source ?? "clone") : source);
    try {
      if (choice === "rename") onAdd(collision.name, collision.css, origin, dna);
      else if (choice === "merge") {
        if (!onMerge) return;
        onMerge(collision.slug, collision.css, origin);
      } else {
        if (!onReplace) return;
        onReplace(collision.slug, collision.name, collision.css, origin, dna);
      }
    } catch (e) {
      fail(e);
      return;
    }
    setCollision(null);
    setConfirmReplace(false);
    onToast(
      choice === "rename"
        ? "System added"
        : choice === "merge"
          ? "Merged into system"
          : "System replaced",
      "ok",
    );
    finish();
  };

  const title = scopeSystem ? `Add tokens — ${scopeSystem.name}` : "Add a system";
  const subtitle = scopeSystem
    ? "Paste CSS tokens or upload a file — nothing is saved until you add."
    : "Generate with AI, start from a DNA preset, or import CSS.";

  const primaryLabel = scopeSystem
    ? "Add tokens"
    : effectiveMode === "merge"
      ? "Merge system"
      : effectiveMode === "clone"
        ? "Clone system"
        : activeTab === "dna"
          ? "Create system"
          : "Save system";

  const showNameField = !scopeSystem && effectiveMode !== "merge";

  /** Shared CSS editor block used by both scoped "Add tokens" and the "Import CSS" tab. */
  const renderCssEditor = (schemaSummaryLabel: string) => (
    <>
      <section className="app-import-editor" aria-label="CSS text">
        <div className="app-import-sourcebar">
          <button
            type="button"
            className="app-import-pillbtn"
            onClick={() => fileInputRef.current?.click()}
          >
            <Icon name="file" size={13} /> Upload .css / .json
          </button>
          <button
            type="button"
            className="app-import-pillbtn"
            aria-expanded={showUrlRow}
            onClick={() => {
              setShowUrlRow((v) => !v);
              requestAnimationFrame(() => urlRef.current?.focus());
            }}
          >
            <Icon name="link" size={13} /> From URL
          </button>
          {status && (
            <p className="app-import-source" role="status">
              <b>{status.kind}</b> {status.detail} · {formatBytes(status.bytes)} · {tokenCount}{" "}
              token{tokenCount === 1 ? "" : "s"}
            </p>
          )}
          <input
            ref={fileInputRef}
            type="file"
            accept=".css,text/css,.json,application/json"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              void onAnyFile(file);
            }}
          />
        </div>

        {showUrlRow && (
          <div className="app-import-inline">
            <input
              ref={urlRef}
              className="tok-input"
              type="url"
              name="stylesheet-url"
              value={url}
              placeholder="https://…/tokens.css"
              aria-label="Stylesheet URL"
              autoComplete="off"
              spellCheck={false}
              onChange={(e) => setUrl(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void fetchUrl();
                }
              }}
            />
            <button
              type="button"
              className="tok-btn tok-btn-primary"
              disabled={busy}
              aria-live="polite"
              aria-busy={busy || undefined}
              onClick={() => void fetchUrl()}
            >
              {busy ? "Fetching…" : "Fetch"}
            </button>
          </div>
        )}

        <textarea
          ref={cssTextareaRef}
          className="tok-textarea app-import-textarea"
          name="import-css"
          value={css}
          spellCheck={false}
          aria-label="CSS text"
          placeholder={
            "--bg-canvas: #f4f1ea;\n--fg-default: #161614;\n\n…or paste a CSS file, JSON export, or dsv-dna-v2 JSON…"
          }
          onChange={(e) => applyCssText(e.target.value)}
        />

        {prefixes.length > 0 && (
          <div className="app-import-chips">
            <span className="app-import-sub">Vendor prefix{prefixes.length > 1 ? "es" : ""}:</span>
            {prefixes.map((p) => (
              <button
                key={p}
                type="button"
                className="tok-btn"
                title={`Strip --${p}- from every token name`}
                onClick={() => {
                  setCss((current) => stripPrefix(current, p));
                  setStrippedPrefixes((list) => [...list, p]);
                }}
              >
                strip --{p}-
              </button>
            ))}
          </div>
        )}

        {!isEmpty && <CssPreview css={css} baseCss={baseCss} />}
      </section>

      {!scopeSystem && systems && systems.length > 0 && onMerge && (
        <div className="app-import-targetbar">
          <div className="app-import-seg" role="radiogroup" aria-label="Import target">
            <button
              type="button"
              role="radio"
              aria-checked={cssTargetMode === "new"}
              className="app-import-segbtn"
              onClick={() => {
                setCssTargetMode("new");
                setError(null);
                setCollision(null);
              }}
            >
              Create new system
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={cssTargetMode === "merge"}
              className="app-import-segbtn"
              onClick={() => {
                setCssTargetMode("merge");
                setError(null);
                setCollision(null);
              }}
            >
              Merge into existing
            </button>
          </div>

          {cssTargetMode === "merge" && (
            <Select.Root
              value={target}
              onValueChange={(slug) => {
                setTarget(slug);
                setError(null);
                setConfirmReplace(false);
              }}
            >
              <Select.Trigger
                className="app-import-select-trigger"
                aria-label="System to merge into"
              >
                <Select.Value placeholder="Choose a system…" />
                <Select.Icon className="app-import-select-chev">
                  <Icon name="chevronDown" size={13} />
                </Select.Icon>
              </Select.Trigger>
              <Select.Portal>
                <Select.Content
                  className="app-select-content app-import-select-content"
                  position="popper"
                  sideOffset={4}
                  align="start"
                >
                  <Select.Viewport>
                    {systemRows.map(({ system: s, visuals }) => (
                      <Select.Item key={s.slug} value={s.slug} className="app-select-item">
                        <Select.ItemIndicator className="app-select-item-indicator">
                          <Icon name="check" size={14} />
                        </Select.ItemIndicator>
                        <SwatchDot bg={visuals.bg} accent={visuals.accent} />
                        <Select.ItemText>{s.name}</Select.ItemText>
                      </Select.Item>
                    ))}
                  </Select.Viewport>
                </Select.Content>
              </Select.Portal>
            </Select.Root>
          )}
        </div>
      )}

      <details className="app-import-schema">
        <summary className="app-import-schemasummary">
          <Icon name="chevronRight" size={14} className="app-import-disclosureicon" />
          <span className="app-import-schematitle">{schemaSummaryLabel}</span>
          <span className="app-import-sub">
            {reviewCoverage.present}/{reviewCoverage.expected} names ·{" "}
            {reviewCoverage.groups.length} groups
          </span>
        </summary>
        <div className="app-import-schemabody" aria-label="Schema fill">
          <SchemaFill css={css} onChange={editCss} />
        </div>
      </details>
    </>
  );

  const headingFont = shortFontName(dna?.typography?.heading);
  const bodyFont = shortFontName(dna?.typography?.body);
  const fontLabel =
    headingFont && bodyFont && headingFont !== bodyFont
      ? `${headingFont} / ${bodyFont}`
      : headingFont || bodyFont;
  const traitChips = dna?.traits
    ? [
        dna.traits.surface,
        dna.traits.corners,
        dna.traits.navStyle,
        dna.traits.density,
        dna.traits.motion,
      ].filter((v): v is string => Boolean(v))
    : [];
  const metaphor =
    typeof dna?.thesis?.metaphor === "string" ? dna.thesis.metaphor.trim() : "";

  return (
    <Dialog.Root open={open} onOpenChange={handleOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="tok-dialog-overlay" />
        <Dialog.Content
          className="tok-dialog app-import-sheet"
          aria-modal="true"
          onOpenAutoFocus={(e) => {
            if (scopeSystem || activeTab === "css") {
              e.preventDefault();
              cssTextareaRef.current?.focus();
            }
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) save();
          }}
        >
          <header className="app-import-sheet-head">
            <div className="app-import-headtext">
              <Dialog.Title className="app-import-title">{title}</Dialog.Title>
              <Dialog.Description className="app-import-sub">{subtitle}</Dialog.Description>
            </div>
            <Dialog.Close className="app-import-close" aria-label="Close">
              <Icon name="x" size={15} />
            </Dialog.Close>
          </header>

          {scopeSystem ? (
            <div className="app-import-sheet-body">
              {renderCssEditor("Fill missing from schema")}
            </div>
          ) : (
            <Tabs.Root
              className="app-import-tabs-root"
              value={activeTab}
              onValueChange={(v) => switchTab(v as ImportTab)}
            >
              <Tabs.List className="app-import-tablist" aria-label="Add system method">
                <Tabs.Trigger
                  value="dna"
                  className="app-import-tab"
                  onClick={() => switchTab("dna")}
                >
                  DNA &amp; AI
                </Tabs.Trigger>
                <Tabs.Trigger
                  value="css"
                  className="app-import-tab"
                  onClick={() => switchTab("css")}
                >
                  Import CSS
                </Tabs.Trigger>
                <Tabs.Trigger
                  value="clone"
                  className="app-import-tab"
                  onClick={() => switchTab("clone")}
                >
                  Clone
                </Tabs.Trigger>
              </Tabs.List>

              <div className="app-import-sheet-body">
                <Tabs.Content value="dna" className="app-import-tabpanel">
                  <section className="app-import-section" aria-label="Quick Starters">
                    <div className="app-import-section-head">
                      <span className="app-import-label">Quick starters</span>
                      <span className="app-import-hint">1-click v2 DNA presets</span>
                    </div>
                    <div className="app-import-starters">
                      {DNA_PRESETS.map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          className={`app-import-starter${activePresetId === preset.id ? " is-selected" : ""}`}
                          aria-pressed={activePresetId === preset.id}
                          onClick={() => selectPreset(preset)}
                        >
                          <SwatchDot bg={preset.swatch.bg} accent={preset.swatch.accent} />
                          <span className="app-import-starter-text">
                            <span className="app-import-starter-name">{preset.label}</span>
                            <span className="app-import-starter-meta">{preset.meta}</span>
                          </span>
                        </button>
                      ))}
                    </div>
                  </section>

                  <section className="app-import-section" aria-label="Generate with AI">
                    <div className="app-import-airow">
                      <span className="app-import-label">Generate with any LLM</span>
                      <div className="app-import-aiactions">
                        <button
                          type="button"
                          className="app-import-pillbtn app-import-promptbtn"
                          onClick={copyAiPrompt}
                        >
                          <Icon name={promptCopied ? "check" : "copy"} size={13} />
                          {promptCopied ? "Prompt copied ✓" : "Copy AI Prompt"}
                        </button>
                        <button
                          type="button"
                          className="app-import-pillbtn"
                          title="Upload a .json DNA file"
                          aria-label="Upload DNA JSON"
                          onClick={() => dnaFileInputRef.current?.click()}
                        >
                          <Icon name="file" size={13} /> .json
                        </button>
                        <input
                          ref={dnaFileInputRef}
                          type="file"
                          accept=".json,application/json"
                          hidden
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            e.target.value = "";
                            void onDnaJsonFile(file);
                          }}
                        />
                      </div>
                    </div>

                    {dna && !editingDnaJson ? (
                      <div className="app-import-dnacard" aria-label="DNA preview">
                        <div className="app-import-dnacard-head">
                          <div className="app-import-dnacard-titlewrap">
                            <strong className="app-import-dnacard-name">
                              {dna.name || finalName}
                            </strong>
                            <span className="app-import-badge">
                              {dna.mode === "dark" ? "Dark" : "Light"}
                            </span>
                            <span className="app-import-badge app-import-badge-ok">
                              {reviewCoverage.present}/{reviewCoverage.expected} · {dnaCovPct}%
                            </span>
                          </div>
                          <div className="app-import-dnacard-actions">
                            <button
                              type="button"
                              className="app-import-minibtn"
                              onClick={() => {
                                setEditingDnaJson(true);
                                requestAnimationFrame(() => dnaTextareaRef.current?.focus());
                              }}
                            >
                              Edit JSON
                            </button>
                            <button
                              type="button"
                              className="app-import-minibtn"
                              onClick={clearDna}
                            >
                              Clear
                            </button>
                          </div>
                        </div>

                        <div className="app-import-palette" aria-label="Compiled palette">
                          {dnaSwatches.map((sw) => (
                            <div
                              key={sw.label}
                              className="app-import-swatchitem"
                              title={`${sw.label}: ${sw.color}`}
                            >
                              <span
                                className="app-import-swatchbox"
                                style={{ background: sw.color }}
                              />
                              <span className="app-import-swatchlabel">{sw.label}</span>
                            </div>
                          ))}
                        </div>

                        {(traitChips.length > 0 || fontLabel) && (
                          <div className="app-import-traits">
                            {traitChips.map((trait) => (
                              <span key={trait} className="app-import-trait">
                                {trait}
                              </span>
                            ))}
                            {fontLabel && (
                              <span className="app-import-trait app-import-trait-font">
                                {fontLabel}
                              </span>
                            )}
                          </div>
                        )}

                        {metaphor && (
                          <blockquote className="app-import-metaphor">{metaphor}</blockquote>
                        )}

                        <details className="app-import-compiled">
                          <summary className="app-import-compiled-summary">
                            <Icon
                              name="chevronRight"
                              size={13}
                              className="app-import-disclosureicon"
                            />
                            Inspect compiled CSS ({reviewCoverage.present} tokens)
                          </summary>
                          <pre className="app-import-compiled-code">
                            <code>{css}</code>
                          </pre>
                        </details>
                      </div>
                    ) : (
                      <div className="app-import-dnaeditor">
                        <textarea
                          ref={dnaTextareaRef}
                          className="tok-textarea app-import-textarea"
                          name="import-dna"
                          value={dnaDraft}
                          spellCheck={false}
                          aria-label="DNA JSON"
                          placeholder="Paste dsv-dna-v2 JSON from Claude / ChatGPT / Gemini…"
                          onChange={(e) => handleDnaTextChange(e.target.value)}
                        />
                        {dna && editingDnaJson && (
                          <div className="app-import-dnaeditor-bar">
                            <button
                              type="button"
                              className="app-import-minibtn"
                              onClick={() => setEditingDnaJson(false)}
                            >
                              Done editing
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </section>
                </Tabs.Content>

                <Tabs.Content value="css" className="app-import-tabpanel">
                  {renderCssEditor("Advanced: fill missing tokens manually")}
                </Tabs.Content>

                <Tabs.Content value="clone" className="app-import-tabpanel">
                  <section className="app-import-section" aria-label="Clone an existing system">
                    {systemRows.length === 0 ? (
                      <p className="app-import-empty-clone">No existing systems to clone yet.</p>
                    ) : (
                      <div className="app-import-clonelist">
                        {systemRows.map(({ system: s, visuals }) => {
                          const selected = target === s.slug;
                          return (
                            <button
                              key={s.slug}
                              type="button"
                              className={`app-import-clonecard${selected ? " is-selected" : ""}`}
                              aria-pressed={selected}
                              onClick={() => seedFromExisting(s.slug)}
                            >
                              <SwatchDot bg={visuals.bg} accent={visuals.accent} />
                              <span className="app-import-clone-info">
                                <span className="app-import-clone-name">{s.name}</span>
                                <span className="app-import-clone-meta">{visuals.summary}</span>
                              </span>
                              <span className="app-import-badge">
                                {visuals.isDark ? "Dark" : "Light"}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </section>
                </Tabs.Content>
              </div>
            </Tabs.Root>
          )}

          <footer className="app-import-sheet-foot">
            {!scopeSystem && (
              <div className="app-import-identityrow">
                {showNameField ? (
                  <>
                    <label className="app-import-namelabel" htmlFor="app-import-system-name">
                      System name
                    </label>
                    <input
                      id="app-import-system-name"
                      className="tok-input app-import-name"
                      value={name}
                      autoComplete="off"
                      placeholder="System name (Untitled)"
                      aria-label="System name"
                      onChange={(e) => {
                        setNameTouched(true);
                        setName(e.target.value);
                      }}
                    />
                  </>
                ) : (
                  <span className="app-import-targetnote">
                    {targetSystem ? (
                      <>
                        Merging into <b>{targetSystem.name}</b>
                      </>
                    ) : (
                      "Choose a system above to merge into"
                    )}
                  </span>
                )}
              </div>
            )}

            {error && (
              <p className="app-import-error" role="alert">
                {error}
              </p>
            )}

            {confirmDiscard && (
              <div className="app-import-collision" role="alert">
                <span>Discard this import? The buffer will be lost.</span>
                <button
                  type="button"
                  className="tok-btn tok-btn-danger"
                  onClick={() => {
                    setConfirmDiscard(false);
                    onOpenChange(false);
                  }}
                >
                  Discard
                </button>
                <button type="button" className="tok-btn" onClick={() => setConfirmDiscard(false)}>
                  Keep editing
                </button>
              </div>
            )}

            {collision ? (
              <div className="app-import-collision" role="alert">
                {confirmReplace ? (
                  <>
                    <span>
                      Replacing <b>{collision.existingName}</b> permanently overwrites it. This
                      cannot be undone.
                    </span>
                    <button
                      type="button"
                      className="tok-btn tok-btn-danger"
                      onClick={() => chooseCollision("replace")}
                    >
                      Replace permanently
                    </button>
                    <button
                      type="button"
                      className="tok-btn"
                      onClick={() => setConfirmReplace(false)}
                    >
                      Keep existing
                    </button>
                  </>
                ) : (
                  <>
                    <span>
                      <b>{collision.existingName}</b> already exists —{" "}
                      <code>{collision.slug}</code> is taken.
                    </span>
                    <button
                      type="button"
                      className="tok-btn"
                      onClick={() => chooseCollision("rename")}
                    >
                      Rename to “{renameSlug}”
                    </button>
                    {onMerge && (
                      <button
                        type="button"
                        className="tok-btn"
                        onClick={() => chooseCollision("merge")}
                      >
                        Merge into it
                      </button>
                    )}
                    {onReplace && (
                      <button
                        type="button"
                        className="tok-btn tok-btn-danger"
                        onClick={() => setConfirmReplace(true)}
                      >
                        Replace it
                      </button>
                    )}
                    <button
                      type="button"
                      className="tok-btn"
                      onClick={() => chooseCollision("cancel")}
                    >
                      Cancel
                    </button>
                  </>
                )}
              </div>
            ) : (
              !isEmpty && (
                <details className="app-import-review">
                  <summary className="app-import-reviewsummary">
                    <Icon name="chevronRight" size={14} className="app-import-disclosureicon" />
                    Review changes
                  </summary>
                  <div className="app-import-reviewbody">
                    <p className="app-import-compare">{compareLine}</p>
                    <p className="app-import-reviewcounts">
                      <span className={`app-import-diffstat${effect.added ? " is-added" : ""}`}>
                        Added <b>{effect.added}</b>
                      </span>
                      <span
                        className={`app-import-diffstat${effect.overridden ? " is-overridden" : ""}`}
                      >
                        Overridden <b>{effect.overridden}</b>
                      </span>
                      <span className="app-import-diffstat">
                        Unchanged <b>{effect.unchanged}</b>
                      </span>
                      <span className={`app-import-diffstat${effect.removed ? " is-removed" : ""}`}>
                        Removed <b>{effect.removed}</b>
                      </span>
                    </p>
                  </div>
                </details>
              )
            )}

            <div className="app-import-footbar">
              {scopeSystem && (
                <span className="app-import-targetnote">
                  Into <b>{scopeSystem.name}</b>
                </span>
              )}
              <div className="app-import-actions">
                <Dialog.Close className="tok-btn">Cancel</Dialog.Close>
                <button
                  type="button"
                  className="tok-btn tok-btn-primary"
                  disabled={effectiveMode === "clone" && !targetSystem}
                  onClick={save}
                >
                  {primaryLabel}
                </button>
              </div>
            </div>
          </footer>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
