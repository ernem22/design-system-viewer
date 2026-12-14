// Deterministic DNA JSON → v2 CSS compiler + pure-JS OKLCH color math.
// Zero external dependencies; runs identically in Node, Vite, and browsers.

/**
 * Clamp a number to [min, max].
 * @param {number} n
 * @param {number} min
 * @param {number} max
 */
const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

/**
 * Shortest angular distance between two hues in degrees [0, 180].
 * @param {number} h1
 * @param {number} h2
 */
export function angularDistance(h1, h2) {
  const d = Math.abs((((h1 - h2) % 360) + 540) % 360 - 180);
  return d;
}

/**
 * Parse a 3/6/8-digit hex string to sRGB [0..1] triple (alpha ignored).
 * @param {string} hex
 * @returns {[number, number, number] | null}
 */
export function parseHex(hex) {
  const s = String(hex).trim();
  const m = s.match(/^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i);
  if (!m) return null;
  let h = m[1];
  if (h.length === 3 || h.length === 4) {
    h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  } else {
    h = h.slice(0, 6);
  }
  const n = parseInt(h, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

/**
 * Parse any hex or rgb()/rgba() string into sRGB [0..1] triple.
 * @param {string} color
 * @returns {[number, number, number] | null}
 */
export function parseColorToSrgb(color) {
  if (!color || typeof color !== "string") return null;
  const trimmed = color.trim();
  if (trimmed.startsWith("#")) return parseHex(trimmed);
  const rgbMatch = trimmed.match(/^rgba?\(\s*([^)]+)\)$/i);
  if (rgbMatch) {
    const nums = rgbMatch[1].match(/-?\d*\.?\d+%?/g);
    if (!nums || nums.length < 3) return null;
    const vals = nums.slice(0, 3).map((tok) => {
      if (tok.endsWith("%")) return clamp(parseFloat(tok) / 100, 0, 1);
      return clamp(parseFloat(tok) / 255, 0, 1);
    });
    return /** @type {[number, number, number]} */ (vals);
  }
  return null;
}

const srgbToLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const linearToSrgb = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

/**
 * Convert linear sRGB [0..1] to OKLab [L, a, b] (Björn Ottosson matrices).
 * @param {number} r
 * @param {number} g
 * @param {number} b
 * @returns {[number, number, number]}
 */
function linearSrgbToOklab(r, g, b) {
  const l = 0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b;
  const m = 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b;
  const s = 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b;

  const l_ = Math.cbrt(l);
  const m_ = Math.cbrt(m);
  const s_ = Math.cbrt(s);

  return [
    0.2104542553 * l_ + 0.7936177850 * m_ - 0.0040720468 * s_,
    1.9779984951 * l_ - 2.4285922050 * m_ + 0.4505937099 * s_,
    0.0259040371 * l_ + 0.7827717662 * m_ - 0.8086757660 * s_,
  ];
}

/**
 * Convert OKLab [L, a, b] to linear sRGB [r, g, b].
 * @param {number} L
 * @param {number} a
 * @param {number} b
 * @returns {[number, number, number]}
 */
function oklabToLinearSrgb(L, a, b) {
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.2914855480 * b;

  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s = s_ * s_ * s_;

  return [
    +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s,
  ];
}

/**
 * Convert hex color to OKLCH `{ L, C, H }`.
 * @param {string} hex
 * @returns {{ L: number, C: number, H: number }}
 */
export function hexToOklch(hex) {
  const rgb = parseColorToSrgb(hex);
  if (!rgb) return { L: 0.5, C: 0, H: 0 };
  const [L, a, b] = linearSrgbToOklab(
    srgbToLinear(rgb[0]),
    srgbToLinear(rgb[1]),
    srgbToLinear(rgb[2]),
  );
  const C = Math.hypot(a, b);
  let H = (Math.atan2(b, a) * 180) / Math.PI;
  if (H < 0) H += 360;
  return { L, C, H: C < 1e-6 ? 0 : H };
}

function inSrgbGamut(r, g, b) {
  const eps = 1e-5;
  return r >= -eps && r <= 1 + eps && g >= -eps && g <= 1 + eps && b >= -eps && b <= 1 + eps;
}

/**
 * Convert OKLCH (L in [0,1], C >= 0, H in degrees) to sRGB `#rrggbb`.
 * Clamps chroma via 14-step binary search when out of sRGB gamut, keeping L and H fixed.
 * @param {number} L
 * @param {number} C
 * @param {number} H
 * @returns {string}
 */
export function oklchToHex(L, C, H) {
  const Lc = clamp(L, 0, 1);
  const rad = (((H % 360) + 360) % 360) * (Math.PI / 180);
  const cosH = Math.cos(rad);
  const sinH = Math.sin(rad);

  let lo = 0;
  let hi = Math.max(0, C);
  let [r, g, b] = oklabToLinearSrgb(Lc, hi * cosH, hi * sinH);
  if (!inSrgbGamut(r, g, b)) {
    for (let i = 0; i < 14; i++) {
      const mid = (lo + hi) * 0.5;
      const cand = oklabToLinearSrgb(Lc, mid * cosH, mid * sinH);
      if (inSrgbGamut(cand[0], cand[1], cand[2])) {
        lo = mid;
      } else {
        hi = mid;
      }
    }
    [r, g, b] = oklabToLinearSrgb(Lc, lo * cosH, lo * sinH);
  }

  const toByte = (v) =>
    clamp(Math.round(linearToSrgb(clamp(v, 0, 1)) * 255), 0, 255)
      .toString(16)
      .padStart(2, "0");
  return `#${toByte(r)}${toByte(g)}${toByte(b)}`;
}

/**
 * Relative luminance for WCAG 2.1 contrast calculation.
 * @param {string} color
 * @returns {number | null}
 */
export function relativeLuminance(color) {
  const rgb = parseColorToSrgb(color);
  if (!rgb) return null;
  const r = srgbToLinear(rgb[0]);
  const g = srgbToLinear(rgb[1]);
  const b = srgbToLinear(rgb[2]);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * WCAG 2.1 contrast ratio between two hex/rgb colors (1..21), or null if unparseable.
 * @param {string} color1
 * @param {string} color2
 * @returns {number | null}
 */
export function contrastRatio(color1, color2) {
  const l1 = relativeLuminance(color1);
  const l2 = relativeLuminance(color2);
  if (l1 == null || l2 == null) return null;
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

/**
 * Choose `#FFFFFF` or `#111214` for highest contrast over `bgHex`.
 * @param {string} bgHex
 * @returns {string}
 */
export function pickOnSolid(bgHex) {
  const cWhite = contrastRatio("#FFFFFF", bgHex) ?? 0;
  const cDark = contrastRatio("#111214", bgHex) ?? 0;
  return cWhite >= cDark ? "#FFFFFF" : "#111214";
}

/**
 * Resolve `var(--x)` chains in a token map to their terminal values.
 * Cycles terminate safely and return the unresolved expression.
 * @param {Map<string, string> | Record<string, string>} input
 * @returns {Map<string, string>}
 */
export function resolveTokenMap(input) {
  const raw = input instanceof Map ? input : new Map(Object.entries(input ?? {}));
  const resolved = new Map();

  const resolveOne = (name, stack) => {
    if (resolved.has(name)) return resolved.get(name);
    const val = raw.get(name);
    if (val === undefined) return undefined;
    if (!val.includes("var(")) {
      resolved.set(name, val);
      return val;
    }
    if (stack.has(name)) return val;
    stack.add(name);
    const out = val.replace(/var\(\s*(--[A-Za-z0-9_-]+)\s*\)/g, (full, ref) => {
      const target = resolveOne(ref, stack);
      return target !== undefined ? target : full;
    });
    stack.delete(name);
    resolved.set(name, out);
    return out;
  };

  for (const name of raw.keys()) resolveOne(name, new Set());
  return resolved;
}

// ---------------------------------------------------------------------------
// Scale generators (1–12 Radix functional scales)
// ---------------------------------------------------------------------------

const NEUTRAL_L_LIGHT = [
  0.955, 0.980, 0.925, 0.892, 0.855, 0.870, 0.785, 0.635, 0.285, 0.220, 0.455, 0.195,
];
const NEUTRAL_L_DARK = [
  0.145, 0.178, 0.215, 0.250, 0.285, 0.275, 0.345, 0.460, 0.560, 0.620, 0.745, 0.945,
];

const ACCENT_L_LIGHT_1_8 = [0.985, 0.960, 0.920, 0.875, 0.820, 0.770, 0.680, 0.590];
const ACCENT_C_LIGHT_1_8 = [0.08, 0.16, 0.28, 0.40, 0.52, 0.58, 0.72, 0.88];

const ACCENT_L_DARK_1_8 = [0.16, 0.20, 0.25, 0.29, 0.34, 0.38, 0.46, 0.54];
const ACCENT_C_DARK_1_8 = [0.18, 0.26, 0.38, 0.48, 0.56, 0.62, 0.74, 0.88];

function buildNeutralScale(hue, chroma, isDark) {
  const L = isDark ? NEUTRAL_L_DARK : NEUTRAL_L_LIGHT;
  const baseC = isDark ? chroma * 0.85 : chroma;
  return L.map((l, idx) => {
    const step = idx + 1;
    const c = step >= 11 ? baseC * 0.4 : baseC;
    return oklchToHex(l, c, hue);
  });
}

function ensureTextContrast(L, C, H, bgHex, isDark, target = 4.6) {
  let curL = L;
  let hex = oklchToHex(curL, C, H);
  for (let i = 0; i < 20; i++) {
    const ratio = contrastRatio(hex, bgHex) ?? 0;
    if (ratio >= target) return hex;
    curL = isDark ? Math.min(0.96, curL + 0.02) : Math.max(0.14, curL - 0.02);
    hex = oklchToHex(curL, C, H);
  }
  return hex;
}

function buildAccentScale(seedHex, isDark, refBgHex) {
  const { L: Ls, C: Cs, H: Hs } = hexToOklch(seedHex);
  const scale = new Array(12);
  if (!isDark) {
    for (let i = 0; i < 8; i++) {
      scale[i] = oklchToHex(ACCENT_L_LIGHT_1_8[i], Cs * ACCENT_C_LIGHT_1_8[i], Hs);
    }
    scale[8] = oklchToHex(Ls, Cs, Hs); // step 9 preserves seed
    scale[9] = oklchToHex(Math.max(0.28, Ls - 0.06), Cs, Hs);
    scale[10] = ensureTextContrast(Math.min(Ls, 0.48), Math.min(Cs, 0.18), Hs, refBgHex, false, 4.6);
    scale[11] = oklchToHex(0.26, Cs * 0.55, Hs);
  } else {
    for (let i = 0; i < 8; i++) {
      scale[i] = oklchToHex(ACCENT_L_DARK_1_8[i], Cs * ACCENT_C_DARK_1_8[i], Hs);
    }
    const L9 = clamp(Ls, 0.54, 0.72);
    scale[8] = oklchToHex(L9, Cs, Hs);
    scale[9] = oklchToHex(Math.min(0.80, L9 + 0.06), Cs, Hs);
    scale[10] = ensureTextContrast(Math.max(0.74, L9 + 0.14), Math.min(Cs, 0.17), Hs, refBgHex, true, 4.6);
    scale[11] = oklchToHex(0.93, Cs * 0.30, Hs);
  }
  return scale;
}

function ensureSolidContrast(L, C, H, target = 4.6) {
  let curL = L;
  let hex = oklchToHex(curL, C, H);
  for (let i = 0; i < 20; i++) {
    const cWhite = contrastRatio("#FFFFFF", hex) ?? 0;
    const cDark = contrastRatio("#111214", hex) ?? 0;
    if (Math.max(cWhite, cDark) >= target) return { hex, L: curL };
    // Push away from the ~0.58-0.68 luminance dead zone toward whichever side is closer
    curL = cWhite >= cDark ? Math.max(0.24, curL - 0.02) : Math.min(0.92, curL + 0.02);
    hex = oklchToHex(curL, C, H);
  }
  return { hex, L: curL };
}

function buildStatusPrimitives(seedHex, isDark, refBgHex, includeHover = false) {
  const { L: Ls, C: Cs, H: Hs } = hexToOklch(seedHex);
  const initialL = isDark ? clamp(Ls, 0.56, 0.70) : clamp(Ls, 0.44, 0.58);
  const { hex: solid, L: solidL } = ensureSolidContrast(initialL, Cs, Hs, 4.6);
  const surface = isDark
    ? oklchToHex(0.21, Cs * 0.28, Hs)
    : oklchToHex(0.96, Cs * 0.14, Hs);
  const border = isDark
    ? oklchToHex(0.40, Cs * 0.50, Hs)
    : oklchToHex(0.76, Cs * 0.45, Hs);
  const hover = oklchToHex(isDark ? Math.min(0.80, solidL + 0.06) : Math.max(0.28, solidL - 0.06), Cs, Hs);
  const text = ensureTextContrast(
    isDark ? Math.max(0.76, solidL + 0.14) : Math.min(solidL, 0.46),
    Math.min(Cs, 0.18),
    Hs,
    refBgHex,
    isDark,
    4.6,
  );
  return includeHover
    ? { surface, border, solid, hover, text }
    : { surface, border, solid, text };
}

// ---------------------------------------------------------------------------
// DNA Normalization & Token Table Builder
// ---------------------------------------------------------------------------

const DEFAULTS = {
  mode: "light",
  traits: {
    surface: "flat-tonal",
    ctaStrategy: "accent",
    navStyle: "surface",
    corners: "subtle",
    density: "comfortable",
    motion: "crisp",
    labelStyle: "plain",
  },
  seeds: {
    neutral: { hue: 220, chroma: 0.008 },
    accent: "#2563EB",
    info: "#1D56B8",
    success: "#1B7A43",
    warning: "#B56800",
  },
  typography: {
    heading: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif",
    body: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif",
    mono: "'JetBrains Mono', ui-monospace, monospace",
  },
};

function resolveDangerSeed(accentHex, explicitDanger) {
  if (explicitDanger) return explicitDanger;
  const { H } = hexToOklch(accentHex);
  if (angularDistance(H, 22) < 22) {
    return oklchToHex(0.48, 0.19, 355);
  }
  return "#C62828";
}

function buildModeTokens(dna, isDark) {
  const traits = { ...DEFAULTS.traits, ...(dna.traits ?? {}) };
  const seeds = {
    neutral: { ...DEFAULTS.seeds.neutral, ...(dna.seeds?.neutral ?? {}) },
    accent: dna.seeds?.accent ?? DEFAULTS.seeds.accent,
    info: dna.seeds?.info ?? DEFAULTS.seeds.info,
    success: dna.seeds?.success ?? DEFAULTS.seeds.success,
    warning: dna.seeds?.warning ?? DEFAULTS.seeds.warning,
    danger: resolveDangerSeed(dna.seeds?.accent ?? DEFAULTS.seeds.accent, dna.seeds?.danger),
  };
  const typo = { ...DEFAULTS.typography, ...(dna.typography ?? {}) };

  const neutral = buildNeutralScale(seeds.neutral.hue, seeds.neutral.chroma, isDark);
  const refSurfaceHex = isDark ? neutral[1] : "#FFFFFF";
  const accent = buildAccentScale(seeds.accent, isDark, refSurfaceHex);
  const danger = buildStatusPrimitives(seeds.danger, isDark, refSurfaceHex, true);
  const success = buildStatusPrimitives(seeds.success, isDark, refSurfaceHex, false);
  const warning = buildStatusPrimitives(seeds.warning, isDark, refSurfaceHex, false);
  const info = buildStatusPrimitives(seeds.info, isDark, refSurfaceHex, false);

  /** @type {Record<string, string>} */
  const t = {};

  // ---- Tier 1: Primitives (--raw-*) ----
  for (let i = 0; i < 12; i++) t[`--raw-neutral-${i + 1}`] = neutral[i];
  for (let i = 0; i < 12; i++) t[`--raw-accent-${i + 1}`] = accent[i];

  t["--raw-danger-surface"] = danger.surface;
  t["--raw-danger-border"] = danger.border;
  t["--raw-danger-solid"] = danger.solid;
  t["--raw-danger-hover"] = danger.hover;
  t["--raw-danger-text"] = danger.text;

  t["--raw-success-surface"] = success.surface;
  t["--raw-success-border"] = success.border;
  t["--raw-success-solid"] = success.solid;
  t["--raw-success-text"] = success.text;

  t["--raw-warning-surface"] = warning.surface;
  t["--raw-warning-border"] = warning.border;
  t["--raw-warning-solid"] = warning.solid;
  t["--raw-warning-text"] = warning.text;

  t["--raw-info-surface"] = info.surface;
  t["--raw-info-border"] = info.border;
  t["--raw-info-solid"] = info.solid;
  t["--raw-info-text"] = info.text;

  t["--raw-font-serif"] = /(^|,\s*)serif\b/i.test(typo.heading)
    ? typo.heading
    : "'Newsreader', Georgia, serif";
  t["--raw-font-sans"] = typo.body;
  t["--raw-font-mono"] = typo.mono;

  t["--raw-radius-none"] = "0px";
  t["--raw-radius-xs"] = "2px";
  t["--raw-radius-sm"] = "4px";
  t["--raw-radius-md"] = "8px";
  t["--raw-radius-lg"] = "12px";
  t["--raw-radius-full"] = "9999px";

  t["--raw-space-1"] = "0.25rem";
  t["--raw-space-2"] = "0.5rem";
  t["--raw-space-3"] = "0.75rem";
  t["--raw-space-4"] = "1rem";
  t["--raw-space-5"] = "1.25rem";
  t["--raw-space-6"] = "1.5rem";
  t["--raw-space-8"] = "2rem";
  t["--raw-space-10"] = "2.5rem";
  t["--raw-space-12"] = "3rem";
  t["--raw-space-16"] = "4rem";

  // ---- Tier 2: Semantic Roles ----
  // Surfaces
  t["--bg-canvas"] = "var(--raw-neutral-1)";
  t["--bg-subtle"] = "var(--raw-neutral-2)";
  t["--bg-surface"] =
    traits.surface === "glass"
      ? isDark
        ? "rgba(22, 26, 36, 0.72)"
        : "rgba(255, 255, 255, 0.72)"
      : isDark
        ? "var(--raw-neutral-2)"
        : "#FFFFFF";
  t["--bg-sunken"] = "var(--raw-neutral-3)";
  t["--bg-inverse"] = "var(--raw-neutral-12)";
  t["--bg-inverse-hover"] = isDark ? "var(--raw-neutral-11)" : "var(--raw-neutral-10)";
  t["--bg-inverse-subtle"] = isDark ? "rgba(20, 22, 28, 0.14)" : "rgba(255, 255, 255, 0.12)";
  t["--bg-scrim"] = isDark ? "rgba(0, 0, 0, 0.64)" : "rgba(15, 23, 42, 0.48)";
  t["--bg-interactive"] = "var(--raw-neutral-3)";
  t["--bg-interactive-hover"] = "var(--raw-neutral-4)";
  t["--bg-interactive-active"] = "var(--raw-neutral-5)";
  t["--bg-disabled"] = "var(--raw-neutral-3)";

  // Foreground
  t["--fg-default"] = "var(--raw-neutral-12)";
  t["--fg-muted"] = "var(--raw-neutral-11)";
  t["--fg-subtle"] = isDark ? "var(--raw-neutral-10)" : "var(--raw-neutral-8)";
  t["--fg-disabled"] = "var(--raw-neutral-11)";
  t["--fg-inverse"] = "var(--raw-neutral-1)";
  t["--fg-link"] = "var(--raw-accent-11)";
  t["--fg-link-hover"] = "var(--raw-accent-12)";

  // Accent
  t["--accent-solid"] = "var(--raw-accent-9)";
  t["--accent-solid-hover"] = "var(--raw-accent-10)";
  t["--accent-subtle"] = "var(--raw-accent-2)";
  t["--accent-subtle-hover"] = "var(--raw-accent-3)";
  t["--accent-border"] = "var(--raw-accent-6)";
  t["--accent-text"] = "var(--raw-accent-11)";
  t["--accent-on-solid"] = pickOnSolid(accent[8]);

  // Status
  t["--danger-surface"] = "var(--raw-danger-surface)";
  t["--danger-border"] = "var(--raw-danger-border)";
  t["--danger-solid"] = "var(--raw-danger-solid)";
  t["--danger-hover"] = "var(--raw-danger-hover)";
  t["--danger-text"] = "var(--raw-danger-text)";
  t["--danger-on-solid"] = pickOnSolid(danger.solid);

  t["--success-surface"] = "var(--raw-success-surface)";
  t["--success-border"] = "var(--raw-success-border)";
  t["--success-solid"] = "var(--raw-success-solid)";
  t["--success-text"] = "var(--raw-success-text)";
  t["--success-on-solid"] = pickOnSolid(success.solid);

  t["--warning-surface"] = "var(--raw-warning-surface)";
  t["--warning-border"] = "var(--raw-warning-border)";
  t["--warning-solid"] = "var(--raw-warning-solid)";
  t["--warning-text"] = "var(--raw-warning-text)";
  t["--warning-on-solid"] = pickOnSolid(warning.solid);

  t["--info-surface"] = "var(--raw-info-surface)";
  t["--info-border"] = "var(--raw-info-border)";
  t["--info-solid"] = "var(--raw-info-solid)";
  t["--info-text"] = "var(--raw-info-text)";
  t["--info-on-solid"] = pickOnSolid(info.solid);

  // Borders
  t["--border-subtle"] = "var(--raw-neutral-6)";
  t["--border-default"] = "var(--raw-neutral-7)";
  t["--border-hover"] = "var(--raw-neutral-8)";
  t["--border-strong"] = isDark ? "var(--raw-neutral-9)" : "var(--raw-neutral-12)";
  t["--border-focus"] = "var(--raw-accent-8)";
  t["--border-width"] = "1px";
  t["--border-width-strong"] = traits.surface === "hard-offset" ? "2px" : "1.5px";

  // Elevation & Material (by traits.surface)
  if (traits.surface === "hairline") {
    t["--shadow-control"] = "none";
    t["--shadow-surface"] = "none";
    t["--shadow-popover"] = "none";
    t["--shadow-modal"] = "none";
    t["--backdrop-surface"] = "none";
    t["--backdrop-overlay"] = "none";
  } else if (traits.surface === "soft-elevated") {
    t["--shadow-control"] = "0 1px 2px rgba(0, 0, 0, 0.06)";
    t["--shadow-surface"] = isDark
      ? "0 2px 8px rgba(0, 0, 0, 0.32)"
      : "0 1px 3px rgba(0, 0, 0, 0.06), 0 4px 12px rgba(0, 0, 0, 0.04)";
    t["--shadow-popover"] = isDark
      ? "0 10px 30px rgba(0, 0, 0, 0.45)"
      : "0 8px 24px rgba(0, 0, 0, 0.12)";
    t["--shadow-modal"] = isDark
      ? "0 24px 56px rgba(0, 0, 0, 0.60)"
      : "0 20px 48px rgba(0, 0, 0, 0.18)";
    t["--backdrop-surface"] = "none";
    t["--backdrop-overlay"] = "blur(4px)";
  } else if (traits.surface === "hard-offset") {
    t["--shadow-control"] = "2px 2px 0px var(--border-strong)";
    t["--shadow-surface"] = "3px 3px 0px var(--border-strong)";
    t["--shadow-popover"] = "5px 5px 0px var(--border-strong)";
    t["--shadow-modal"] = "8px 8px 0px var(--border-strong)";
    t["--backdrop-surface"] = "none";
    t["--backdrop-overlay"] = "none";
  } else if (traits.surface === "glass") {
    t["--shadow-control"] = "0 1px 2px rgba(0, 0, 0, 0.12)";
    t["--shadow-surface"] = isDark
      ? "0 8px 28px rgba(0, 0, 0, 0.36)"
      : "0 8px 28px rgba(0, 0, 0, 0.16)";
    t["--shadow-popover"] = isDark
      ? "0 12px 36px rgba(0, 0, 0, 0.48)"
      : "0 12px 36px rgba(0, 0, 0, 0.22)";
    t["--shadow-modal"] = isDark
      ? "0 24px 60px rgba(0, 0, 0, 0.64)"
      : "0 24px 60px rgba(0, 0, 0, 0.32)";
    t["--backdrop-surface"] = "blur(14px) saturate(140%)";
    t["--backdrop-overlay"] = "blur(10px)";
  } else {
    // flat-tonal
    t["--shadow-control"] = "none";
    t["--shadow-surface"] = "none";
    t["--shadow-popover"] = "0 4px 12px rgba(0, 0, 0, 0.08)";
    t["--shadow-modal"] = "0 12px 32px rgba(0, 0, 0, 0.14)";
    t["--backdrop-surface"] = "none";
    t["--backdrop-overlay"] = "none";
  }
  t["--focus-ring"] = "0 0 0 2px var(--bg-surface), 0 0 0 4px var(--border-focus)";

  // Typography Roles
  t["--font-heading"] =
    typo.heading === t["--raw-font-serif"]
      ? "var(--raw-font-serif)"
      : typo.heading === t["--raw-font-sans"]
        ? "var(--raw-font-sans)"
        : typo.heading;
  t["--font-body"] = "var(--raw-font-sans)";
  t["--font-mono"] = "var(--raw-font-mono)";

  if (traits.labelStyle === "mono-caps") {
    t["--heading-weight"] = "600";
    t["--heading-tracking"] = "-0.025em";
    t["--label-font"] = "var(--font-mono)";
    t["--label-transform"] = "uppercase";
    t["--label-tracking"] = "0.06em";
  } else if (traits.labelStyle === "editorial") {
    t["--heading-weight"] = "500";
    t["--heading-tracking"] = "-0.03em";
    t["--label-font"] = "var(--font-mono)";
    t["--label-transform"] = "uppercase";
    t["--label-tracking"] = "0.08em";
  } else {
    t["--heading-weight"] = "600";
    t["--heading-tracking"] = "-0.02em";
    t["--label-font"] = "var(--font-body)";
    t["--label-transform"] = "none";
    t["--label-tracking"] = "0em";
  }

  t["--text-xs"] = "0.75rem";
  t["--text-sm"] = "0.875rem";
  t["--text-base"] = "1rem";
  t["--text-lg"] = "1.125rem";
  t["--text-xl"] = "1.25rem";
  t["--text-2xl"] = "1.5rem";
  t["--text-3xl"] = "1.875rem";
  t["--leading-tight"] = "1.2";
  t["--leading-normal"] = "1.5";
  t["--leading-relaxed"] = "1.7";

  // Geometry & Density
  if (traits.corners === "sharp") {
    t["--radius-control"] = "var(--raw-radius-xs)";
    t["--radius-surface"] = "var(--raw-radius-xs)";
    t["--radius-overlay"] = "var(--raw-radius-xs)";
    t["--radius-badge"] = "var(--raw-radius-xs)";
  } else if (traits.corners === "rounded") {
    t["--radius-control"] = "var(--raw-radius-md)";
    t["--radius-surface"] = "var(--raw-radius-lg)";
    t["--radius-overlay"] = "var(--raw-radius-lg)";
    t["--radius-badge"] = "var(--raw-radius-sm)";
  } else if (traits.corners === "pill") {
    t["--radius-control"] = "var(--raw-radius-full)";
    t["--radius-surface"] = "var(--raw-radius-lg)";
    t["--radius-overlay"] = "var(--raw-radius-lg)";
    t["--radius-badge"] = "var(--raw-radius-full)";
  } else {
    // subtle
    t["--radius-control"] = "var(--raw-radius-sm)";
    t["--radius-surface"] = "var(--raw-radius-md)";
    t["--radius-overlay"] = "var(--raw-radius-md)";
    t["--radius-badge"] = "var(--raw-radius-sm)";
  }

  if (traits.density === "compact") {
    t["--control-h-sm"] = "1.75rem";
    t["--control-h-md"] = "2rem";
    t["--control-h-lg"] = "2.375rem";
    t["--control-px-sm"] = "var(--raw-space-2)";
    t["--control-px-md"] = "var(--raw-space-3)";
    t["--control-px-lg"] = "var(--raw-space-4)";
    t["--space-gap"] = "var(--raw-space-2)";
    t["--space-card"] = "var(--raw-space-4)";
    t["--space-dialog"] = "var(--raw-space-5)";
    t["--space-section"] = "var(--raw-space-8)";
  } else if (traits.density === "spacious") {
    t["--control-h-sm"] = "2.25rem";
    t["--control-h-md"] = "2.75rem";
    t["--control-h-lg"] = "3.25rem";
    t["--control-px-sm"] = "var(--raw-space-3)";
    t["--control-px-md"] = "var(--raw-space-5)";
    t["--control-px-lg"] = "var(--raw-space-6)";
    t["--space-gap"] = "var(--raw-space-4)";
    t["--space-card"] = "var(--raw-space-6)";
    t["--space-dialog"] = "var(--raw-space-8)";
    t["--space-section"] = "var(--raw-space-12)";
  } else {
    // comfortable
    t["--control-h-sm"] = "2rem";
    t["--control-h-md"] = "2.375rem";
    t["--control-h-lg"] = "2.75rem";
    t["--control-px-sm"] = "var(--raw-space-3)";
    t["--control-px-md"] = "var(--raw-space-4)";
    t["--control-px-lg"] = "var(--raw-space-5)";
    t["--space-gap"] = "var(--raw-space-3)";
    t["--space-card"] = "var(--raw-space-5)";
    t["--space-dialog"] = "var(--raw-space-6)";
    t["--space-section"] = "var(--raw-space-10)";
  }

  // Motion
  if (traits.motion === "none") {
    t["--duration-fast"] = "0ms";
    t["--duration-normal"] = "0ms";
    t["--duration-overlay"] = "0ms";
    t["--ease-default"] = "linear";
    t["--ease-overlay"] = "linear";
    t["--motion-press-transform"] = "none";
    t["--motion-hover-transform"] = "none";
  } else if (traits.motion === "fluid") {
    t["--duration-fast"] = "140ms";
    t["--duration-normal"] = "220ms";
    t["--duration-overlay"] = "260ms";
    t["--ease-default"] = "cubic-bezier(0.16, 1, 0.3, 1)";
    t["--ease-overlay"] = "cubic-bezier(0.16, 1, 0.3, 1)";
    t["--motion-press-transform"] = "scale(0.98)";
    t["--motion-hover-transform"] = "translateY(-1px)";
  } else if (traits.motion === "spring") {
    t["--duration-fast"] = "180ms";
    t["--duration-normal"] = "280ms";
    t["--duration-overlay"] = "320ms";
    t["--ease-default"] = "cubic-bezier(0.22, 1.15, 0.36, 1)";
    t["--ease-overlay"] = "cubic-bezier(0.22, 1.15, 0.36, 1)";
    t["--motion-press-transform"] = "scale(0.97)";
    t["--motion-hover-transform"] = "translateY(-2px)";
  } else {
    // crisp
    t["--duration-fast"] = "80ms";
    t["--duration-normal"] = "140ms";
    t["--duration-overlay"] = "160ms";
    t["--ease-default"] = "cubic-bezier(0.2, 0, 0, 1)";
    t["--ease-overlay"] = "cubic-bezier(0.2, 0, 0, 1)";
    t["--motion-press-transform"] =
      traits.surface === "hard-offset" ? "translate(1px, 1px)" : "scale(0.985)";
    t["--motion-hover-transform"] = "none";
  }

  // Charts & Z-Index
  t["--chart-1"] = "var(--accent-solid)";
  t["--chart-2"] = "var(--info-solid)";
  t["--chart-3"] = "var(--success-solid)";
  t["--chart-4"] = "var(--warning-solid)";
  t["--chart-5"] = "var(--danger-solid)";
  t["--chart-6"] = isDark ? oklchToHex(0.66, 0.16, 305) : oklchToHex(0.52, 0.18, 305);
  t["--chart-grid"] = "var(--border-subtle)";
  t["--chart-axis"] = "var(--fg-muted)";

  t["--z-sticky"] = "1100";
  t["--z-overlay"] = "1200";
  t["--z-modal"] = "1300";
  t["--z-popover"] = "1400";
  t["--z-toast"] = "1500";
  t["--z-tooltip"] = "1600";

  // ---- Tier 3: Radix Component Contract (ONLY Tier 2 references!) ----
  // Button
  t["--btn-radius"] = "var(--radius-control)";
  t["--btn-font"] = traits.labelStyle === "mono-caps" ? "var(--font-mono)" : "var(--font-body)";
  t["--btn-weight"] = "500";

  if (traits.ctaStrategy === "ink") {
    t["--btn-primary-bg"] = "var(--bg-inverse)";
    t["--btn-primary-bg-hover"] = "var(--bg-inverse-hover)";
    t["--btn-primary-fg"] = "var(--fg-inverse)";
    t["--btn-primary-border"] = traits.surface === "hard-offset" ? "var(--border-strong)" : "var(--bg-inverse)";
    t["--btn-secondary-bg"] = "var(--bg-interactive)";
    t["--btn-secondary-bg-hover"] = "var(--bg-interactive-hover)";
    t["--btn-secondary-fg"] = "var(--fg-default)";
    t["--btn-secondary-border"] = "var(--border-default)";
  } else if (traits.ctaStrategy === "tinted") {
    t["--btn-primary-bg"] = "var(--accent-subtle)";
    t["--btn-primary-bg-hover"] = "var(--accent-subtle-hover)";
    t["--btn-primary-fg"] = "var(--accent-text)";
    t["--btn-primary-border"] = "var(--accent-border)";
    t["--btn-secondary-bg"] = "var(--bg-interactive)";
    t["--btn-secondary-bg-hover"] = "var(--bg-interactive-hover)";
    t["--btn-secondary-fg"] = "var(--fg-default)";
    t["--btn-secondary-border"] = "var(--border-default)";
  } else {
    // accent
    t["--btn-primary-bg"] = "var(--accent-solid)";
    t["--btn-primary-bg-hover"] = "var(--accent-solid-hover)";
    t["--btn-primary-fg"] = "var(--accent-on-solid)";
    t["--btn-primary-border"] = traits.surface === "hard-offset" ? "var(--border-strong)" : "var(--accent-solid)";
    t["--btn-secondary-bg"] = "var(--accent-subtle)";
    t["--btn-secondary-bg-hover"] = "var(--accent-subtle-hover)";
    t["--btn-secondary-fg"] = "var(--accent-text)";
    t["--btn-secondary-border"] = "var(--accent-border)";
  }
  t["--btn-primary-shadow"] = "var(--shadow-control)";

  t["--btn-outline-bg"] = "transparent";
  t["--btn-outline-bg-hover"] = "var(--bg-interactive)";
  t["--btn-outline-fg"] = "var(--fg-default)";
  t["--btn-outline-border"] = traits.surface === "hard-offset" ? "var(--border-strong)" : "var(--border-default)";

  t["--btn-ghost-bg"] = "transparent";
  t["--btn-ghost-bg-hover"] = "var(--bg-interactive)";
  t["--btn-ghost-fg"] = "var(--fg-default)";

  t["--btn-danger-bg"] = "var(--danger-solid)";
  t["--btn-danger-bg-hover"] = "var(--danger-hover)";
  t["--btn-danger-fg"] = "var(--danger-on-solid)";
  t["--btn-danger-border"] = "var(--danger-solid)";

  // Card
  t["--card-bg"] = "var(--bg-surface)";
  t["--card-fg"] = "var(--fg-default)";
  t["--card-border"] =
    traits.surface === "hard-offset"
      ? "var(--border-strong)"
      : traits.surface === "hairline"
        ? "var(--border-default)"
        : traits.surface === "glass"
          ? isDark
            ? "rgba(255, 255, 255, 0.14)"
            : "rgba(255, 255, 255, 0.55)"
          : "var(--border-subtle)";
  t["--card-border-width"] = "var(--border-width)";
  t["--card-shadow"] = "var(--shadow-surface)";
  t["--card-backdrop"] = "var(--backdrop-surface)";
  t["--card-radius"] = "var(--radius-surface)";
  t["--card-padding"] = "var(--space-card)";

  // Input / Select / Textarea
  t["--input-bg"] = "var(--bg-surface)";
  t["--input-bg-hover"] = "var(--bg-subtle)";
  t["--input-fg"] = "var(--fg-default)";
  t["--input-placeholder"] = "var(--fg-muted)";
  t["--input-border"] = traits.surface === "hard-offset" ? "var(--border-strong)" : "var(--border-default)";
  t["--input-border-hover"] = "var(--border-hover)";
  t["--input-border-focus"] = "var(--border-focus)";
  t["--input-radius"] = "var(--radius-control)";

  // Radix Controls
  t["--control-track-bg"] = "var(--bg-interactive)";
  t["--control-track-border"] =
    traits.surface === "hard-offset" ? "var(--border-strong)" : "var(--border-default)";
  t["--control-checked-bg"] = "var(--accent-solid)";
  t["--control-checked-border"] = "var(--accent-solid)";
  t["--control-indicator-fg"] = "var(--accent-on-solid)";
  t["--control-thumb-bg"] = "var(--bg-surface)";
  t["--control-thumb-border"] = "var(--border-default)";

  // Navigation
  t["--nav-height"] =
    traits.density === "compact" ? "3.25rem" : traits.density === "spacious" ? "4.25rem" : "3.75rem";
  if (traits.navStyle === "inverse") {
    t["--nav-bg"] = "var(--bg-inverse)";
    t["--nav-fg"] = "var(--fg-inverse)";
    t["--nav-border"] = "var(--bg-inverse)";
    t["--nav-item-hover-bg"] = "var(--bg-inverse-subtle)";
    t["--nav-item-active-bg"] = "var(--accent-solid)";
    t["--nav-item-active-fg"] = "var(--accent-on-solid)";
  } else if (traits.navStyle === "tinted") {
    t["--nav-bg"] = "var(--accent-subtle)";
    t["--nav-fg"] = "var(--fg-default)";
    t["--nav-border"] = "var(--accent-border)";
    t["--nav-item-hover-bg"] = "var(--accent-subtle-hover)";
    t["--nav-item-active-bg"] = "var(--accent-solid)";
    t["--nav-item-active-fg"] = "var(--accent-on-solid)";
  } else if (traits.navStyle === "canvas") {
    t["--nav-bg"] = "var(--bg-canvas)";
    t["--nav-fg"] = "var(--fg-default)";
    t["--nav-border"] = "var(--border-subtle)";
    t["--nav-item-hover-bg"] = "var(--bg-interactive)";
    t["--nav-item-active-bg"] = "var(--accent-subtle)";
    t["--nav-item-active-fg"] = "var(--accent-text)";
  } else {
    // surface
    t["--nav-bg"] = "var(--bg-surface)";
    t["--nav-fg"] = "var(--fg-default)";
    t["--nav-border"] = "var(--border-subtle)";
    t["--nav-item-hover-bg"] = "var(--bg-interactive)";
    t["--nav-item-active-bg"] = "var(--accent-subtle)";
    t["--nav-item-active-fg"] = "var(--accent-text)";
  }

  // Tabs & Accordion
  t["--tabs-list-bg"] = "var(--bg-sunken)";
  t["--tabs-list-border"] = "var(--border-subtle)";
  t["--tabs-trigger-fg"] = "var(--fg-muted)";
  t["--tabs-trigger-active-bg"] = "var(--bg-surface)";
  t["--tabs-trigger-active-fg"] = "var(--fg-default)";
  t["--tabs-indicator"] = "var(--accent-solid)";

  // Dialog / Sheet / AlertDialog
  t["--dialog-bg"] = "var(--bg-surface)";
  t["--dialog-fg"] = "var(--fg-default)";
  t["--dialog-border"] =
    traits.surface === "hard-offset" || traits.surface === "hairline"
      ? "var(--border-strong)"
      : "var(--border-default)";
  t["--dialog-shadow"] = "var(--shadow-modal)";
  t["--dialog-scrim"] = "var(--bg-scrim)";
  t["--dialog-backdrop"] = "var(--backdrop-overlay)";
  t["--dialog-radius"] = "var(--radius-overlay)";
  t["--dialog-padding"] = "var(--space-dialog)";

  // Popover / DropdownMenu / Select Content / ContextMenu
  t["--popover-bg"] = "var(--bg-surface)";
  t["--popover-fg"] = "var(--fg-default)";
  t["--popover-border"] =
    traits.surface === "hard-offset" || traits.surface === "hairline"
      ? "var(--border-strong)"
      : "var(--border-default)";
  t["--popover-shadow"] = "var(--shadow-popover)";
  t["--popover-backdrop"] = "var(--backdrop-surface)";
  t["--popover-radius"] = "var(--radius-overlay)";
  t["--popover-item-highlighted-bg"] = "var(--accent-subtle)";
  t["--popover-item-highlighted-fg"] = "var(--accent-text)";

  // Tooltip
  t["--tooltip-bg"] = "var(--bg-inverse)";
  t["--tooltip-fg"] = "var(--fg-inverse)";
  t["--tooltip-radius"] = "var(--radius-control)";

  // Badge & Table
  t["--badge-bg"] = "var(--bg-interactive)";
  t["--badge-fg"] = "var(--fg-default)";
  t["--badge-border"] = "var(--border-subtle)";
  t["--badge-accent-bg"] = "var(--accent-subtle)";
  t["--badge-accent-fg"] = "var(--accent-text)";
  t["--badge-radius"] = "var(--radius-badge)";
  t["--badge-font"] = "var(--label-font)";

  t["--table-header-bg"] = "var(--bg-subtle)";
  t["--table-header-fg"] = "var(--fg-muted)";
  t["--table-row-hover"] = "var(--bg-interactive)";
  t["--table-border"] = "var(--border-subtle)";

  // Apply explicit overrides if provided
  const modeOverrides = isDark ? dna.overrides?.dark : dna.overrides?.light;
  if (modeOverrides && typeof modeOverrides === "object") {
    for (const [k, v] of Object.entries(modeOverrides)) {
      if (typeof v === "string" && k.startsWith("--")) t[k] = v;
    }
  }

  return t;
}

/**
 * Compile a `dsv-dna-v2` JSON object directly into a raw token map without
 * CSS string serialization, dark diffing, regex parsing, or linting (<0.2ms).
 * Used by the 60fps Studio live preview path.
 * @param {Record<string, any>} dna
 * @param {boolean | null} [isDarkOverride=null]
 * @returns {Record<string, string>}
 */
export function compileDnaTokens(dna, isDarkOverride = null) {
  const isDark = typeof isDarkOverride === "boolean" ? isDarkOverride : dna?.mode === "dark";
  return buildModeTokens(dna ?? {}, isDark);
}

/**
 * Compile a `dsv-dna-v2` JSON object into a complete v2 CSS stylesheet.
 * Primary `mode` is emitted in `:root`; for light-first systems, `.dark` holds
 * only the differing dark-mode overrides.
 * @param {Record<string, any>} dna
 * @returns {string}
 */
export function compileDnaToCss(dna) {
  const primaryDark = dna?.mode === "dark";
  const baseTokens = buildModeTokens(dna ?? {}, primaryDark);
  const lines = Object.entries(baseTokens).map(([k, v]) => `  ${k}: ${v};`);
  let out = `:root {\n${lines.join("\n")}\n}\n`;

  if (!primaryDark) {
    const darkTokens = buildModeTokens(dna ?? {}, true);
    const diff = Object.entries(darkTokens)
      .filter(([k, v]) => baseTokens[k] !== v)
      .map(([k, v]) => `  ${k}: ${v};`);
    if (diff.length) {
      out += `\n.dark {\n${diff.join("\n")}\n}\n`;
    }
  }

  return out;
}

/**
 * Detect whether a resolved token map represents a dark theme based on `--bg-canvas`.
 * @param {Map<string, string> | Record<string, string>} tokenMap
 * @returns {boolean}
 */
export function isDarkTokenMap(tokenMap) {
  const resolved = resolveTokenMap(tokenMap);
  const bg = resolved.get("--bg-canvas") ?? resolved.get("--bg-surface");
  if (!bg) return false;
  const lum = relativeLuminance(bg);
  return lum != null && lum < 0.25;
}

/**
 * Extract a seed `dsv-dna-v2` object from any existing DesignSystem (even raw CSS).
 * Lets the live DNA Studio initialize from imported CSS systems with one click.
 * @param {Record<string, any>} system
 * @returns {Record<string, any>}
 */
export function extractSeedDnaFromSystem(system) {
  if (system?.dna && typeof system.dna === "object") {
    return {
      format: "dsv-dna-v2",
      slug: system.dna.slug ?? system.slug ?? "custom-system",
      name: system.dna.name ?? system.name ?? "Custom System",
      mode: system.dna.mode === "dark" ? "dark" : "light",
      traits: { ...DEFAULTS.traits, ...(system.dna.traits ?? {}) },
      seeds: {
        neutral: { ...DEFAULTS.seeds.neutral, ...(system.dna.seeds?.neutral ?? {}) },
        accent: system.dna.seeds?.accent ?? DEFAULTS.seeds.accent,
        info: system.dna.seeds?.info ?? DEFAULTS.seeds.info,
        success: system.dna.seeds?.success ?? DEFAULTS.seeds.success,
        warning: system.dna.seeds?.warning ?? DEFAULTS.seeds.warning,
        danger: resolveDangerSeed(
          system.dna.seeds?.accent ?? DEFAULTS.seeds.accent,
          system.dna.seeds?.danger,
        ),
      },
      typography: { ...DEFAULTS.typography, ...(system.dna.typography ?? {}) },
      ...(system.dna.overrides ? { overrides: system.dna.overrides } : {}),
    };
  }

  const rawMap = new Map();
  for (const g of system?.groups ?? []) {
    for (const tok of g.tokens ?? []) rawMap.set(tok.name, tok.value);
  }
  const resolved = resolveTokenMap(rawMap);
  const dark = isDarkTokenMap(resolved);

  const pickHex = (keys, fallback) => {
    for (const k of keys) {
      const v = resolved.get(k);
      if (v && parseHex(v)) return v.trim();
    }
    return fallback;
  };

  const bgHex = pickHex(["--bg-canvas", "--raw-neutral-1", "--bg-surface"], dark ? "#14161c" : "#f6f7f9");
  const bgOklch = hexToOklch(bgHex);
  const accentHex = pickHex(["--accent-solid", "--raw-accent-9"], DEFAULTS.seeds.accent);
  const dangerHex = pickHex(["--danger-solid", "--raw-danger-solid"], resolveDangerSeed(accentHex));
  const infoHex = pickHex(["--info-solid", "--raw-info-solid"], DEFAULTS.seeds.info);
  const successHex = pickHex(["--success-solid", "--raw-success-solid"], DEFAULTS.seeds.success);
  const warningHex = pickHex(["--warning-solid", "--raw-warning-solid"], DEFAULTS.seeds.warning);

  const shadowSurface = (resolved.get("--shadow-surface") ?? "").toLowerCase();
  const backdropSurface = (resolved.get("--backdrop-surface") ?? "").toLowerCase();
  let surface = DEFAULTS.traits.surface;
  if (backdropSurface.includes("blur(")) surface = "glass";
  else if (/\d+px\s+\d+px\s+0px/.test(shadowSurface)) surface = "hard-offset";
  else if (shadowSurface && shadowSurface !== "none") surface = "soft-elevated";
  else if (shadowSurface === "none") surface = "hairline";

  const radiusControl = (resolved.get("--radius-control") ?? "").trim();
  let corners = DEFAULTS.traits.corners;
  if (radiusControl === "0px" || radiusControl === "2px") corners = "sharp";
  else if (radiusControl === "9999px") corners = "pill";
  else if (radiusControl === "8px" || radiusControl === "12px") corners = "rounded";

  const headingFont = resolved.get("--font-heading") ?? DEFAULTS.typography.heading;
  const bodyFont = resolved.get("--font-body") ?? DEFAULTS.typography.body;
  const monoFont = resolved.get("--font-mono") ?? DEFAULTS.typography.mono;

  return {
    format: "dsv-dna-v2",
    slug: system?.slug ?? "custom-system",
    name: system?.name ?? "Custom System",
    mode: dark ? "dark" : "light",
    traits: {
      ...DEFAULTS.traits,
      surface,
      corners,
    },
    seeds: {
      neutral: {
        hue: Math.round(bgOklch.H),
        chroma: Number(clamp(bgOklch.C, 0, 0.025).toFixed(3)),
      },
      accent: accentHex,
      danger: dangerHex,
      info: infoHex,
      success: successHex,
      warning: warningHex,
    },
    typography: {
      heading: headingFont,
      body: bodyFont,
      mono: monoFont,
    },
  };
}

/**
 * Return the copyable AI prompt that instructs any LLM to output a `dsv-dna-v2` JSON.
 * @returns {string}
 */
export function buildAiPrompt() {
  return `Generate a distinctive, opinionated design system in the \`dsv-dna-v2\` JSON format (NOT raw CSS).
Return ONLY a single valid JSON object matching this exact contract:

{
  "format": "dsv-dna-v2",
  "thesis": {
    "metaphor": "Concrete physical/editorial/industrial reference (e.g. Braun Dieter Rams instrument, Risograph zine, Swiss architectural monograph)",
    "surface": "Why this surface material and border contrast belong to the metaphor",
    "palette": "Why this neutral temperature and accent color belong together",
    "type": "Why this 3-role typography pairing creates hierarchy"
  },
  "slug": "kebab-case-slug",
  "name": "Human Readable Name",
  "mode": "light" | "dark",
  "traits": {
    "surface": "flat-tonal" | "hairline" | "soft-elevated" | "hard-offset" | "glass",
    "ctaStrategy": "accent" | "ink" | "tinted",
    "navStyle": "canvas" | "surface" | "inverse" | "tinted",
    "corners": "sharp" | "subtle" | "rounded" | "pill",
    "density": "compact" | "comfortable" | "spacious",
    "motion": "none" | "crisp" | "fluid" | "spring",
    "labelStyle": "plain" | "mono-caps" | "editorial"
  },
  "seeds": {
    "neutral": { "hue": 0..360, "chroma": 0.004..0.025 },
    "accent": "#RRGGBB",
    "info": "#RRGGBB",
    "danger": "#RRGGBB",
    "success": "#RRGGBB",
    "warning": "#RRGGBB"
  },
  "typography": {
    "heading": "'Font Name', fallback, serif|sans-serif",
    "body": "'Font Name', -apple-system, BlinkMacSystemFont, sans-serif",
    "mono": "'Mono Font', ui-monospace, monospace"
  },
  "overrides": {
    "light": { "--token-name": "surgical-value" },
    "dark": { "--token-name": "surgical-value" }
  }
}

Strict Aesthetic & Technical Rules:
1. NO "statistical average SaaS": Never produce generic startup blue/purple glassmorphism or safe neutral-gray defaults. Commit to a bold, coherent \`thesis\` first.
2. BANNED 12 Tailwind cliché hexes (NEVER use these exact values): #6366F1, #8B5CF6, #A855F7, #3B82F6, #06B6D4, #10B981, #F59E0B, #EF4444, #EC4899, #14B8A6, #0EA5E9, #22C55E. Craft bespoke OKLCH-informed hex seeds instead.
3. Typography has exactly 3 roles: heading, body, mono. Use real Google Fonts or crisp system stacks. Do not invent a 4th font role.
4. Keep \`seeds.neutral.chroma\` subtle (0.004–0.022): warm paper/stone (~35–85°), botanical/sage (~95–145°), cool slate/steel (~215–255°).
5. Keep \`seeds.accent\` and \`seeds.danger\` at least 22° apart in OKLCH hue so primary CTAs never visually collide with destructive actions.
6. Use 1–4 surgical \`overrides\` (optional) for signature details (e.g. a crisp \`--card-border\`, custom \`--heading-tracking\`, or distinctive \`--bg-canvas\`), not 50 redundant overrides.

Self-Check Gate (verify before responding):
- Does \`thesis\` clearly justify the traits, seeds, and typography?
- Are all hex seeds free of the 12 banned Tailwind hexes?
- Is Accent vs Danger hue separation >= 22°?
- Is the output ONLY a single valid JSON object (no markdown commentary outside JSON)?`;
}
