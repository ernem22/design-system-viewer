import { categorize } from "../../../src/core/taxonomy.js";
import { parseTokens } from "../../../src/core/parse.js";
import {
  buildSystemAgentPrompt,
  extractSeedDnaFromSystem,
  normalizeRuleList,
  resolveTokenMap,
} from "../../../src/core/compiler.js";
import { CONTRAST_CONTRACT, evaluateContract, parseColorRgba } from "../../../src/core/contrast.js";
import type { DesignSystem, DesignSystemDna, Token, TokenGroup } from "../systems/store.ts";

/* Multi-format export engine (M3). Every generator is pure and deterministic:
   the same system always yields byte-identical output, with no timestamps and
   no `source` provenance. Each one works for DNA-compiled systems and for raw
   CSS imports (`sys.dna === undefined`), and only ever references tokens the
   system actually defines, so a sparse custom system never gets a dangling
   `var()`. */

export interface ExportOptions {
  /** Emit the stored `.dark` theme when the system has one. Default true. */
  includeDark?: boolean;
}

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

/** Non-empty token groups, categorized from CSS when the system stores none. */
function exportGroups(sys: DesignSystem): TokenGroup[] {
  const groups: TokenGroup[] = sys.groups?.length
    ? sys.groups
    : (categorize(parseTokens(sys.css ?? "")) as TokenGroup[]);
  return groups.filter((g) => g.tokens?.length);
}

function darkTokens(sys: DesignSystem, opts?: ExportOptions): Token[] {
  if (opts?.includeDark === false) return [];
  return sys.themes?.dark ?? [];
}

/** Light token map in group order; the first definition of a name wins. */
function lightMap(groups: TokenGroup[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const g of groups) for (const t of g.tokens) if (!map.has(t.name)) map.set(t.name, t.value);
  return map;
}

const VAR_REF = /var\(\s*(--[A-Za-z0-9_-]+)\s*(,[^)]*)?\)/g;

/** True when every `var(--x)` in `value` names a token in `names`. */
function refsExist(value: string, names: Set<string>): boolean {
  for (const m of value.matchAll(VAR_REF)) if (!names.has(m[1])) return false;
  return true;
}

function rootBlock(selector: string, groups: TokenGroup[]): string {
  const blocks = groups.map(
    (g) => `  /* ${g.label} */\n` + g.tokens.map((t) => `  ${t.name}: ${t.value};`).join("\n"),
  );
  return `${selector} {\n${blocks.join("\n\n")}\n}\n`;
}

function flatBlock(selector: string, tokens: Token[]): string {
  return `${selector} {\n${tokens.map((t) => `  ${t.name}: ${t.value};`).join("\n")}\n}\n`;
}

/** `:root` plus the stored `.dark` theme (when included). The plain CSS tab. */
export function systemToThemedCss(sys: DesignSystem, opts?: ExportOptions): string {
  const groups = exportGroups(sys);
  const dark = darkTokens(sys, opts);
  let css = `/* ${sys.name} — ${sys.slug} */\n${rootBlock(":root", groups)}`;
  if (dark.length) css += `\n${flatBlock(".dark", dark)}`;
  return css;
}

// ---------------------------------------------------------------------------
// A. Tailwind CSS v4
// ---------------------------------------------------------------------------

const STATUS = ["danger", "success", "warning", "info"] as const;

