import { useCallback, useEffect, useRef, useState } from "react";
import { buildSystem, mergeSystem, parseTokens } from "../../../src/core/parse.js";
import { compileDnaToCss } from "../../../src/core/compiler.js";
import { categorize } from "../../../src/core/taxonomy.js";
import { coverage } from "../../../src/core/schema.js";
import { readViewUrl } from "../lib/urlState.ts";

export interface Token {
  name: string;
  value: string;
}

/** Token category — mirrors src/core/taxonomy.js Category (id/kind drive
   the gallery renderer dispatch, so the type must carry them, not just
   label/tokens). */
export type TokenGroupKind =
  | "color"
  | "type"
  | "length"
  | "shadow"
  | "motion"
  | "number"
  | "component"
  | "raw";

export interface TokenGroup {
  id: string;
  label: string;
  kind: TokenGroupKind;
  tokens: Token[];
}

/** Where an imported system came from. Additive metadata: the bundled systems
    and hand-made ones have none, and `ensureGroups` carries it through the
    rebuild. It is what a later "refresh from source" diff needs. `importedAt`
    is set when the import is written. */
export interface SourceProvenance {
  kind: string;
  url?: string;
  filename?: string;
  importedAt: string;
}

/** A source before it is written — the dialog captures how the text arrived,
    the store stamps `importedAt` at save time. */
export type SourceDescriptor = Omit<SourceProvenance, "importedAt">;

export interface DesignSystemDna {
  format?: string;
  slug?: string;
  name?: string;
  mode?: "light" | "dark";
  thesis?: { metaphor?: string; [key: string]: unknown };
  traits?: Record<string, string>;
  seeds?: Record<string, unknown>;
  typography?: Record<string, string>;
  overrides?: {
    common?: Record<string, string>;
    all?: Record<string, string>;
    light?: Record<string, string>;
    dark?: Record<string, string>;
  };
  sector?: string;
  guidelines?: string[];
  forbid?: string[];
}

export interface DesignSystem {
  slug: string;
  name: string;
  css: string;
  groups: TokenGroup[];
  coverage?: { present: number; expected: number };
  themes?: { dark?: Token[] };
  dna?: DesignSystemDna;
  createdAt: string;
  updatedAt: string;
  source?: SourceProvenance;
}

/** `slug` with the first free `-2`, `-3`… suffix for the names in `taken`.
    The collision-resolution primitive behind addSystem's rename. */
export function nextFreeSlug(slug: string, taken: Iterable<string>): string {
  const used = new Set(taken);
  if (!used.has(slug)) return slug;
  let n = 2;
  while (used.has(`${slug}-${n}`)) n++;
  return `${slug}-${n}`;
}

export function coveragePercent(cov: DesignSystem["coverage"]): number | null {
  return cov?.expected ? Math.round((cov.present / cov.expected) * 100) : null;
}

const SYSTEMS_KEY = "dsv.app.systems.v2";
const ACTIVE_KEY = "dsv.app.active.v2";

/* Offline fallback only — first boot normally loads the bundled repo
   systems (see fetchBundled). Compiled deterministically from Hydrogen Swiss DNA. */
const SEED_DNA: DesignSystemDna = {
  format: "dsv-dna-v2",
  slug: "hydrogen-swiss",
  name: "Hydrogen Swiss",
  mode: "light",
  traits: {
    surface: "hard-offset",
    ctaStrategy: "accent",
    navStyle: "inverse",
    corners: "sharp",
    density: "comfortable",
    motion: "crisp",
    labelStyle: "mono-caps",
    displayStyle: "architectural",
    restraint: "surgical",
    containment: "bordered",
  },
  seeds: {
    neutral: { hue: 42, chroma: 0.015 },
    accent: "#D9381E",
    danger: "#A90E4C",
    info: "#1D56B8",
    success: "#1B7A43",
    warning: "#B56800",
  },
  typography: {
    heading: "'Newsreader', Georgia, serif",
    body: "'IBM Plex Sans', -apple-system, BlinkMacSystemFont, sans-serif",
    mono: "'IBM Plex Mono', ui-monospace, monospace",
  },
};

const SEED_CSS = compileDnaToCss(SEED_DNA);

function seed(): DesignSystem[] {
  return [{ ...(buildSystem({ name: "Hydrogen Swiss", slug: "hydrogen-swiss", css: SEED_CSS }) as DesignSystem), dna: SEED_DNA }];
}

/** Stored systems predate the id/kind type (or were hand-edited) — rebuild
   their groups from source CSS instead of rendering a dispatch with no key. */
