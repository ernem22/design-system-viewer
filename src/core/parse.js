import { categorize } from "./taxonomy.js";
import { coverage } from "./schema.js";
import {
  angularDistance,
  contrastRatio,
  hexToOklch,
  parseColorToSrgb,
  resolveTokenMap,
} from "./compiler.js";

/** Drop markdown code fences a user may have pasted around the block. */
const stripFences = (css) => String(css).replace(/```[a-z]*\n?|```/gi, "");

/**
 * Extract every `--custom-property: value;` declaration from a raw CSS blob.
 * Selector-agnostic: pairs from any rule are collected flat, last write wins.
 * Comments are stripped first so `/* --fake: 1; *\/` never matches.
 *
 * @param {string} css
 * @returns {{name: string, value: string}[]}
 */
export function parseTokens(css) {
  if (typeof css !== "string") return [];
  const withoutComments = stripFences(css).replace(/\/\*[\s\S]*?\*\//g, "");

  /** @type {Map<string,string>} */
  const seen = new Map();
  const re = /(--[A-Za-z0-9_-]+)\s*:\s*([^;}]+)\s*(?:;|(?=}))/g;
  let m;
  while ((m = re.exec(withoutComments)) !== null) {
    const name = m[1].trim();
    const value = m[2].trim().replace(/\s+/g, " ");
    if (value) seen.set(name, value); // last wins
  }

  return [...seen].map(([name, value]) => ({ name, value }));
}