const TAILWIND_THEME: { label: string; map: [string, string][] }[] = [
  {
    label: "Surfaces",
    map: [
      ["--color-canvas", "--bg-canvas"],
      ["--color-surface", "--bg-surface"],
      ["--color-subtle", "--bg-subtle"],
      ["--color-sunken", "--bg-sunken"],
      ["--color-inverse", "--bg-inverse"],
    ],
  },
  {
    label: "Foreground",
    map: [
      ["--color-fg", "--fg-default"],
      ["--color-fg-muted", "--fg-muted"],
      ["--color-fg-subtle", "--fg-subtle"],
      ["--color-fg-inverse", "--fg-inverse"],
      ["--color-fg-inverse-muted", "--fg-inverse-muted"],
      ["--color-link", "--fg-link"],
    ],
  },
  {
    label: "Accent",
    map: [
      ["--color-accent", "--accent-solid"],
      ["--color-accent-hover", "--accent-solid-hover"],
      ["--color-accent-subtle", "--accent-subtle"],
      ["--color-accent-fg", "--accent-on-solid"],
      ["--color-accent-text", "--accent-text"],
    ],
  },
  {
    label: "Borders",
    map: [
      ["--color-border", "--border-default"],
      ["--color-border-subtle", "--border-subtle"],
      ["--color-border-strong", "--border-strong"],
      ["--color-border-inverse", "--border-inverse"],
    ],
  },
  {
    label: "Status",
    map: STATUS.flatMap((s): [string, string][] => [
      [`--color-${s}`, `--${s}-solid`],
      [`--color-${s}-surface`, `--${s}-surface`],
      [`--color-${s}-border`, `--${s}-border`],
      [`--color-${s}-text`, `--${s}-text`],
      [`--color-${s}-fg`, `--${s}-on-solid`],
    ]),
  },
  {
    label: "Fonts",
    map: [
      ["--font-heading", "--font-heading"],
      ["--font-sans", "--font-body"],
      ["--font-mono", "--font-mono"],
    ],
  },
  {
    label: "Radii",
    map: [
      ["--radius-control", "--radius-control"],
      ["--radius-surface", "--radius-surface"],
      ["--radius-overlay", "--radius-overlay"],
      ["--radius-badge", "--radius-badge"],
    ],
  },
  {
    label: "Type scale (display/heading are fluid clamp())",
    map: [
      ["--text-display", "--display-size"],
      ["--text-heading", "--heading-size"],
      ...["xs", "sm", "base", "lg", "xl", "2xl", "3xl"].map((k): [string, string] => [`--text-${k}`, `--text-${k}`]),
    ],
  },
  {
    label: "Shadows",
    map: [
      ["--shadow-control", "--shadow-control"],
      ["--shadow-surface", "--shadow-surface"],
      ["--shadow-popover", "--shadow-popover"],
      ["--shadow-modal", "--shadow-modal"],
    ],
  },
];

/** Tailwind CSS v4 entry file: the system's tokens plus an `@theme inline`
    bridge that binds utilities (`bg-canvas`, `text-fg-muted`, `rounded-control`,
    `text-display`…) straight to the semantic tokens. */
export function systemToTailwindV4(sys: DesignSystem, opts?: ExportOptions): string {
  const groups = exportGroups(sys);
  const names = new Set(lightMap(groups).keys());
  const dark = darkTokens(sys, opts);
  const parts = [
    `/* ${sys.name} — ${sys.slug} · Tailwind CSS v4 */\n@import "tailwindcss";\n`,
    rootBlock(":root", groups),
  ];
  if (dark.length) parts.push(flatBlock(".dark", dark));
  const theme = TAILWIND_THEME.map(({ label, map }) => {
    const lines = map.filter(([, target]) => names.has(target)).map(([k, target]) => `  ${k}: var(${target});`);
    return lines.length ? `  /* ${label} */\n${lines.join("\n")}` : "";
  }).filter(Boolean);
  if (theme.length) parts.push(`@theme inline {\n${theme.join("\n\n")}\n}\n`);
  return parts.join("\n");
}

// ---------------------------------------------------------------------------
// B. shadcn/ui trait CSS
// ---------------------------------------------------------------------------

const SHADCN_BRIDGE: [string, string][] = [
  ["--background", "--bg-canvas"],
  ["--foreground", "--fg-default"],
  ["--card", "--card-bg"],
  ["--card-foreground", "--card-fg"],
  ["--popover", "--popover-bg"],
  ["--popover-foreground", "--popover-fg"],
  ["--primary", "--btn-primary-bg"],
  ["--primary-foreground", "--btn-primary-fg"],
  ["--secondary", "--btn-secondary-bg"],
  ["--secondary-foreground", "--btn-secondary-fg"],
  ["--muted", "--bg-subtle"],
  ["--muted-foreground", "--fg-muted"],
  ["--accent", "--accent-subtle"],
  ["--accent-foreground", "--accent-text"],
  ["--destructive", "--danger-solid"],
  ["--destructive-foreground", "--danger-on-solid"],
  ["--border", "--border-default"],
  ["--input", "--input-border"],
  ["--ring", "--border-focus"],
  ["--radius", "--radius-surface"],
];