function ensureGroups(sys: DesignSystem): DesignSystem {
  const groups = sys.groups;
  if (
    Array.isArray(groups) &&
    groups.length > 0 &&
    groups.every((g) => typeof g.id === "string" && typeof g.kind === "string")
  )
    return sys;
  try {
    return { ...sys, groups: categorize(parseTokens(sys.css ?? "")) as TokenGroup[] };
  } catch {
    return sys;
  }
}

function isPristineSeed(list: DesignSystem[]): boolean {
  if (list.length !== 1) return false;
  const [only] = list;
  return only.createdAt === only.updatedAt && only.css === seed()[0].css;
}

/** null = never saved in this browser (boot from the bundled index);
   [] = the user deleted everything, which must survive a reload. The
   legacy viewer's key is read once so its saved systems carry over. */
function readStored(): DesignSystem[] | null {
  try {
    const raw = localStorage.getItem(SYSTEMS_KEY);
    if (raw === null) return null;
    const arr: unknown = JSON.parse(raw);
    if (!Array.isArray(arr)) return null;
    if (isPristineSeed(arr as DesignSystem[])) return null;
    return (arr as DesignSystem[]).map(ensureGroups);
  } catch {
    return null;
  }
}

/** The reason a reachable host gave for a failed index response — the same
   status-line shape lib/cssImport.ts reports, so one failure reads the same
   wherever the app shows it. */
function fetchFailure(res: Response): string {
  return `${res.status} ${res.statusText}`.trim();
}

/** The repo's systems, served/emitted by the vite plugin in vite.config.ts.
   Unreachable (plain file://, stripped deploy) → the built-in seed, and the
   reason is carried back with it so Preview can report the failure instead of
   looking silently empty (issue #91). The seed fallback itself is unchanged:
   the gallery keeps rendering with fallback tokens. An index that answers 200
   but ships no systems is not a failure — it falls back without an error. */
