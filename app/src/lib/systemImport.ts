import { REFERENCE } from "../../../src/core/schema.js";
import { parseTokens } from "../../../src/core/parse.js";
import { compileDnaToCss } from "../../../src/core/compiler.js";

/**
 * Import readers for the Add System flow (#116 / #124).
 *
 * The dialog's sources are all the same pipeline with a different reader: CSS
 * text, a `.css` file, a URL, our own JSON export, the clipboard. This module
 * owns the parts that are pure: detecting which of those a block of text is,
 * reading a JSON export back into `{name, css}`, and the two normalisations an
 * import needs before it can be scored against the schema — prefix stripping
 * and near-miss suggestions for names the schema does not have.
 *
 * Nothing here writes: the dialog keeps the CSS text as the single source of
 * truth and `buildSystem`/`mergeSystem` stay the only write pipeline.
 */

type ReferenceGroup = { id: string; label: string; tokens: string[] };

/** Every canonical schema name — the set Preview can actually read. */
const SCHEMA_NAMES: string[] = (REFERENCE as ReferenceGroup[]).flatMap((g) => g.tokens);
const SCHEMA_NAME_SET = new Set(SCHEMA_NAMES);
const V2_PROTECTED_ROOTS = [
  "raw", "bg", "fg", "accent", "danger", "success", "warning", "info",
  "border", "shadow", "backdrop", "focus", "font", "heading", "label",
  "text", "leading", "radius", "control", "space", "duration", "ease",
  "motion", "chart", "z", "btn", "card", "input", "nav", "tabs",
  "dialog", "popover", "tooltip", "badge", "table",
];
/** First hyphen segment of every schema name (`--bg-canvas` -> `bg`). Used to
    tell a real vendor prefix (`--ds-bg-canvas`) from a schema segment. */
const SCHEMA_SEGMENTS = new Set([
  ...V2_PROTECTED_ROOTS,
  ...SCHEMA_NAMES.map((n) => segments(n)[0]),
]);

export type ImportFormat = "css" | "system-json" | "dna-json" | "unknown";

export interface ImportedSystem {
  name: string;
  css: string;
  slug?: string;
  dna?: Record<string, unknown>;
}

/** What merging an incoming block into a target would do, by token name.
    `added` is a name the target does not have; `overridden` a name it has with
    a different value; `unchanged` a name it has with the same value. */
export interface MergePreview {
  added: number;
  overridden: number;
  unchanged: number;
}

/** Classify an incoming CSS block against a target's current tokens, the merge
    review the dialog shows before a merge. Mirrors `mergeSystem`'s last-write
    parser: duplicates collapse, so each name is counted once. */
export function mergePreview(existingCss: string, incomingCss: string): MergePreview {
  const base = new Map(
    (parseTokens(existingCss) as { name: string; value: string }[]).map((t) => [t.name, t.value]),
  );
  let added = 0;
  let overridden = 0;
  let unchanged = 0;
  for (const { name, value } of parseTokens(incomingCss) as { name: string; value: string }[]) {
    if (!base.has(name)) added++;
    else if (base.get(name) === value) unchanged++;
    else overridden++;
  }
  return { added, overridden, unchanged };
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function segments(name: string): string[] {
  return name.replace(/^--/, "").toLowerCase().split("-").filter(Boolean);
}

function isDnaJson(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const obj = value as Record<string, unknown>;
  if (obj.format === "dsv-dna-v2" || obj.format === "dsv-dna-v3") return true;
  return (
    !!obj.traits &&
    typeof obj.traits === "object" &&
    !!obj.seeds &&
    typeof obj.seeds === "object"
  );
}

/** Strip optional markdown code fences around pasted JSON. */
function unwrapJson(text: string): string {
  return text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
}

/** Parsed JSON, or null when the text is not JSON at all (a CSS block is not). */
function tryJson(text: string): unknown {
  const t = unwrapJson(text);
  if (!t.startsWith("{") && !t.startsWith("[")) return null;
  try {
    return JSON.parse(t) as unknown;
  } catch {
    return null;
  }
}

function hasCssField(value: unknown): boolean {
  return (
    !!value &&
    typeof value === "object" &&
    typeof (value as { css?: unknown }).css === "string" &&
    ((value as { css: string }).css as string).trim().length > 0
  );
}

/** Which source a pasted/dropped block is: a DNA JSON, a JSON system export,
    a CSS block with at least one `--token: value;` line, or neither. */
export function detectImportFormat(text: string): ImportFormat {
  const parsed = tryJson(text);
  if (parsed !== null) {
    if (isDnaJson(parsed)) return "dna-json";
    return hasCssField(parsed) ? "system-json" : "unknown";
  }
  return /--[\w-]+\s*:/.test(text) ? "css" : "unknown";
}

/** A JSON export or `dsv-dna-v2` JSON read back into `{ name, css, slug, dna? }`. */
export function readSystemJson(text: string): ImportedSystem {
  const parsed = tryJson(text);
  if (parsed === null) throw new Error("Not valid JSON");
  if (Array.isArray(parsed)) throw new Error("That JSON holds an array — import one system at a time");
  if (isDnaJson(parsed)) {
    const css = compileDnaToCss(parsed);
    const slug = typeof parsed.slug === "string" ? parsed.slug : undefined;
    const rawName = typeof parsed.name === "string" ? parsed.name.trim() : "";
    return { name: rawName || slug || "Untitled", css, slug, dna: parsed };
  }
  if (!hasCssField(parsed))
    throw new Error("That JSON has no `css` field or `dsv-dna-v2` DNA — export a system or paste DNA JSON");
  const obj = parsed as Record<string, unknown>;
  const slug = typeof obj.slug === "string" ? obj.slug : undefined;
  const rawName = typeof obj.name === "string" ? obj.name.trim() : "";
  const dna = obj.dna && typeof obj.dna === "object" && !Array.isArray(obj.dna)
    ? (obj.dna as Record<string, unknown>)
    : undefined;
  return { name: rawName || slug || "Untitled", css: obj.css as string, slug, ...(dna ? { dna } : {}) };
}

/** Vendor prefixes in the block that the schema does not know: the first
    hyphen segment of a token name, when it is not a schema segment and it
    appears on at least `minCount` tokens. `--ds-color-bg` yields `ds`. */
export function detectPrefixes(css: string, minCount = 2): string[] {
  const counts = new Map<string, number>();
  for (const token of parseTokens(css) as { name: string }[]) {
    const parts = segments(token.name);
    if (parts.length < 2) continue;
    const [first] = parts;
    if (!first || SCHEMA_SEGMENTS.has(first)) continue;
    counts.set(first, (counts.get(first) ?? 0) + 1);
  }
  return [...counts.entries()]
    .filter(([, n]) => n >= minCount)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([prefix]) => prefix);
}