type Decl = [prop: string, ...candidates: string[]];

const TRANSITION =
  "background-color var(--duration-fast) var(--ease-default), border-color var(--duration-fast) var(--ease-default), color var(--duration-fast) var(--ease-default), box-shadow var(--duration-fast) var(--ease-default), transform var(--duration-fast) var(--ease-default)";

const FIELD = '[data-slot="input"],\n[data-slot="textarea"],\n[data-slot="select-trigger"]';
const withState = (sel: string, state: string) =>
  sel
    .split(",\n")
    .map((s) => s + state)
    .join(",\n");

const SHADCN_RULES: { selector: string; decls: Decl[] }[] = [
  {
    selector: '[data-slot="card"]',
    decls: [
      ["background", "var(--card-bg)"],
      ["color", "var(--card-fg)"],
      ["border", "var(--card-border-width) solid var(--card-border)", "var(--border-width) solid var(--card-border)"],
      ["border-radius", "var(--card-radius)", "var(--radius-surface)"],
      ["box-shadow", "var(--card-shadow)", "var(--shadow-surface)"],
      ["backdrop-filter", "var(--card-backdrop)", "var(--backdrop-surface)"],
      ["padding", "var(--card-padding)", "var(--space-card)"],
    ],
  },
  {
    selector: '[data-slot="button"]',
    decls: [
      ["border-radius", "var(--btn-radius)", "var(--radius-control)"],
      ["font-family", "var(--btn-font)", "var(--font-body)"],
      ["font-weight", "var(--btn-weight)"],
      ["transition", TRANSITION],
    ],
  },
  { selector: '[data-slot="button"]:active', decls: [["transform", "var(--motion-press-transform)"]] },
  {
    selector: FIELD,
    decls: [
      ["background", "var(--input-bg)"],
      ["color", "var(--input-fg)"],
      ["border-width", "var(--border-width)"],
      ["border-color", "var(--input-border)"],
      ["border-radius", "var(--input-radius)", "var(--radius-control)"],
      ["transition", "border-color var(--duration-fast) var(--ease-default), box-shadow var(--duration-fast) var(--ease-default)"],
    ],
  },
  {
    selector: withState(FIELD, ":hover"),
    decls: [
      ["background", "var(--input-bg-hover)"],
      ["border-color", "var(--input-border-hover)"],
    ],
  },
  {
    selector: withState(FIELD, ":focus-visible"),
    decls: [
      ["outline", "none"],
      ["border-color", "var(--input-border-focus)"],
      ["box-shadow", "var(--focus-ring)"],
    ],
  },
  {
    selector: '[data-slot="input"]::placeholder,\n[data-slot="textarea"]::placeholder',
    decls: [["color", "var(--input-placeholder)"]],
  },
  {
    selector: '[data-slot="badge"]',
    decls: [
      ["border-radius", "var(--badge-radius)", "var(--radius-badge)"],
      ["border-color", "var(--badge-border)"],
      ["font-family", "var(--badge-font)", "var(--label-font)"],
      ["text-transform", "var(--label-transform)"],
      ["letter-spacing", "var(--label-tracking)"],
    ],
  },
  {
    selector: '[data-slot="dialog-overlay"]',
    decls: [
      ["background", "var(--dialog-scrim)", "var(--bg-scrim)"],
      ["backdrop-filter", "var(--dialog-backdrop)", "var(--backdrop-overlay)"],
    ],
  },
  {
    selector: '[data-slot="dialog-content"]',
    decls: [
      ["background", "var(--dialog-bg)"],
      ["color", "var(--dialog-fg)"],
      ["border", "var(--border-width) solid var(--dialog-border)"],
      ["border-radius", "var(--dialog-radius)", "var(--radius-overlay)"],
      ["box-shadow", "var(--dialog-shadow)", "var(--shadow-modal)"],
      ["padding", "var(--dialog-padding)", "var(--space-dialog)"],
    ],
  },
  {
    selector: '[data-slot="popover-content"]',
    decls: [
      ["background", "var(--popover-bg)"],
      ["color", "var(--popover-fg)"],
      ["border", "var(--border-width) solid var(--popover-border)"],
      ["border-radius", "var(--popover-radius)", "var(--radius-overlay)"],
      ["box-shadow", "var(--popover-shadow)", "var(--shadow-popover)"],
      ["backdrop-filter", "var(--popover-backdrop)", "var(--backdrop-surface)"],
    ],
  },
  {
    selector: '[data-slot="tabs-list"]',
    decls: [
      ["background", "var(--tabs-list-bg)"],
      ["border", "var(--border-width) solid var(--tabs-list-border)"],
      ["border-radius", "var(--radius-control)"],
    ],
  },
  {
    selector: '[data-slot="tabs-trigger"]',
    decls: [
      ["color", "var(--tabs-trigger-fg)"],
      ["border-radius", "var(--radius-control)"],
      ["font-family", "var(--label-font)"],
    ],
  },
  {
    selector: '[data-slot="tabs-trigger"][data-state="active"]',
    decls: [
      ["background", "var(--tabs-trigger-active-bg)"],
      ["color", "var(--tabs-trigger-active-fg)"],
    ],
  },
];