async function fetchBundled(): Promise<{ list: DesignSystem[]; error: string | null }> {
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}systems/index.json`);
    if (res.ok) {
      const arr: unknown = await res.json();
      if (Array.isArray(arr) && arr.length > 0)
        return { list: (arr as DesignSystem[]).map(ensureGroups), error: null };
    } else {
      return { list: seed(), error: fetchFailure(res) };
    }
  } catch (e) {
    return { list: seed(), error: e instanceof Error ? e.message : String(e) };
  }
  return { list: seed(), error: null };
}

function readActive(list: DesignSystem[]): string {
  try {
    // A deep-linked ?sys= wins over the persisted choice (unknown slugs
    // fall through).
    const linked = readViewUrl().sys;
    if (linked && list.some((s) => s.slug === linked)) return linked;
    const saved = localStorage.getItem(ACTIVE_KEY);
    if (saved && list.some((s) => s.slug === saved)) return saved;
  } catch {
    /* ignore */
  }
  return list[0]?.slug ?? "";
}

/** localStorage-backed systems source, first booted from the bundled index. */
export function useSystems() {
  const [stored] = useState(readStored);
  const [systems, setSystems] = useState<DesignSystem[]>(() => stored ?? []);
  const [loading, setLoading] = useState(stored === null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeSlug, setActiveSlugState] = useState<string>(() => readActive(systems));
  // Retry re-runs the boot load through this same effect — bumping the attempt
  // re-attempts `fetchBundled`, not a page reload. `loading` is deliberately
  // not re-raised, so on failure the notice stays mounted and is not
  // re-announced; only a success swaps the fallback out.
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (stored !== null) return;
    let alive = true;
    fetchBundled().then(({ list, error }) => {
      if (!alive) return;
      setSystems(list);
      setActiveSlugState(readActive(list));
      setLoadError(error);
      setLoading(false);
    });
    return () => {
      alive = false;
    };
  }, [stored, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  const setActiveSlug = useCallback((slug: string) => {
    setActiveSlugState(slug);
    try {
      localStorage.setItem(ACTIVE_KEY, slug);
    } catch {
      /* ignore */
    }
  }, []);

  const active = systems.find((s) => s.slug === activeSlug) ?? systems[0] ?? null;

  const persist = useCallback((list: DesignSystem[]) => {
    try {
      localStorage.setItem(SYSTEMS_KEY, JSON.stringify(list));
    } catch {
      /* private mode / quota — run in-memory */
    }
  }, []);

  const persistTimerRef = useRef<number | null>(null);
  useEffect(() => {
    return () => {
      if (persistTimerRef.current !== null) {
        window.clearTimeout(persistTimerRef.current);
      }
    };
  }, []);

  const persistDebounced = useCallback(
    (list: DesignSystem[], saveNow = false) => {
      if (persistTimerRef.current !== null) {
        window.clearTimeout(persistTimerRef.current);
        persistTimerRef.current = null;
      }
      if (saveNow) {
        persist(list);
      } else {
        persistTimerRef.current = window.setTimeout(() => {
          persistTimerRef.current = null;
          persist(list);
        }, 200);
      }
    },
    [persist],
  );

  /** Every mutation rebuilds through buildSystem/mergeSystem (groups +
     coverage + warnings stay derived, never hand-edited) and persists. */
  /** A colliding slug is renamed (`-2`, `-3`…) rather than thrown: importing
      a name that already exists is a normal choice, not an error (issue #125).
      The dialog offers merge/replace instead; this is the rename fallback. */
  const addSystem = useCallback(
    (
      name: string,
      css: string,
      source?: SourceProvenance,
      dna?: DesignSystemDna,
    ): DesignSystem => {
      const built = buildSystem({ name, css }) as DesignSystem;
      const slug = nextFreeSlug(built.slug, systems.map((s) => s.slug));
      const system: DesignSystem = slug === built.slug ? built : { ...built, slug };
      if (source) system.source = source;
      if (dna) system.dna = dna;
      const next = [...systems, system];
      setSystems(next);
      persist(next);
      setActiveSlug(system.slug);
      return system;
    },
    [systems, persist, setActiveSlug],
  );

  const mergeCss = useCallback(
    (slug: string, css: string, source?: SourceProvenance): DesignSystem => {
      const existing = systems.find((s) => s.slug === slug);
      if (!existing) throw new Error("system to merge not found");
      const merged = mergeSystem(existing, css) as DesignSystem;
      if (source) merged.source = source;
      const next = systems.map((s) => (s.slug === slug ? merged : s));
      setSystems(next);
      persist(next);
      return merged;
    },
    [systems, persist],
  );

  /** Overwrite an existing system in place — the collision "replace" choice.
      Keeps its slug and createdAt; the tokens are rebuilt from `css`. */
  const replaceSystem = useCallback(
    (
      slug: string,
      name: string,
      css: string,
      source?: SourceProvenance,
      dna?: DesignSystemDna,
    ): DesignSystem => {
      const existing = systems.find((s) => s.slug === slug);
      if (!existing) throw new Error("system to replace not found");
      const built = buildSystem({ name, css }) as DesignSystem;
      const system: DesignSystem = {
        ...built,
        slug,
        createdAt: existing.createdAt,
        updatedAt: new Date().toISOString(),
      };
      if (source) system.source = source;
      if (dna) system.dna = dna;
      const next = systems.map((s) => (s.slug === slug ? system : s));
      setSystems(next);
      persist(next);
      setActiveSlug(slug);
      return system;
    },
    [systems, persist, setActiveSlug],
  );

  /** Live DNA Studio mutation: compiles `nextDna` immediately into CSS and
      updates React state at 60fps; localStorage persistence is debounced
      (200ms) unless `saveNow` is true. */
  const updateSystemDna = useCallback(
    (slug: string, nextDna: DesignSystemDna, opts?: { saveNow?: boolean }): void => {
      const css = compileDnaToCss(nextDna);
      setSystems((cur) => {
        let changed = false;
        const next = cur.map((existing) => {
          if (existing.slug !== slug) return existing;
          changed = true;
          const built = buildSystem({
            name: existing.name,
            slug,
            css,
            createdAt: existing.createdAt,
          }) as DesignSystem;
          const updated: DesignSystem = {
            ...built,
            dna: nextDna,
            updatedAt: new Date().toISOString(),
          };
          if (existing.source) updated.source = existing.source;
          return updated;
        });
        if (changed) persistDebounced(next, opts?.saveNow);
        return changed ? next : cur;
      });
    },
    [persistDebounced],
  );

  /** Rename a system in place — the name changes, the slug is unchanged so
      deep links keep working. An empty name cannot be saved: a blank rename
      is a no-op returning the untouched system. */
  const renameSystem = useCallback(
    (slug: string, name: string): DesignSystem => {
      const existing = systems.find((s) => s.slug === slug);
      if (!existing) throw new Error("system to rename not found");
      const trimmed = name.trim();
      if (!trimmed || trimmed === existing.name) return existing;
      const system: DesignSystem = {
        ...existing,
        name: trimmed,
        updatedAt: new Date().toISOString(),
      };
      const next = systems.map((s) => (s.slug === slug ? system : s));
      setSystems(next);
      persist(next);
      return system;
    },
    [systems, persist],
  );

  /** Duplicate a system through the addSystem path: "<name> copy" with the
      same CSS (and provenance), a free slug picked by nextFreeSlug, made
      active. */
  const duplicateSystem = useCallback(
    (slug: string): DesignSystem => {
      const existing = systems.find((s) => s.slug === slug);
      if (!existing) throw new Error("system to duplicate not found");
      return addSystem(`${existing.name} copy`, existing.css, existing.source, existing.dna);
    },
    [systems, addSystem],
  );

  /** Single-token write — the inline editor's path. One bare line,
     last-write-wins, same merge pipeline as a pasted block. */
  const patchToken = useCallback(
    (slug: string, name: string, value: string): DesignSystem =>
      mergeCss(slug, `${name}: ${value};`),
    [mergeCss],
  );

  const removeSystem = useCallback(
    (slug: string) => {
      const next = systems.filter((s) => s.slug !== slug);
      setSystems(next);
      persist(next);
      if (active?.slug === slug) setActiveSlug(next[0]?.slug ?? "");
    },
    [systems, persist, active, setActiveSlug],
  );

  return {
    systems,
    loading,
    error: loadError,
    active,
    activeSlug: active?.slug ?? "",
    retry,
    setActiveSlug,
    addSystem,
    mergeCss,
    replaceSystem,
    updateSystemDna,
    renameSystem,
    duplicateSystem,
    patchToken,
    removeSystem,
  };
}

/** Per-system token values from ONE place: `css` first, then `groups` over
   the top token-by-token (groups win — the value App actually applies).
   Reading `css` keeps a token authored only there visible; overlaying
   `groups` keeps a divergence resolving to the applied value. Every reader
   (Tokens rows, coverage, Compare columns, the diff) goes through this so
   they cannot disagree. Call sites that need memoisation hold it per system
   (a useMemo, or the coverage LRU); the store never mutates a system in
   place. */
export function systemTokenMap(system: DesignSystem | null | undefined): Map<string, string> {
  const values = new Map<string, string>();
  if (!system) return values;
  try {
    for (const t of parseTokens(system.css ?? "") as Token[]) values.set(t.name, t.value);
  } catch {
    /* unparsable css — groups still contribute below */
  }
  for (const group of system.groups ?? []) {
    for (const t of group.tokens) values.set(t.name, t.value);
  }
  return values;
}

/** Coverage is recomputed from the system's tokens (css + groups), never read
   from the stored snapshot: those go stale when the schema grows and report
   bogus numbers. Keyed by slug + the whole CSS text + a groups fingerprint, so
   *any* change to either source misses and a stale entry is never served.
   Building the key per call is acceptable because the only hot caller,
   SystemSwitcher, memoizes its slug→pct map on the systems list, so this is
   reached only when that list changes, not on every keystroke render. */
export const PCT_CACHE_MAX = 200;
/** Bounded LRU (insertion order, re-inserted on hit). One overflow evicts
   the coldest entry instead of `clear()`ing every warm system at once. */
const pctCache = new Map<string, number | null>();

function pctCacheKey(system: DesignSystem): string {
  let groups = "";
  for (const g of system.groups ?? []) {
    groups += `${g.id}\u0001`;
    for (const t of g.tokens) groups += `${t.name}\u0002${t.value}\u0003`;
  }
  return `${system.slug}\u0000${system.css ?? ""}\u0000${groups}`;
}

function pctCacheGet(key: string): number | null | undefined {
  if (!pctCache.has(key)) return undefined;
  const value = pctCache.get(key) as number | null;
  pctCache.delete(key);
  pctCache.set(key, value);
  return value;
}

function pctCacheSet(key: string, value: number | null): void {
  if (pctCache.has(key)) pctCache.delete(key);
  pctCache.set(key, value);
  while (pctCache.size > PCT_CACHE_MAX) {
    const oldest = pctCache.keys().next().value as string | undefined;
    if (oldest === undefined) break;
    pctCache.delete(oldest);
  }
}

export function systemCoveragePercent(system: DesignSystem | null | undefined): number | null {
  if (!system) return null;
  const key = pctCacheKey(system);
  const hit = pctCacheGet(key);
  if (hit !== undefined) return hit;
  let pct: number | null = null;
  try {
    const names = [...systemTokenMap(system).keys()];
    pct = coveragePercent(coverage(names) as DesignSystem["coverage"]);
  } catch {
    /* unparsable — no badge */
  }
  pctCacheSet(key, pct);
  return pct;
}

/** Flat token list for a system — the base values, resolved through the same
   map as every other reader. A stored `themes.dark` block is never read: dark
   mode is retired and every panel shows light. */
export function resolveSystemTokens(system: DesignSystem | null): Token[] {
  return [...systemTokenMap(system).entries()].map(([name, value]) => ({ name, value }));
}