// Selectors that mark a dark-theme override block.
const DARK_SEL = /(^|[\s,>])(:root)?(\.dark\b|\[data-theme\s*[~|]?=\s*["']?dark["']?\]|\[data-mode\s*=\s*["']?dark["']?\])/i;

/**
 * Split a CSS blob into the base token set and its dark-theme overrides.
 * Handles `.dark` / `[data-theme="dark"]` rules and `@media (prefers-color-scheme: dark) { … }`
 * blocks with any number of inner rules.
 *
 * @param {string} css
 * @returns {{ base: {name:string,value:string}[], dark: {name:string,value:string}[] }}
 */
export function parseThemes(css) {
  const clean = stripFences(String(css)).replace(/\/\*[\s\S]*?\*\//g, "");
  let darkCss = "";
  let withoutMedia = "";
  // balanced-brace extraction for @media dark blocks
  {
    let i = 0;
    const lower = clean.toLowerCase();
    while (i < clean.length) {
      const at = lower.indexOf("@media", i);
      if (at === -1) { withoutMedia += clean.slice(i); break; }
      const brace = clean.indexOf("{", at);
      if (brace === -1) { withoutMedia += clean.slice(i); break; }
      const header = clean.slice(at, brace);
      const isDark = /prefers-color-scheme\s*:\s*dark/i.test(header);
      withoutMedia += clean.slice(i, at);
      let depth = 0;
      let end = -1;
      for (let j = brace; j < clean.length; j++) {
        if (clean[j] === "{") depth++;
        else if (clean[j] === "}") { depth--; if (depth === 0) { end = j; break; } }
      }
      if (end === -1) {
        if (isDark) darkCss += "\n" + clean.slice(brace + 1);
        break;
      }
      const inner = clean.slice(brace + 1, end);
      if (isDark) darkCss += "\n" + inner;
      else withoutMedia += " " + inner + " ";
      i = end + 1;
    }
  }

  let baseCss = "";
  const ruleRe = /([^{};]+)\{([^{}]*)\}/g;
  let m;
  let lastIdx = 0;
  while ((m = ruleRe.exec(withoutMedia)) !== null) {
    baseCss += "\n" + withoutMedia.slice(lastIdx, m.index) + ";";
    if (DARK_SEL.test(m[1])) darkCss += "\n" + m[2] + ";";
    else baseCss += "\n" + m[2] + ";";
    lastIdx = ruleRe.lastIndex;
  }
  baseCss += "\n" + withoutMedia.slice(lastIdx) + ";";
  const base = parseTokens(baseCss);
  const baseMap = new Map(base.map((t) => [t.name, t.value]));
  const dark = parseTokens(darkCss).filter((t) => baseMap.get(t.name) !== t.value);
  return { base, dark };
}

const COLORY = /(^|-)(color|bg|fg|background|fill|stroke|accent|brand|primary|surface|scrim|tint|shade|ink)(-|$)/;
const LENGTHY = /(^|-)(space|spacing|gap|radius|rounded|inset|gutter|padding|height)(-|$)|(-)(width|height|size|radius|gap|padding)(-|$)/;
const BARE_NUMBER = /^-?(\d+\.?\d*|\.\d+)$/;
const HEX = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const COLOR_FN = /^(rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix|gradient|linear-gradient|radial-gradient|conic-gradient)\(/i;
const NAMED = /^(transparent|currentcolor|inherit|none|[a-z]+)$/i;

const TIER3_PREFIX = /^--(btn|card|input|control-track|control-checked|control-indicator|control-thumb|nav|tabs|dialog|popover|tooltip|badge|table)-/;
const V1_LEGACY_TOKENS = /^--(glow-|gradient-glow|color-brand-|color-neutral-|composition-)/;
const ZOMBIE_MS = /\b[1-9]ms\b/i;

const CONTRAST_CHECKS = [
  ["--fg-default", "--bg-canvas"],
  ["--fg-default", "--bg-surface"],
  ["--fg-muted", "--bg-canvas"],
  ["--fg-muted", "--bg-surface"],
  ["--btn-primary-fg", "--btn-primary-bg"],
  ["--nav-fg", "--nav-bg"],
  ["--accent-on-solid", "--accent-solid"],
];

/**
 * Syntax + semantic/anti-slop checks — never blocks a save.
 * @param {{name:string,value:string}[]} tokens
 * @returns {{name:string,value:string,msg:string}[]}
 */
export function lintTokens(tokens) {
  const rawMap = new Map(tokens.map((t) => [t.name, t.value]));
  const defined = new Set(rawMap.keys());
  const out = [];

  let sawLegacyV1 = false;

  for (const { name, value } of tokens) {
    const bare = name.replace(/^--/, "");
    const v = value.trim();

    if (!sawLegacyV1 && V1_LEGACY_TOKENS.test(name)) {
      sawLegacyV1 = true;
      out.push({
        name,
        value,
        msg: "Eski v1 şema tespit edildi — v2 şeması veya DNA JSON kullanın",
      });
    }

    // Rule 4: Tier 3 must never reference Tier 1 (--raw-*) directly
    if (TIER3_PREFIX.test(name) && /var\(\s*--raw-/.test(v)) {
      out.push({
        name,
        value,
        msg: "Tier 3 component token references Tier 1 (--raw-*) directly — use a Tier 2 semantic token",
      });
    }

    // Rule 5a: Zombie motion duration (1ms..9ms)
    if (bare.startsWith("duration-") && ZOMBIE_MS.test(v)) {
      out.push({
        name,
        value,
        msg: "zombie motion duration (1ms–9ms); use 0ms for instant or >= 50ms for motion",
      });
    }

    const varRefs = [...v.matchAll(/var\(\s*(--[A-Za-z0-9_-]+)/g)].map((mm) => mm[1]);
    const missingRef = varRefs.find((r) => !defined.has(r));
    if (missingRef) {
      out.push({ name, value, msg: `undefined variable ${missingRef}` });
      continue;
    }
    if (varRefs.length) continue;

    if (v.startsWith("#") && !HEX.test(v)) {
      out.push({ name, value, msg: "invalid hex code" });
      continue;
    }

    const vClean = v.replace(/\s*!important\s*$/i, "");
    if (
      LENGTHY.test(bare) &&
      !/line-height|leading|weight/.test(bare) &&
      BARE_NUMBER.test(vClean) &&
      vClean !== "0"
    ) {
      out.push({ name, value, msg: "unitless length (missing px/rem?)" });
      continue;
    }

    if (
      COLORY.test(bare) &&
      !LENGTHY.test(bare) &&
      !/shadow|gradient|measure|motion|glow|backdrop|radius|font|weight|transform|tracking/.test(bare)
    ) {
      const ok = HEX.test(vClean) || COLOR_FN.test(vClean) || NAMED.test(vClean);
      if (!ok) out.push({ name, value, msg: "unrecognized color value" });
    }
  }

  // Semantic checks on resolved token values
  const resolved = resolveTokenMap(rawMap);

  // Rule 1: WCAG AA contrast (< 4.5:1)
  for (const [fgName, bgName] of CONTRAST_CHECKS) {
    const fgVal = resolved.get(fgName);
    const bgVal = resolved.get(bgName);
    if (!fgVal || !bgVal) continue;
    const ratio = contrastRatio(fgVal, bgVal);
    if (ratio !== null && ratio < 4.5) {
      out.push({
        name: fgName,
        value: `${fgVal} on ${bgVal}`,
        msg: `low WCAG AA contrast (${ratio.toFixed(2)}:1 < 4.5:1) against ${bgName}`,
      });
    }
  }

  // Rule 2: Low surface separation (monochrome mud risk)
  const canvasVal = resolved.get("--bg-canvas");
  const surfaceVal = resolved.get("--bg-surface");
  const cardShadow = resolved.get("--card-shadow");
  const cardBorder = resolved.get("--card-border");
  if (canvasVal && surfaceVal && parseColorToSrgb(canvasVal) && parseColorToSrgb(surfaceVal)) {
    const dL = Math.abs(hexToOklch(canvasVal).L - hexToOklch(surfaceVal).L);
    const noShadow = !cardShadow || cardShadow.trim() === "none";
    const borderRatio = cardBorder ? (contrastRatio(cardBorder, surfaceVal) ?? 0) : 0;
    if (dL < 0.025 && noShadow && borderRatio < 1.35) {
      out.push({
        name: "--bg-surface",
        value: surfaceVal,
        msg: `low surface separation from --bg-canvas (|ΔL|=${dL.toFixed(3)}, no shadow, weak border)`,
      });
    }
  }

  // Rule 3: Brand–Danger hue clash when primary CTA uses accent
  const accentVal = resolved.get("--accent-solid");
  const dangerVal = resolved.get("--danger-solid");
  const btnPrimaryBg = resolved.get("--btn-primary-bg");
  if (
    accentVal &&
    dangerVal &&
    btnPrimaryBg &&
    parseColorToSrgb(accentVal) &&
    parseColorToSrgb(dangerVal) &&
    btnPrimaryBg.toLowerCase() === accentVal.toLowerCase()
  ) {
    const dist = angularDistance(hexToOklch(accentVal).H, hexToOklch(dangerVal).H);
    if (dist < 22) {
      out.push({
        name: "--danger-solid",
        value: dangerVal,
        msg: `brand–danger hue clash (${dist.toFixed(1)}° < 22°) while primary CTA uses --accent-solid`,
      });
    }
  }

  // Rule 5b: Conflicting material (hard-offset 0px blur shadow + blur backdrop on card)
  const cardBackdrop = resolved.get("--card-backdrop");
  if (
    cardShadow &&
    cardBackdrop &&
    /blur\(/i.test(cardBackdrop) &&
    /\b\d+px\s+\d+px\s+0(?:px)?\b/.test(cardShadow)
  ) {
    out.push({
      name: "--card-backdrop",
      value: cardBackdrop,
      msg: "conflicting surface material: hard-offset 0px shadow combined with blur backdrop",
    });
  }

  return out;
}

function wrapWithRoot(css) {
  let raw = stripFences(String(css)).trim();
  if (!raw) return ":root {\n}\n";
  if (raw.trim().startsWith(":root")) return raw;
  const tokens = parseTokens(raw);
  if (!tokens.length) return raw;
  return `:root {\n${tokens.map((t) => `  ${t.name}: ${t.value};`).join("\n")}\n}\n`;
}

/**
 * Parse + categorize in one step — the shape stored in systems/<slug>.json.
 * @param {{name:string, css:string, slug?:string, createdAt?:string}} input
 */
export function buildSystem({ name, css, slug, createdAt }) {
  css = wrapWithRoot(css);
  const { base, dark } = parseThemes(css);
  const tokens = base;
  const groups = categorize(tokens);
  const known = groups
    .filter((g) => g.id !== "other")
    .reduce((sum, g) => sum + g.tokens.length, 0);
  const created = createdAt || new Date().toISOString();
  return {
    name: (name || "Untitled").trim(),
    slug: slug || slugify(name || "untitled"),
    createdAt: created,
    updatedAt: created,
    css,
    tokenCount: tokens.length,
    knownCount: known,
    unmatched: groups.find((g) => g.id === "other")?.tokens.map((t) => t.name) ?? [],
    groups,
    coverage: coverage(tokens.map((t) => t.name)),
    themes: dark.length ? { dark } : undefined,
    warnings: lintTokens(tokens),
  };
}

/**
 * Append a CSS block to an existing system's source and rebuild.
 * @param {{name:string,slug:string,css:string,createdAt:string}} existing
 * @param {string} moreCss
 */
export function mergeSystem(existing, moreCss) {
  const stamp = new Date().toISOString().slice(0, 16).replace("T", " ");
  const css = `${existing.css}\n\n/* + added ${stamp} */\n${moreCss}`;
  const built = buildSystem({
    name: existing.name,
    slug: existing.slug,
    createdAt: existing.createdAt,
    css,
  });
  built.updatedAt = new Date().toISOString();
  return built;
}

export function slugify(s) {
  return (
    String(s)
      .toLowerCase()
      .replace(/ı/g, "i")
      .replace(/ğ/g, "g")
      .replace(/ş/g, "s")
      .replace(/ç/g, "c")
      .replace(/ö/g, "o")
      .replace(/ü/g, "u")
      .normalize("NFKD")
      .replace(/[^\w\s-]/g, "")
      .trim()
      .replace(/[\s_]+/g, "-")
      .replace(/-+/g, "-")
      .slice(0, 60) || "system"
  );
}