const OPTICAL_RULES: { selector: string; decls: Decl[] }[] = [
  {
    selector: ".dsv-inverse-card",
    decls: [
      ["background", "var(--bg-inverse)"],
      ["color", "var(--fg-inverse)"],
      ["border", "var(--border-width) solid var(--border-inverse)"],
      ["border-radius", "var(--card-radius)", "var(--radius-surface)"],
    ],
  },
  { selector: ".dsv-inverse-card .dsv-muted", decls: [["color", "var(--fg-inverse-muted)"]] },
  { selector: ".dsv-heading-two-tone > span", decls: [["color", "var(--fg-muted)"]] },
];

function renderRules(rules: { selector: string; decls: Decl[] }[], names: Set<string>, indent = ""): string[] {
  const out: string[] = [];
  for (const { selector, decls } of rules) {
    const lines: string[] = [];
    for (const [prop, ...candidates] of decls) {
      const value = candidates.find((c) => refsExist(c, names));
      if (value) lines.push(`${indent}  ${prop}: ${value};`);
    }
    if (lines.length) {
      const sel = selector
        .split("\n")
        .map((s) => indent + s)
        .join("\n");
      out.push(`${sel} {\n${lines.join("\n")}\n${indent}}`);
    }
  }
  return out;
}

/** Marker separating the system's own tokens from the generated shadcn bridge. */
export const SHADCN_BRIDGE_MARKER = "/* ── shadcn/ui bridge & traits ── */";

/** Single drop-in CSS file for a shadcn/ui + Radix project: the system's
    tokens, the standard shadcn variable bridge and `[data-slot]` trait rules
    that carry the material character (radius, borders, shadows, motion). */
export function systemToShadcnTraitCss(sys: DesignSystem, opts?: ExportOptions): string {
  const groups = exportGroups(sys);
  const names = new Set(lightMap(groups).keys());
  const dark = darkTokens(sys, opts);
  const parts = [`/* ${sys.name} — ${sys.slug} · shadcn/ui traits */\n`, rootBlock(":root", groups)];
  if (dark.length) parts.push(flatBlock(".dark", dark));
  parts.push(SHADCN_BRIDGE_MARKER + "\n");

  const bridge = SHADCN_BRIDGE.filter(([, target]) => names.has(target)).map(
    ([k, target]) => `  ${k}: var(${target});`,
  );
  if (bridge.length) {
    // Repeated under .dark so a nested `.dark` subtree re-resolves the bridge
    // against its own semantic values instead of inheriting light ones.
    parts.push(`:root {\n${bridge.join("\n")}\n}\n`);
    if (dark.length) parts.push(`.dark {\n${bridge.join("\n")}\n}\n`);
  }

  const rules = renderRules(SHADCN_RULES, names);
  if (rules.length) parts.push(rules.join("\n\n") + "\n");

  const reduced = renderRules(
    [
      { selector: '[data-slot="button"]', decls: [["transition", "none"]] },
      { selector: '[data-slot="button"]:active', decls: [["transform", "none"]] },
    ],
    names,
    "  ",
  );
  parts.push(`@media (prefers-reduced-motion: reduce) {\n${reduced.join("\n")}\n}\n`);

  const optical = renderRules(OPTICAL_RULES, names);
  if (optical.length) parts.push(`/* Optical helpers */\n${optical.join("\n\n")}\n`);
  return parts.join("\n");
}