/** Removes a vendor prefix from token names and from `var()` references to
    them, leaving values, comments and formatting alone. */
export function stripPrefix(css: string, prefix: string): string {
  const clean = prefix.replace(/^--/, "").replace(/-+$/, "");
  if (!clean || SCHEMA_SEGMENTS.has(clean.toLowerCase())) return css;
  // Boundary check: `--ds-` also occurs inside a longer name (`--foo--ds-x`),
  // and that name merely contains the prefix — rewriting it would corrupt it.
  // The prefix only starts a name or a `var()` reference, so the match must
  // not be preceded by a name character.
  return css.replace(new RegExp(`(^|[^A-Za-z0-9_-])--${escapeRe(clean)}-`, "g"), "$1--");
}

/** Abbreviations the same idea gets written with. Canonicalising both sides
    first is what lets `--color-background` find `--color-bg`: a prefix test
    alone cannot, because "background" does not start with "bg". British
    spellings canonicalise the same way, so `--colour-bg` finds `--color-bg`. */
const SEGMENT_ALIASES: Record<string, string> = {
  bg: "background",
  fg: "foreground",
  txt: "text",
  clr: "color",
  col: "color",
  colour: "color",
  grey: "gray",
  sz: "size",
  rad: "radius",
  brd: "border",
  sp: "space",
  spc: "space",
  wt: "weight",
  fw: "weight",
  fam: "family",
};

function canonicalSegment(seg: string): string {
  return SEGMENT_ALIASES[seg] ?? seg;
}

/** Two hyphen segments match when they are the same idea: equal after
    canonicalisation, or one a prefix of the other (`radius` / `radii`). */
function segmentsMatch(a: string, b: string): boolean {
  const ca = canonicalSegment(a);
  const cb = canonicalSegment(b);
  if (ca === cb) return true;
  const [short, long] = ca.length <= cb.length ? [ca, cb] : [cb, ca];
  return short.length >= 2 && long.startsWith(short);
}

/** 0..1 similarity between two token names, judged on hyphen segments so that
    `--color-background` scores high against `--color-bg` and low against
    `--color-surface`. Every segment of the shorter name matching is worth 0.8
    on its own, so `--bg` still finds `--color-bg`. */
export function nameSimilarity(a: string, b: string): number {
  const sa = segments(a);
  const sb = segments(b);
  if (!sa.length || !sb.length) return 0;
  const [short, long] = sa.length <= sb.length ? [sa, sb] : [sb, sa];
  const used = new Set<number>();
  let matched = 0;
  for (const seg of short) {
    const i = long.findIndex((l, idx) => !used.has(idx) && segmentsMatch(seg, l));
    if (i >= 0) {
      used.add(i);
      matched++;
    }
  }
  const ratio = matched / long.length;
  return matched === short.length ? Math.max(ratio, 0.8) : ratio;
}

/** Best schema name for a name the schema does not have, or null when nothing
    is close enough to be worth suggesting. Conservative on purpose: a wrong
    suggestion costs more than no suggestion. */
export function suggestSchemaName(name: string, threshold = 0.75): string | null {
  if (SCHEMA_NAME_SET.has(name)) return null;
  let best: { name: string; score: number } | null = null;
  for (const candidate of SCHEMA_NAMES) {
    const score = nameSimilarity(name, candidate);
    if (score < threshold) continue;
    if (best === null || score > best.score) best = { name: candidate, score };
  }
  return best?.name ?? null;
}

/** The block's names that the schema does not have, each with a suggestion. */
export function extraSuggestions(css: string): { name: string; suggest: string | null }[] {
  const names = [...new Set((parseTokens(css) as { name: string }[]).map((t) => t.name))];
  return names
    .filter((name) => !SCHEMA_NAME_SET.has(name))
    .sort()
    .map((name) => ({ name, suggest: suggestSchemaName(name) }));
}

/** True when the name is one Preview can read. */
export function isSchemaName(name: string): boolean {
  return SCHEMA_NAME_SET.has(name);
}