// ---------------------------------------------------------------------------
// C. DESIGN.md
// ---------------------------------------------------------------------------

const DESIGN_SECTIONS: { title: string; match: (n: string) => boolean }[] = [
  {
    title: "Surface & Inverse",
    match: (n) => n.startsWith("--bg-"),
  },
  {
    title: "Foreground & Accent",
    match: (n) =>
      n.startsWith("--fg-") ||
      n.startsWith("--accent-") ||
      STATUS.some((s) => n.startsWith(`--${s}-`)),
  },
  {
    title: "Borders & Elevation",
    match: (n) =>
      n.startsWith("--border-") || n.startsWith("--shadow-") || n.startsWith("--backdrop-") || n === "--focus-ring",
  },
  {
    title: "Typography",
    match: (n) =>
      /^--(font|display|heading|label|text|leading)-/.test(n) || n === "--measure-prose",
  },
  {
    title: "Geometry & Motion",
    match: (n) => /^--(radius|space|control-h|control-px|duration|ease|motion|z)-/.test(n),
  },
];

const mdCell = (v: string | undefined) => (v ? "`" + v.replace(/\|/g, "\\|").replace(/`/g, "'") + "`" : "—");

function contractRows(resolved: Map<string, string>) {
  return evaluateContract(resolved).map((r) => {
    const rule = CONTRAST_CONTRACT.find((c) => c.fg === r.fg && c.bg === r.bg);
    return { ...r, label: rule?.label ?? `${r.fg} on ${r.bg}` };
  });
}

/** `DESIGN.md` constitution for coding agents (Claude Code, Cursor, Codex):
    orientation, token contract, resolved token tables, contrast proof and the
    system's own craft rules. Deterministic; never carries `source`. */
export function systemToDesignMd(sys: DesignSystem): string {
  const groups = exportGroups(sys);
  const light = lightMap(groups);
  const dark = sys.themes?.dark ?? [];
  const hasDark = dark.length > 0;
  const lightResolved = resolveTokenMap(light) as Map<string, string>;
  const darkResolved = hasDark
    ? (resolveTokenMap(new Map([...light, ...dark.map((t): [string, string] => [t.name, t.value])])) as Map<string, string>)
    : null;
  // Real dna wins for the open-ended fields; the seed only fills the character.
  const own: DesignSystemDna | undefined = sys.dna;
  const seed = extractSeedDnaFromSystem(sys) as DesignSystemDna;

  const L: string[] = [];
  L.push(`# DESIGN.md — ${sys.name}`, "");
  L.push(
    "> Design constitution for coding agents. Build every screen in this project with the tokens below; do not invent values.",
    "",
  );

  L.push("## Identity & Orientation", "");
  L.push(`- **System:** ${sys.name}`);
  L.push(`- **Slug:** \`${sys.slug}\``);
  L.push(
    `- **Mode:** ${seed.mode === "dark" ? "dark-first" : "light"}${hasDark ? " (with `.dark` class variant)" : seed.mode === "dark" ? "" : " (no dark variant)"}`,
  );
  const sector = typeof own?.sector === "string" ? own.sector.trim() : "";
  if (sector) L.push(`- **Sector:** ${sector}`);
  if (!own) L.push("- **Source:** imported CSS (character below is inferred from the resolved tokens)");
  const thesis = own?.thesis ?? {};
  const thesisKeys = ["metaphor", "surface", "palette", "type"].filter(
    (k) => typeof thesis[k] === "string" && (thesis[k] as string).trim(),
  );
  if (thesisKeys.length) {
    L.push("", "### Thesis", "");
    for (const k of thesisKeys) L.push(`- **${k}:** ${(thesis[k] as string).trim()}`);
  }
  const traits = seed.traits ?? {};
  const traitKeys = Object.keys(traits);
  if (traitKeys.length) {
    L.push("", "### Character", "");
    for (const k of traitKeys) L.push(`- ${k}: \`${traits[k]}\``);
  }
  L.push("");

  L.push("## Token Usage Contract", "");
  L.push("Load the exported CSS once at the app root, then follow these rules:", "");
  const brief = buildSystemAgentPrompt(null, sys).split("\n");
  const rulesAt = brief.indexOf("## Rules");
  L.push(...brief.slice(rulesAt + 1).filter((l) => l.startsWith("- ")));
  L.push("");

  L.push("## Resolved Tokens", "");
  L.push(
    hasDark
      ? "Values are fully resolved (aliases followed). The `.dark` column shows the dark-mode value."
      : "Values are fully resolved (aliases followed).",
    "",
  );
  const used = new Set<string>();
  const header = hasDark ? "| Token | :root | .dark |\n| --- | --- | --- |" : "| Token | :root |\n| --- | --- |";
  const row = (n: string) =>
    hasDark
      ? `| \`${n}\` | ${mdCell(lightResolved.get(n))} | ${mdCell(darkResolved!.get(n))} |`
      : `| \`${n}\` | ${mdCell(lightResolved.get(n))} |`;
  for (const { title, match } of DESIGN_SECTIONS) {
    const names = [...light.keys()].filter((n) => !used.has(n) && match(n));
    names.forEach((n) => used.add(n));
    L.push(`### ${title}`, "");
    if (names.length) L.push(header, ...names.map(row));
    else L.push("_No tokens in this category._");
    L.push("");
  }
  const other = [...light.keys()].filter((n) => !used.has(n) && !n.startsWith("--raw-"));
  if (other.length) L.push("### Other Tokens", "", header, ...other.map(row), "");

  L.push("## Contrast Contract", "");
  const modes: [string, Map<string, string>][] = [[":root", lightResolved]];
  if (darkResolved) modes.push([".dark", darkResolved]);
  const contrast = modes.flatMap(([mode, map]) => contractRows(map).map((r) => ({ ...r, mode })));
  if (contrast.length) {
    L.push("WCAG 2.x ratio and APCA |Lc| for each locked pair (targets: WCAG ≥ 4.5 and the listed |Lc|).", "");
    L.push("| Pair | Mode | Foreground | Background | WCAG | APCA \\|Lc\\| | Status |");
    L.push("| --- | --- | --- | --- | --- | --- | --- |");
    for (const r of contrast) {
      L.push(
        `| ${r.label} | \`${r.mode}\` | \`${r.fg}\` | \`${r.bg}\` | ${(r.wcag ?? 0).toFixed(2)}:1 | ${(r.lc ?? 0).toFixed(1)} (≥ ${r.minLc}) | ${r.pass ? "pass" : "FAIL"} |`,
      );
    }
  } else {
    L.push("_No contract pairs could be evaluated (missing or non-sRGB colours)._");
  }
  L.push("");

  const guidelines = normalizeRuleList(own?.guidelines);
  if (guidelines.length) L.push("## Craft Guidelines", "", ...guidelines.map((r) => `- ${r}`), "");
  const forbid = normalizeRuleList(own?.forbid);
  if (forbid.length) L.push("## Avoid / Forbid", "", ...forbid.map((r) => `- ${r}`), "");

  return L.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd() + "\n";
}

// ---------------------------------------------------------------------------
// D. W3C DTCG 2025.10 JSON
// ---------------------------------------------------------------------------

type DtcgType =
  | "color"
  | "dimension"
  | "fontFamily"
  | "fontWeight"
  | "duration"
  | "cubicBezier"
  | "shadow"
  | "number"
  | "string";

interface DtcgLeaf {
  $type: DtcgType;
  $value: unknown;
  $extensions?: Record<string, unknown>;
}

const round4 = (n: number) => Math.round(n * 1e4) / 1e4 + 0;
const NUM = "-?(?:\\d+\\.?\\d*|\\.\\d+)";
const DIM_RE = new RegExp(`^(${NUM})(px|rem)$`);
const DUR_RE = new RegExp(`^(${NUM})(ms|s)$`);
const NUM_RE = new RegExp(`^${NUM}$`);
const ALIAS_RE = /^var\(\s*(--[A-Za-z0-9_-]+)\s*\)$/;
const EASE_KEYWORDS: Record<string, number[]> = {
  linear: [0, 0, 1, 1],
  ease: [0.25, 0.1, 0.25, 1],
  "ease-in": [0.42, 0, 1, 1],
  "ease-out": [0, 0, 0.58, 1],
  "ease-in-out": [0.42, 0, 0.58, 1],
};

/** Split on `sep` outside parentheses and quotes. */
function splitTop(value: string, sep: RegExp): string[] {
  const out: string[] = [];
  let depth = 0;
  let quote = "";
  let cur = "";
  for (const ch of value) {
    if (quote) {
      if (ch === quote) quote = "";
    } else if (ch === "'" || ch === '"') quote = ch;
    else if (ch === "(") depth++;
    else if (ch === ")") depth = Math.max(0, depth - 1);
    else if (depth === 0 && sep.test(ch)) {
      out.push(cur);
      cur = "";
      continue;
    }
    cur += ch;
  }
  out.push(cur);
  return out.map((s) => s.trim()).filter(Boolean);
}

function dtcgColor(value: string): Record<string, unknown> | null {
  const rgba = parseColorRgba(value);
  if (!rgba) return null;
  const [r, g, b, a] = rgba;
  const color: Record<string, unknown> = {
    colorSpace: "srgb",
    components: [r, g, b].map((c) => round4(c / 255)),
  };
  if (a < 1) color.alpha = round4(a);
  else color.hex = "#" + [r, g, b].map((c) => Math.round(c).toString(16).padStart(2, "0")).join("");
  return color;
}

function dtcgDimension(value: string): { value: number; unit: string } | null {
  const v = value.trim();
  if (v === "0") return { value: 0, unit: "px" };
  const m = v.match(DIM_RE);
  return m ? { value: round4(parseFloat(m[1])), unit: m[2] } : null;
}

function inferType(name: string, value: string): DtcgType {
  const v = value.trim();
  const n = name.toLowerCase();
  if (DUR_RE.test(v)) return "duration";
  if (/^cubic-bezier\(/i.test(v) || (/(^--|-)ease(-|$)/.test(n) && v in EASE_KEYWORDS)) return "cubicBezier";
  if (/shadow|focus-ring/.test(n)) return "shadow";
  if (/weight/.test(n) && /^\d+$/.test(v)) return "fontWeight";
  if (/(^--|-)font(-|$)/.test(n) && !/size|weight|leading|tracking/.test(n) && !NUM_RE.test(v) && !dtcgDimension(v))
    return "fontFamily";
  if (parseColorRgba(v)) return "color";
  if (dtcgDimension(v)) return "dimension";
  if (NUM_RE.test(v)) return "number";
  return "string";
}

/** DTCG token-name rules forbid `.`, `{`, `}` and a leading `$`. */
const dtcgKey = (s: string) => s.replace(/[.{}$]/g, "_");

/** W3C Design Tokens (DTCG 2025.10) JSON, importable by Figma Variables and
    Style Dictionary v4. Two-level tree — `<group-id>.<token-name>` — so names
    like `--border-width` / `--border-width-strong` never collide, and every
    `var(--x)` alias becomes a `{group.token}` reference that is guaranteed to
    exist in the document. Dark values ride along as Figma modes. */
export function systemToDtcgJson(sys: DesignSystem, opts?: ExportOptions): string {
  const groups = exportGroups(sys);
  const light = lightMap(groups);
  const paths = new Map<string, string>();
  for (const g of groups) {
    for (const t of g.tokens) {
      if (!paths.has(t.name)) paths.set(t.name, `${dtcgKey(g.id || "tokens")}.${dtcgKey(t.name.replace(/^--/, ""))}`);
    }
  }
  const aliasOf = (value: string): string | null => {
    const m = value.trim().match(ALIAS_RE);
    return m && paths.has(m[1]) ? m[1] : null;
  };

  const shadowColor = (tok: string): unknown => {
    const alias = aliasOf(tok);
    if (alias) return `{${paths.get(alias)}}`;
    return dtcgColor(tok);
  };
  const dtcgShadow = (value: string): unknown => {
    const v = value.trim();
    if (!v || v === "none") return null;
    const layers = splitTop(v, /,/).map((layer) => {
      const parts = splitTop(layer, /\s/);
      let inset = false;
      let color: unknown = null;
      const dims: { value: number; unit: string }[] = [];
      for (const p of parts) {
        if (p.toLowerCase() === "inset") inset = true;
        else if (dtcgDimension(p)) dims.push(dtcgDimension(p)!);
        else if (color === null) {
          color = shadowColor(p);
          if (color === null) return null;
        } else return null;
      }
      if (color === null || dims.length < 2 || dims.length > 4) return null;
      const zero = { value: 0, unit: "px" };
      return {
        color,
        offsetX: dims[0],
        offsetY: dims[1],
        blur: dims[2] ?? zero,
        spread: dims[3] ?? zero,
        ...(inset ? { inset: true } : {}),
      };
    });
    if (!layers.length || layers.some((l) => l === null)) return null;
    return layers.length === 1 ? layers[0] : layers;
  };

  const convert = (type: DtcgType, value: string): unknown => {
    const v = value.trim();
    switch (type) {
      case "color":
        return dtcgColor(v);
      case "dimension":
        return dtcgDimension(v);
      case "duration": {
        const m = v.match(DUR_RE);
        return m ? { value: round4(parseFloat(m[1])), unit: m[2] } : null;
      }
      case "cubicBezier": {
        if (v in EASE_KEYWORDS) return EASE_KEYWORDS[v];
        const m = v.match(/^cubic-bezier\(([^)]*)\)$/i);
        if (!m) return null;
        const nums = m[1].split(",").map((s) => Number(s.trim()));
        if (nums.length !== 4 || !nums.every(Number.isFinite)) return null;
        if (nums[0] < 0 || nums[0] > 1 || nums[2] < 0 || nums[2] > 1) return null;
        return nums.map(round4);
      }
      case "fontFamily": {
        if (v.includes("var(")) return null;
        const fams = splitTop(v, /,/).map((f) => f.replace(/^['"]|['"]$/g, "").trim()).filter(Boolean);
        return fams.length ? fams : null;
      }
      case "fontWeight": {
        const w = Number(v);
        return Number.isInteger(w) && w >= 1 && w <= 1000 ? w : null;
      }
      case "number": {
        const num = Number(v);
        return NUM_RE.test(v) && Number.isFinite(num) ? num : null;
      }
      case "shadow":
        return dtcgShadow(v);
      default:
        return v;
    }
  };

  const leaves = new Map<string, { $type: DtcgType; $value: unknown }>();
  const leafFor = (name: string, stack: Set<string>): { $type: DtcgType; $value: unknown } => {
    const done = leaves.get(name);
    if (done) return done;
    const value = light.get(name) ?? "";
    const target = aliasOf(value);
    let leaf: { $type: DtcgType; $value: unknown };
    if (target && target !== name && !stack.has(target)) {
      stack.add(name);
      const t = leafFor(target, stack);
      stack.delete(name);
      leaf = { $type: t.$type, $value: `{${paths.get(target)}}` };
    } else {
      const type = inferType(name, value);
      const converted = convert(type, value);
      leaf = converted === null ? { $type: "string", $value: value.trim() } : { $type: type, $value: converted };
    }
    leaves.set(name, leaf);
    return leaf;
  };

  const darkValues = new Map(darkTokens(sys, opts).map((t): [string, string] => [t.name, t.value]));
  const doc: Record<string, unknown> = { $description: `${sys.name} (${sys.slug})` };
  for (const g of groups) {
    const gk = dtcgKey(g.id || "tokens");
    const node = (doc[gk] ??= { $description: g.label }) as Record<string, unknown>;
    for (const t of g.tokens) {
      if (paths.get(t.name) !== `${gk}.${dtcgKey(t.name.replace(/^--/, ""))}`) continue;
      const base = leafFor(t.name, new Set());
      const leaf: DtcgLeaf = { ...base };
      const dv = darkValues.get(t.name);
      if (dv !== undefined && dv.trim() !== (light.get(t.name) ?? "").trim()) {
        const alias = aliasOf(dv);
        const darkValue = alias
          ? `{${paths.get(alias)}}`
          : (convert(base.$type, dv) ?? dv.trim());
        leaf.$extensions = { "com.figma.modes": { dark: darkValue } };
      }
      node[dtcgKey(t.name.replace(/^--/, ""))] = leaf;
    }
  }
  return JSON.stringify(doc, null, 2) + "\n";
}
