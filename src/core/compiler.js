// Deterministic DNA JSON → v2 CSS compiler + pure-JS OKLCH color math.
// Zero external dependencies; runs identically in Node, Vite, and browsers.

import { apcaContrast, apcaLc, compositeOverHex } from "./contrast.js";

export { apcaContrast, apcaLc };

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
 * Check whether `fgHex` passes both WCAG 2.1 ratio and APCA `|Lc|` against `bgHex`.
 * @param {string} fgHex
 * @param {string} bgHex
 * @param {number} [minWcag=4.5]
 * @param {number} [minLc=60]
 * @returns {boolean}
 */
export function passesDualContrast(fgHex, bgHex, minWcag = 4.5, minLc = 60) {
  const wcag = contrastRatio(fgHex, bgHex) ?? 0;
  const lc = apcaLc(fgHex, bgHex) ?? 0;
  return wcag >= minWcag && lc >= minLc;
}

/**
 * Choose `#FFFFFF` or `#111214` using the dual WCAG >= 4.5 + APCA |Lc| >= 60 lock.
 * @param {string} bgHex
 * @returns {string}
 */
export function pickOnSolid(bgHex) {
  const cWhite = contrastRatio("#FFFFFF", bgHex) ?? 0;
  const cDark = contrastRatio("#111214", bgHex) ?? 0;
  const lcWhite = apcaLc("#FFFFFF", bgHex) ?? 0;
  const lcDark = apcaLc("#111214", bgHex) ?? 0;

  const whiteOk = cWhite >= 4.5 && lcWhite >= 60;
  const darkOk = cDark >= 4.5 && lcDark >= 60;
  if (whiteOk !== darkOk) return whiteOk ? "#FFFFFF" : "#111214";
  if (whiteOk && darkOk) {
    if (lcWhite !== lcDark) return lcWhite > lcDark ? "#FFFFFF" : "#111214";
    return cWhite >= cDark ? "#FFFFFF" : "#111214";
  }

  const scoreWhite = Math.min(cWhite / 4.5, lcWhite / 60);
  const scoreDark = Math.min(cDark / 4.5, lcDark / 60);
  if (scoreWhite !== scoreDark) return scoreWhite > scoreDark ? "#FFFFFF" : "#111214";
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

/**
 * Solve for an OKLCH hex color at a fixed hue/chroma that hits `targetRatio`
 * WCAG 2.1 contrast against `refBgHex` (darker in light mode, lighter in dark mode).
 * Uses a 14-step binary search over OKLCH lightness.
 * @param {string} refBgHex
 * @param {number} targetRatio
 * @param {number} hue
 * @param {number} chroma
 * @param {boolean} isDark
 * @returns {string}
 */
export function solveContrastHex(refBgHex, targetRatio, hue, chroma, isDark) {
  const refL = hexToOklch(refBgHex).L;
  let lo = isDark ? refL : 0.05;
  let hi = isDark ? 0.98 : refL;
  for (let i = 0; i < 14; i++) {
    const mid = (lo + hi) * 0.5;
    const ratio = contrastRatio(oklchToHex(mid, chroma, hue), refBgHex) ?? 1;
    if (isDark) {
      if (ratio < targetRatio) lo = mid;
      else hi = mid;
    } else {
      if (ratio < targetRatio) hi = mid;
      else lo = mid;
    }
  }
  const finalL = isDark ? hi : lo;
  return oklchToHex(finalL, chroma, hue);
}

/**
 * Solve for an OKLCH hex color at a fixed hue/chroma passing BOTH WCAG `targetRatio`
 * and APCA `|Lc| >= targetLc` against every background in `refBgs`.
 * When `startL` is given, preserves it if already compliant, otherwise steps away
 * from the background lightness (`+0.004` in dark mode, `-0.004` in light mode).
 * @param {string | string[]} refBgs
 * @param {number} targetRatio
 * @param {number} targetLc
 * @param {number} hue
 * @param {number} chroma
 * @param {boolean} isDark
 * @param {number | null} [startL=null]
 * @returns {string}
 */
export function solveDualContrastHex(refBgs, targetRatio, targetLc, hue, chroma, isDark, startL = null) {
  const bgs = (Array.isArray(refBgs) ? refBgs : [refBgs]).filter(Boolean);
  if (!bgs.length) return oklchToHex(startL ?? (isDark ? 0.9 : 0.2), chroma, hue);
  const ok = (hex) => bgs.every((bg) => passesDualContrast(hex, bg, targetRatio, targetLc));
  const dir = isDark ? 1 : -1;

  if (startL != null) {
    const init = oklchToHex(clamp(startL, 0, 1), chroma, hue);
    if (ok(init)) return init;
    for (let l = clamp(startL, 0, 1); l >= -1e-9 && l <= 1 + 1e-9; l += dir * 0.004) {
      const hex = oklchToHex(clamp(l, 0, 1), chroma, hue);
      if (ok(hex)) return hex;
    }
  } else {
    const bgLs = bgs.map((b) => hexToOklch(b).L);
    const edgeL = isDark ? Math.max(...bgLs) : Math.min(...bgLs);
    for (let l = edgeL; l >= -1e-9 && l <= 1 + 1e-9; l += dir * 0.004) {
      const hex = oklchToHex(clamp(l, 0, 1), chroma, hue);
      if (ok(hex)) return hex;
    }
  }

  const extreme = oklchToHex(isDark ? 0.99 : 0.05, chroma, hue);
  return ok(extreme) ? extreme : oklchToHex(isDark ? 1 : 0, 0, 0);
}

const minWcagOver = (fgHex, bgs) =>
  Math.min(...bgs.map((bg) => contrastRatio(fgHex, bg) ?? 0));

// Steps 6–12 of the neutral scale; 6–8 and 11–12 are re-solved for contrast anyway.
const NEUTRAL_TAIL_LIGHT = [0.870, 0.785, 0.635, 0.285, 0.220, 0.455, 0.195];
const NEUTRAL_TAIL_DARK = [0.275, 0.345, 0.460, 0.560, 0.620, 0.745, 0.945];

const DEFAULT_CANVAS_L = { light: 0.955, lightSpecular: 0.944, dark: 0.14 };
/** Explicit `seeds.neutral.canvasL` bounds per mode. */
export const CANVAS_L_RANGE = {
  light: [0.93, 1],
  // specular needs headroom below white for its catch-light, glass for its white veil
  lightLayered: [0.93, 0.95],
  dark: [0, 0.22],
};

/**
 * Canvas lightness for one compiled mode. An explicit `seeds.neutral.canvasL` only
 * drives the DNA's primary mode: the derived opposite mode keeps its default.
 * @param {Record<string, any>} dna
 * @param {boolean} isDark
 * @param {string} surface
 * @returns {{ L: number, explicit: boolean }}
 */
export function resolveCanvasL(dna, isDark, surface) {
  const raw = dna?.seeds?.neutral?.canvasL;
  const explicit =
    typeof raw === "number" && Number.isFinite(raw) && (dna?.mode === "dark") === isDark;
  if (isDark) {
    return { L: explicit ? clamp(raw, ...CANVAS_L_RANGE.dark) : DEFAULT_CANVAS_L.dark, explicit };
  }
  const layered = surface === "specular" || surface === "glass";
  if (!explicit) {
    return { L: surface === "specular" ? DEFAULT_CANVAS_L.lightSpecular : DEFAULT_CANVAS_L.light, explicit };
  }
  return { L: clamp(raw, ...(layered ? CANVAS_L_RANGE.lightLayered : CANVAS_L_RANGE.light)), explicit };
}

// Tonal cards and table headers sit on --bg-subtle over the canvas; the linter
// flags anything closer than 0.025 ΔL, so the ladder keeps a margin above that.
const MIN_TONAL_DL = 0.03;

/**
 * Canvas-relative neutral lightness ladder (steps 1–12 plus the dark-only subtle /
 * sunken roles). Light: subtle sits above the canvas while there is room below
 * the surface, otherwise below it; sunken and interactive fills always step down.
 * Dark: surface, subtle and interactive fills step up, sunken steps down until
 * the canvas reaches black, where it stays flush rather than turning lighter.
 * @param {number} c canvas OKLCH L
 * @param {boolean} isDark
 * @param {boolean} isLightSpecular
 */
/**
 * Hex at `L` (or nudged further from the canvas) whose 8-bit value still sits at least
 * `MIN_TONAL_DL - 0.003` from `canvasHex`. Near black, sRGB quantization swallows
 * OKLCH steps (L 0.055 and 0.09 both land on #01–#02), so the target is checked on
 * the emitted hex, not on the nominal lightness.
 */
function separatedFrom(canvasHex, L, C, H) {
  const canvasL = hexToOklch(canvasHex).L;
  const dir = L >= canvasL ? 1 : -1;
  let l = L;
  let hex = oklchToHex(l, C, H);
  while (Math.abs(hexToOklch(hex).L - canvasL) < MIN_TONAL_DL - 0.003 && l > 0 && l < 1) {
    l = clamp(l + dir * 0.002, 0, 1);
    hex = oklchToHex(l, C, H);
  }
  return hex;
}

function neutralLadder(c, isDark, isLightSpecular) {
  if (isDark) {
    const surfaceL = Math.max(c + 0.048, 0.14);
    return {
      L: [c, surfaceL, surfaceL + 0.04, surfaceL + 0.08, surfaceL + 0.12, ...NEUTRAL_TAIL_DARK],
      surfaceL,
      subtleL: Math.max(c + MIN_TONAL_DL, 0.09),
      sunkenL: c >= 0.04 ? c - 0.028 : c,
    };
  }
  let surfaceL = 1;
  let subtleL;
  let down;
  if (isLightSpecular) {
    // Specular cards always carry a shadow, so its subtle step only needs to read as a mid-step.
    surfaceL = Math.min(0.975, c + 0.03);
    subtleL = c + 0.016;
    down = [0.019, 0.052, 0.089];
  } else if (surfaceL - c >= MIN_TONAL_DL - 1e-9) {
    subtleL = Math.min(surfaceL, c + Math.max(MIN_TONAL_DL, (surfaceL - c) / 2));
    down = [0.03, 0.063, 0.1];
  } else {
    subtleL = c - MIN_TONAL_DL;
    down = [0.06, 0.093, 0.13];
  }
  return {
    L: [c, subtleL, c - down[0], c - down[1], c - down[2], ...NEUTRAL_TAIL_LIGHT],
    surfaceL,
    subtleL,
    sunkenL: c - down[0],
  };
}

const ACCENT_L_LIGHT_1_8 = [0.985, 0.960, 0.920, 0.875, 0.820, 0.770, 0.680, 0.590];
const ACCENT_C_LIGHT_1_8 = [0.08, 0.16, 0.28, 0.40, 0.52, 0.58, 0.72, 0.88];

const ACCENT_L_DARK_1_8 = [0.16, 0.20, 0.25, 0.29, 0.34, 0.38, 0.46, 0.54];
const ACCENT_C_DARK_1_8 = [0.18, 0.26, 0.38, 0.48, 0.56, 0.62, 0.74, 0.88];

function buildNeutralScale(hue, chroma, isDark, L, refBgs, borderBgs) {
  const baseC = isDark ? chroma * 0.85 : chroma;
  const scale = L.map((l, idx) => {
    const step = idx + 1;
    const c = step >= 11 ? baseC * 0.4 : baseC;
    return oklchToHex(l, c, hue);
  });
  const canvasHex = scale[0];
  // Borders sit on the canvas (nav, tables) as well as on surfaces: solve against each
  // and keep the one furthest from the backgrounds, so every pairing clears the ratio.
  const solveBorder = (ratio) =>
    borderBgs
      .map((bg) => solveContrastHex(bg, ratio, hue, baseC, isDark))
      .reduce((a, b) => {
        const la = hexToOklch(a).L;
        const lb = hexToOklch(b).L;
        return (isDark ? lb > la : lb < la) ? b : a;
      });
  if (isDark) {
    scale[5] = solveBorder(1.22);
    scale[6] = solveBorder(1.45);
    scale[7] = solveBorder(1.90);
  } else {
    scale[5] = solveBorder(1.20);
    scale[6] = solveBorder(1.42);
    scale[7] = solveBorder(1.85);
  }
  // Steps 11/12 also serve as inverse fills under canvas-coloured text. APCA is
  // polarity-sensitive, so the reversed pair is solved for as well.
  const solveInk = (targetLc, startL) => {
    const c = baseC * 0.4;
    let hex = solveDualContrastHex(refBgs, 4.5, targetLc, hue, c, isDark, startL);
    let l = hexToOklch(hex).L;
    const dir = isDark ? 1 : -1;
    while (!passesDualContrast(canvasHex, hex, 4.5, targetLc) && l > 0 && l < 1) {
      l = clamp(l + dir * 0.004, 0, 1);
      hex = oklchToHex(l, c, hue);
    }
    return hex;
  };
  scale[11] = solveInk(75, L[11]);
  scale[10] = solveInk(60, L[10]);
  if (minWcagOver(scale[10], refBgs) > minWcagOver(scale[11], refBgs)) {
    scale[11] = scale[10];
  }
  return scale;
}

function ensureTextContrast(L, C, H, refBgOrBgs, isDark, targetWcag = 4.6, targetLc = 60) {
  const bgs = (Array.isArray(refBgOrBgs) ? refBgOrBgs : [refBgOrBgs]).filter(Boolean);
  let curL = clamp(L, 0.08, 0.98);
  let hex = oklchToHex(curL, C, H);
  for (let i = 0; i < 65; i++) {
    if (bgs.every((bg) => passesDualContrast(hex, bg, targetWcag, targetLc))) return hex;
    curL = isDark ? Math.min(0.98, curL + 0.015) : Math.max(0.08, curL - 0.015);
    hex = oklchToHex(curL, C, H);
  }
  return hex;
}

function ensureSolidContrast(L, C, H, targetWcag = 4.6, targetLc = 60) {
  let curL = L;
  let hex = oklchToHex(curL, C, H);
  for (let i = 0; i < 65; i++) {
    if (
      passesDualContrast("#FFFFFF", hex, targetWcag, targetLc) ||
      passesDualContrast("#111214", hex, targetWcag, targetLc)
    ) {
      return { hex, L: curL };
    }
    const cWhite = contrastRatio("#FFFFFF", hex) ?? 0;
    const lcWhite = apcaLc("#FFFFFF", hex) ?? 0;
    const cDark = contrastRatio("#111214", hex) ?? 0;
    const lcDark = apcaLc("#111214", hex) ?? 0;
    const readyWhite = Math.min(cWhite / targetWcag, lcWhite / targetLc);
    const readyDark = Math.min(cDark / targetWcag, lcDark / targetLc);
    curL = readyWhite >= readyDark ? Math.max(0.20, curL - 0.015) : Math.min(0.95, curL + 0.015);
    hex = oklchToHex(curL, C, H);
  }
  return { hex, L: curL };
}

/**
 * Solve a hover fill for `solidHex`: at least 0.04 OKLCH L away from it while keeping
 * `onSolidHex` readable on it. Tries the conventional direction first, then moves away
 * from the on-colour, and only then towards it (e.g. a near-black fill under white text).
 * @param {string} solidHex
 * @param {string} onSolidHex
 * @param {number} solidL
 * @param {number} C
 * @param {number} H
 * @param {boolean} isDark
 * @param {number} [minWcag=4.6]
 * @param {number} [minLc=60]
 * @returns {string}
 */
export function solveHoverHex(solidHex, onSolidHex, solidL, C, H, isDark, minWcag = 4.6, minLc = 60) {
  const baseL = hexToOklch(solidHex).L;
  const ok = (hex) =>
    Math.abs(hexToOklch(hex).L - baseL) >= 0.04 && passesDualContrast(onSolidHex, hex, minWcag, minLc);
  const preferred = oklchToHex(clamp(solidL + (isDark ? 0.06 : -0.06), 0, 1), C, H);
  if (ok(preferred)) return preferred;
  const away = onSolidHex.toUpperCase() === "#FFFFFF" ? -1 : 1;
  for (const dir of [away, -away]) {
    for (let d = 0.04; d <= 1; d += 0.01) {
      const l = baseL + dir * d;
      if (l < 0 || l > 1) break;
      const hex = oklchToHex(l, C, H);
      if (ok(hex)) return hex;
    }
  }
  return solidHex;
}

function buildAccentScale(seedHex, isDark, refBgs, darkLift = 0) {
  const { L: Ls, C: Cs, H: Hs } = hexToOklch(seedHex);
  const bgs = Array.isArray(refBgs) ? refBgs : [refBgs];
  const scale = new Array(12);
  if (!isDark) {
    for (let i = 0; i < 8; i++) {
      scale[i] = oklchToHex(ACCENT_L_LIGHT_1_8[i], Cs * ACCENT_C_LIGHT_1_8[i], Hs);
    }
    const cand = oklchToHex(Ls, Cs, Hs);
    let solidL = Ls;
    if (passesDualContrast("#FFFFFF", cand, 4.5, 60) || passesDualContrast("#111214", cand, 4.5, 60)) {
      scale[8] = cand;
    } else {
      const solved = ensureSolidContrast(Ls, Cs, Hs, 4.6, 60);
      scale[8] = solved.hex;
      solidL = solved.L;
    }
    scale[9] = solveHoverHex(scale[8], pickOnSolid(scale[8]), solidL, Cs, Hs, false);
    // Accent text also sits on --accent-subtle (badges, active nav) and its hover (tinted CTA).
    scale[10] = ensureTextContrast(
      Math.min(solidL, 0.48), Math.min(Cs, 0.18), Hs, [...bgs, scale[1], scale[2]], false, 4.6, 60,
    );
    scale[11] = oklchToHex(0.26, Cs * 0.55, Hs);
  } else {
    for (let i = 0; i < 8; i++) {
      // Lifted with a lighter-than-default canvas so tinted fills never sink into it.
      scale[i] = oklchToHex(ACCENT_L_DARK_1_8[i] + darkLift, Cs * ACCENT_C_DARK_1_8[i], Hs);
    }
    const L9 = clamp(Ls, 0.54, 0.72);
    const cand = oklchToHex(L9, Cs, Hs);
    let solidL = L9;
    if (passesDualContrast("#FFFFFF", cand, 4.5, 60) || passesDualContrast("#111214", cand, 4.5, 60)) {
      scale[8] = cand;
    } else {
      const solved = ensureSolidContrast(L9, Cs, Hs, 4.6, 60);
      scale[8] = solved.hex;
      solidL = solved.L;
    }
    scale[9] = solveHoverHex(scale[8], pickOnSolid(scale[8]), solidL, Cs, Hs, true);
    scale[10] = ensureTextContrast(
      Math.max(0.74, solidL + 0.14), Math.min(Cs, 0.17), Hs, [...bgs, scale[1], scale[2]], true, 4.6, 60,
    );
    scale[11] = oklchToHex(0.93, Cs * 0.30, Hs);
  }
  return scale;
}

function buildStatusPrimitives(seedHex, isDark, refBgs, includeHover = false, canvasL = DEFAULT_CANVAS_L.dark) {
  const { L: Ls, C: Cs, H: Hs } = hexToOklch(seedHex);
  const bgs = Array.isArray(refBgs) ? refBgs : [refBgs];
  const initialL = isDark ? clamp(Ls, 0.56, 0.70) : clamp(Ls, 0.44, 0.58);
  const { hex: solid, L: solidL } = ensureSolidContrast(initialL, Cs, Hs, 4.6, 60);
  const surface = isDark
    ? oklchToHex(Math.max(0.21, canvasL + 0.07), Cs * 0.28, Hs)
    : oklchToHex(0.96, Cs * 0.14, Hs);
  const border = isDark
    ? oklchToHex(0.40, Cs * 0.50, Hs)
    : oklchToHex(0.76, Cs * 0.45, Hs);
  const hover = includeHover
    ? solveHoverHex(solid, pickOnSolid(solid), solidL, Cs, Hs, isDark)
    : null;
  const textC = Math.min(Cs, 0.18);
  const textStartL = isDark ? Math.max(0.76, solidL + 0.14) : Math.min(solidL - 0.02, 0.46);
  let text = ensureTextContrast(textStartL, textC, Hs, [...bgs, surface], isDark, 4.6, 60);
  if (text.toLowerCase() === solid.toLowerCase()) {
    const nudgedL = isDark ? Math.min(0.96, solidL + 0.06) : Math.max(0.14, solidL - 0.06);
    text = ensureTextContrast(nudgedL, textC, Hs, [...bgs, surface], isDark, 4.6, 60);
  }
  return includeHover
    ? { surface, border, solid, hover, text }
    : { surface, border, solid, text };
}

// ---------------------------------------------------------------------------
// DNA Normalization & Token Table Builder
// ---------------------------------------------------------------------------

export const FONT_META = {
  "Inter": { min: 300, max: 900, cls: "sans" },
  "Inter Tight": { min: 300, max: 900, cls: "sans" },
  "Geist": { min: 300, max: 900, cls: "sans" },
  "Geist Mono": { min: 300, max: 900, cls: "mono" },
  "IBM Plex Sans": { min: 300, max: 700, cls: "sans" },
  "IBM Plex Mono": { min: 300, max: 700, cls: "mono" },
  "JetBrains Mono": { min: 300, max: 800, cls: "mono" },
  "Playfair Display": { min: 400, max: 900, cls: "serif-display" },
  "Source Serif 4": { min: 300, max: 900, cls: "serif-text" },
  "Newsreader": { min: 300, max: 800, cls: "serif-display" },
  "Instrument Serif": { min: 400, max: 400, cls: "serif-display" },
  "Instrument Sans": { min: 400, max: 700, cls: "sans" },
  "Fraunces": { min: 300, max: 900, cls: "serif-display" },
  "Lora": { min: 400, max: 700, cls: "serif-text" },
  "Merriweather": { min: 300, max: 900, cls: "serif-text" },
  "Hanken Grotesk": { min: 300, max: 900, cls: "sans" },
  "Figtree": { min: 300, max: 900, cls: "sans" },
  "Outfit": { min: 300, max: 900, cls: "sans" },
  "Plus Jakarta Sans": { min: 300, max: 800, cls: "sans" },
  "Space Grotesk": { min: 300, max: 700, cls: "sans" },
  "DM Sans": { min: 300, max: 900, cls: "sans" },
  "Manrope": { min: 300, max: 800, cls: "sans" },
  "Bricolage Grotesque": { min: 300, max: 800, cls: "sans" },
  "Roboto": { min: 300, max: 900, cls: "sans" },
};

const FONT_META_CI = new Map(Object.entries(FONT_META).map(([k, v]) => [k.toLowerCase(), v]));
const UNKNOWN_FONT_META = { min: 300, max: 700, cls: "sans" };

/**
 * Extract the primary font family name from a CSS font stack.
 * @param {string} fontStack
 * @returns {string}
 */
export function primaryFontFamily(fontStack) {
  const first = String(fontStack ?? "").split(",")[0] ?? "";
  return first.trim().replace(/^["']+|["']+$/g, "").trim();
}

/**
 * Snap a numeric weight to 100s and clamp it to the family's real weight range in `FONT_META`.
 * @param {string} fontStack
 * @param {number} weight
 * @returns {number}
 */
export function snapFontWeight(fontStack, weight) {
  const family = primaryFontFamily(fontStack).toLowerCase();
  const meta = FONT_META_CI.get(family) ?? UNKNOWN_FONT_META;
  const rounded = Math.round(Number(weight) / 100) * 100;
  return clamp(Number.isFinite(rounded) ? rounded : meta.min, meta.min, meta.max);
}

const r4 = (x) => Math.round(x * 10000) / 10000;

/**
 * Pure-JS viewport-linear CSS `clamp()` formula (Utopia math).
 * @param {number} minPx
 * @param {number} maxPx
 * @param {number} [minVw=390]
 * @param {number} [maxVw=1440]
 * @param {number} [rootPx=16]
 * @returns {string}
 */
export function fluidClamp(minPx, maxPx, minVw = 390, maxVw = 1440, rootPx = 16) {
  const loPx = Math.min(minPx, maxPx);
  const hiPx = Math.max(minPx, maxPx);
  const loRem = r4(loPx / rootPx);
  const hiRem = r4(hiPx / rootPx);
  if (Math.abs(hiPx - loPx) < 0.01 || maxVw <= minVw) {
    return `${loRem}rem`;
  }
  const slope = (hiPx - loPx) / (maxVw - minVw);
  const interceptRem = r4((loPx - slope * minVw) / rootPx);
  const slopeVw = r4(slope * 100);
  const preferred =
    interceptRem >= 0
      ? `${interceptRem}rem + ${slopeVw}vw`
      : `${slopeVw}vw - ${Math.abs(interceptRem)}rem`;
  return `clamp(${loRem}rem, ${preferred}, ${hiRem}rem)`;
}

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
    displayStyle: "balanced",
    restraint: "surgical",
    containment: "hairline",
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

  const baseNeutralC = isDark ? seeds.neutral.chroma * 0.85 : seeds.neutral.chroma;
  // Light specular lowers canvas and surface together: enough ΔL between them to
  // separate borderless cards, enough headroom below white for the top catch-light.
  const isLightSpecular = !isDark && traits.surface === "specular";
  const { L: canvasL, explicit: explicitCanvas } = resolveCanvasL(dna, isDark, traits.surface);
  const ladder = neutralLadder(canvasL, isDark, isLightSpecular);
  const neutralL = ladder.L;
  const lightSpecularSurface = isLightSpecular
    ? oklchToHex(ladder.surfaceL, baseNeutralC, seeds.neutral.hue)
    : null;

  const canvasHex = oklchToHex(neutralL[0], baseNeutralC, seeds.neutral.hue);
  const refSurfaceHex =
    lightSpecularSurface ??
    (isDark ? oklchToHex(neutralL[1], baseNeutralC, seeds.neutral.hue) : "#FFFFFF");
  const refBgs = [canvasHex, refSurfaceHex];
  const glassRaw = isDark ? "rgba(22, 26, 36, 0.72)" : "rgba(255, 255, 255, 0.72)";
  if (traits.surface === "glass") refBgs.push(compositeOverHex(glassRaw, canvasHex));
  // The default light canvas sits below a white surface, so solving borders against
  // the surface alone is the historical, unchanged behaviour; any other canvas is
  // checked against both. In dark mode the surface is always the worst case anyway.
  const borderBgs = isDark || explicitCanvas ? [canvasHex, refSurfaceHex] : [refSurfaceHex];
  const neutral = buildNeutralScale(seeds.neutral.hue, seeds.neutral.chroma, isDark, neutralL, refBgs, borderBgs);
  const accent = buildAccentScale(seeds.accent, isDark, refBgs, isDark ? Math.max(0, canvasL - DEFAULT_CANVAS_L.dark) : 0);
  const danger = buildStatusPrimitives(seeds.danger, isDark, refBgs, true, canvasL);
  const success = buildStatusPrimitives(seeds.success, isDark, refBgs, false, canvasL);
  const warning = buildStatusPrimitives(seeds.warning, isDark, refBgs, false, canvasL);
  const info = buildStatusPrimitives(seeds.info, isDark, refBgs, false, canvasL);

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

  // A system stack, not a webfont: a sans system must not pull a serif it never chose.
  t["--raw-font-serif"] = /(^|,\s*)serif\b/i.test(typo.heading)
    ? typo.heading
    : "Georgia, 'Times New Roman', serif";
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
  t["--bg-subtle"] = isDark
    ? separatedFrom(canvasHex, ladder.subtleL, baseNeutralC, seeds.neutral.hue)
    : "var(--raw-neutral-2)";
  t["--bg-surface"] =
    traits.surface === "glass"
      ? glassRaw
      : lightSpecularSurface
        ? lightSpecularSurface
        : isDark
          ? "var(--raw-neutral-2)"
          : "#FFFFFF";
  t["--bg-sunken"] = isDark
    ? oklchToHex(ladder.sunkenL, baseNeutralC, seeds.neutral.hue)
    : "var(--raw-neutral-3)";
  t["--bg-inverse"] = "var(--raw-neutral-12)";
  t["--bg-inverse-hover"] = isDark ? "var(--raw-neutral-11)" : "var(--raw-neutral-10)";
  t["--bg-inverse-subtle"] = isDark ? "rgba(20, 22, 28, 0.14)" : "rgba(255, 255, 255, 0.12)";
  t["--bg-scrim"] = isDark ? "rgba(0, 0, 0, 0.64)" : "rgba(15, 23, 42, 0.48)";
  t["--bg-interactive"] = "var(--raw-neutral-3)";
  t["--bg-interactive-hover"] = "var(--raw-neutral-4)";
  t["--bg-interactive-active"] = "var(--raw-neutral-5)";
  t["--bg-disabled"] = "var(--raw-neutral-3)";

  // Foreground (dual WCAG + APCA lock and contrast monotonicity)
  const invBgHex = neutral[11];
  const invIsDark = !isDark;
  const invC = baseNeutralC * 0.4;
  let fgSubtleHex = solveDualContrastHex(
    refBgs,
    4.5,
    45,
    seeds.neutral.hue,
    invC,
    isDark,
    isDark ? 0.64 : 0.56,
  );
  if (minWcagOver(fgSubtleHex, refBgs) > minWcagOver(neutral[10], refBgs)) {
    fgSubtleHex = neutral[10];
  }
  const fgInvMutedHex = solveDualContrastHex(
    [invBgHex],
    4.5,
    60,
    seeds.neutral.hue,
    invC,
    invIsDark,
    invIsDark ? 0.76 : 0.45,
  );
  let fgInvSubtleHex = solveDualContrastHex(
    [invBgHex],
    4.5,
    45,
    seeds.neutral.hue,
    invC,
    invIsDark,
    invIsDark ? 0.67 : 0.54,
  );
  if ((contrastRatio(fgInvSubtleHex, invBgHex) ?? 0) > (contrastRatio(fgInvMutedHex, invBgHex) ?? 0)) {
    fgInvSubtleHex = fgInvMutedHex;
  }

  t["--fg-default"] = "var(--raw-neutral-12)";
  t["--fg-muted"] = "var(--raw-neutral-11)";
  t["--fg-subtle"] = fgSubtleHex;
  t["--fg-disabled"] = "var(--raw-neutral-11)";
  t["--fg-inverse"] = "var(--raw-neutral-1)";
  t["--fg-inverse-muted"] = fgInvMutedHex;
  t["--fg-inverse-subtle"] = fgInvSubtleHex;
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
  t["--border-inverse"] = solveContrastHex(
    invBgHex,
    1.35,
    seeds.neutral.hue,
    baseNeutralC,
    invIsDark,
  );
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
  } else if (traits.surface === "specular") {
    t["--shadow-control"] = isDark
      ? "inset 0 1px 0 rgba(255, 255, 255, 0.09), 0 1px 2px rgba(0, 0, 0, 0.36)"
      : "inset 0 1px 0 rgba(255, 255, 255, 0.95), 0 1px 2px rgba(0, 0, 0, 0.07), 0 0 0 1px rgba(0, 0, 0, 0.04)";
    t["--shadow-surface"] = isDark
      ? "inset 0 1px 0 rgba(255, 255, 255, 0.08), 0 1px 3px rgba(0, 0, 0, 0.42)"
      : "inset 0 1px 0 rgba(255, 255, 255, 0.96), 0 1px 3px rgba(0, 0, 0, 0.06), 0 0 0 1px rgba(0, 0, 0, 0.03)";
    t["--shadow-popover"] = isDark
      ? "inset 0 1px 0 rgba(255, 255, 255, 0.09), 0 12px 32px rgba(0, 0, 0, 0.50)"
      : "inset 0 1px 0 rgba(255, 255, 255, 0.85), 0 8px 24px rgba(0, 0, 0, 0.09)";
    t["--shadow-modal"] = isDark
      ? "inset 0 1px 0 rgba(255, 255, 255, 0.10), 0 24px 56px rgba(0, 0, 0, 0.64)"
      : "inset 0 1px 0 rgba(255, 255, 255, 0.85), 0 20px 48px rgba(0, 0, 0, 0.14)";
    t["--backdrop-surface"] = "none";
    t["--backdrop-overlay"] = "blur(6px)";
  } else if (traits.surface === "soft-elevated") {
    t["--shadow-control"] = "0 1px 2px rgba(0, 0, 0, 0.06)";
    t["--shadow-surface"] = isDark
      ? "inset 0 1px 0 rgba(255, 255, 255, 0.05), 0 2px 8px rgba(0, 0, 0, 0.36)"
      : "0 1px 2px rgba(0, 0, 0, 0.05), 0 0 0 1px rgba(0, 0, 0, 0.03)";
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
      ? "inset 0 1px 0 rgba(255, 255, 255, 0.14), 0 8px 28px rgba(0, 0, 0, 0.36)"
      : "inset 0 1px 0 rgba(255, 255, 255, 0.70), 0 8px 24px rgba(0, 0, 0, 0.12)";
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

  // Display & Heading Typography (solely from traits.displayStyle, clamped via FONT_META)
  let rawDisplayWeight = 600;
  let rawHeadingWeight = 600;
  let displayBounds = [32, 48];
  let headingBounds = [20, 28];

  if (traits.displayStyle === "editorial-light") {
    rawDisplayWeight = 300;
    t["--display-leading"] = "1.04";
    t["--display-tracking"] = "-0.025em";
    rawHeadingWeight = 500;
    t["--heading-tracking"] = "-0.02em";
    displayBounds = [36, 64];
    headingBounds = [22, 32];
  } else if (traits.displayStyle === "tight-grotesk") {
    rawDisplayWeight = 400;
    t["--display-leading"] = "1.00";
    t["--display-tracking"] = "-0.045em";
    rawHeadingWeight = 500;
    t["--heading-tracking"] = "-0.025em";
    displayBounds = [34, 56];
    headingBounds = [21, 30];
  } else if (traits.displayStyle === "architectural") {
    rawDisplayWeight = 500;
    t["--display-leading"] = "1.04";
    t["--display-tracking"] = "-0.01em";
    rawHeadingWeight = 500;
    t["--heading-tracking"] = "-0.01em";
    displayBounds = [32, 52];
    headingBounds = [20, 28];
  } else if (traits.displayStyle === "bold-impact") {
    rawDisplayWeight = 700;
    t["--display-leading"] = "1.00";
    t["--display-tracking"] = "-0.03em";
    rawHeadingWeight = 600;
    t["--heading-tracking"] = "-0.02em";
    displayBounds = [36, 60];
    headingBounds = [22, 32];
  } else {
    // balanced
    rawDisplayWeight = 600;
    t["--display-leading"] = "1.06";
    t["--display-tracking"] = "-0.02em";
    rawHeadingWeight = 600;
    t["--heading-tracking"] = "-0.015em";
  }

  t["--display-weight"] = String(snapFontWeight(typo.heading, rawDisplayWeight));
  t["--heading-weight"] = String(snapFontWeight(typo.heading, rawHeadingWeight));

  const densityScale =
    traits.density === "compact" ? 0.92 : traits.density === "spacious" ? 1.08 : 1.0;
  const halfPx = (v) => Math.round(v * densityScale * 2) / 2;
  const headingMin = Math.max(19, halfPx(headingBounds[0]));
  const headingMax = Math.max(headingMin + 4, halfPx(headingBounds[1]));
  const displayMin = Math.max(headingMin + 8, halfPx(displayBounds[0]));
  const displayMax = Math.max(displayMin + 10, headingMax + 12, halfPx(displayBounds[1]));
  t["--heading-size"] = fluidClamp(headingMin, headingMax);
  t["--display-size"] = fluidClamp(displayMin, displayMax);

  t["--measure-prose"] =
    traits.density === "compact" ? "60ch" : traits.density === "spacious" ? "68ch" : "66ch";

  if (traits.labelStyle === "mono-caps") {
    t["--label-font"] = "var(--font-mono)";
    t["--label-transform"] = "uppercase";
    t["--label-tracking"] = "0.06em";
  } else if (traits.labelStyle === "editorial") {
    t["--label-font"] = "var(--font-mono)";
    t["--label-transform"] = "uppercase";
    t["--label-tracking"] = "0.08em";
  } else {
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

  const isMonoRestraint = traits.restraint === "monochrome";
  const isBalancedRestraint = traits.restraint === "balanced";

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
    if (isBalancedRestraint) {
      t["--btn-secondary-bg"] = "var(--accent-subtle)";
      t["--btn-secondary-bg-hover"] = "var(--accent-subtle-hover)";
      t["--btn-secondary-fg"] = "var(--accent-text)";
      t["--btn-secondary-border"] = "var(--accent-border)";
    } else {
      t["--btn-secondary-bg"] = "var(--bg-interactive)";
      t["--btn-secondary-bg-hover"] = "var(--bg-interactive-hover)";
      t["--btn-secondary-fg"] = "var(--fg-default)";
      t["--btn-secondary-border"] = "var(--border-default)";
    }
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

  // Card (by traits.containment)
  t["--card-fg"] = "var(--fg-default)";
  if (traits.containment === "whitespace") {
    t["--card-bg"] = "transparent";
    t["--card-border"] = "transparent";
    t["--card-shadow"] = "none";
  } else if (traits.containment === "tonal") {
    t["--card-bg"] = "var(--bg-subtle)";
    t["--card-border"] = "transparent";
    t["--card-shadow"] = "var(--shadow-surface)";
  } else if (traits.containment === "bordered") {
    t["--card-bg"] = "var(--bg-surface)";
    t["--card-border"] =
      traits.surface === "hard-offset" ? "var(--border-strong)" : "var(--border-default)";
    t["--card-shadow"] = "var(--shadow-surface)";
  } else {
    // hairline
    t["--card-bg"] = "var(--bg-surface)";
    t["--card-border"] =
      traits.surface === "hard-offset"
        ? "var(--border-strong)"
        : traits.surface === "glass"
          ? isDark
            ? "rgba(255, 255, 255, 0.14)"
            : "rgba(255, 255, 255, 0.55)"
          : "var(--border-subtle)";
    t["--card-shadow"] = "var(--shadow-surface)";
  }
  t["--card-border-width"] = "var(--border-width)";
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
  t["--control-checked-bg"] = isMonoRestraint ? "var(--bg-inverse)" : "var(--accent-solid)";
  t["--control-checked-border"] = isMonoRestraint ? "var(--bg-inverse)" : "var(--accent-solid)";
  t["--control-indicator-fg"] = isMonoRestraint ? "var(--fg-inverse)" : "var(--accent-on-solid)";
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
    t["--nav-item-active-bg"] = isMonoRestraint ? "var(--bg-interactive)" : "var(--accent-solid)";
    t["--nav-item-active-fg"] = isMonoRestraint ? "var(--fg-default)" : "var(--accent-on-solid)";
  } else if (traits.navStyle === "canvas") {
    t["--nav-bg"] = "var(--bg-canvas)";
    t["--nav-fg"] = "var(--fg-default)";
    t["--nav-border"] = "var(--border-subtle)";
    t["--nav-item-hover-bg"] = "var(--bg-interactive)";
    t["--nav-item-active-bg"] = isBalancedRestraint ? "var(--accent-subtle)" : "var(--bg-interactive)";
    t["--nav-item-active-fg"] = isBalancedRestraint ? "var(--accent-text)" : "var(--fg-default)";
  } else {
    // surface
    t["--nav-bg"] = "var(--bg-surface)";
    t["--nav-fg"] = "var(--fg-default)";
    t["--nav-border"] = "var(--border-subtle)";
    t["--nav-item-hover-bg"] = "var(--bg-interactive)";
    t["--nav-item-active-bg"] = isBalancedRestraint ? "var(--accent-subtle)" : "var(--bg-interactive)";
    t["--nav-item-active-fg"] = isBalancedRestraint ? "var(--accent-text)" : "var(--fg-default)";
  }

  // Tabs & Accordion
  t["--tabs-list-bg"] = "var(--bg-sunken)";
  t["--tabs-list-border"] = "var(--border-subtle)";
  t["--tabs-trigger-fg"] = "var(--fg-muted)";
  t["--tabs-trigger-active-bg"] = "var(--bg-surface)";
  t["--tabs-trigger-active-fg"] = "var(--fg-default)";
  t["--tabs-indicator"] = isBalancedRestraint ? "var(--accent-solid)" : "var(--fg-default)";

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
  t["--popover-item-highlighted-bg"] = isBalancedRestraint ? "var(--accent-subtle)" : "var(--bg-interactive)";
  t["--popover-item-highlighted-fg"] = isBalancedRestraint ? "var(--accent-text)" : "var(--fg-default)";

  // Tooltip
  t["--tooltip-bg"] = "var(--bg-inverse)";
  t["--tooltip-fg"] = "var(--fg-inverse)";
  t["--tooltip-radius"] = "var(--radius-control)";

  // Badge & Table
  t["--badge-bg"] = "var(--bg-interactive)";
  t["--badge-fg"] = "var(--fg-default)";
  t["--badge-border"] = "var(--border-subtle)";
  t["--badge-accent-bg"] = isMonoRestraint ? "var(--bg-interactive)" : "var(--accent-subtle)";
  t["--badge-accent-fg"] = isMonoRestraint ? "var(--fg-default)" : "var(--accent-text)";
  t["--badge-radius"] = "var(--radius-badge)";
  t["--badge-font"] = "var(--label-font)";

  t["--table-header-bg"] = "var(--bg-subtle)";
  t["--table-header-fg"] = "var(--fg-muted)";
  t["--table-row-hover"] = "var(--bg-interactive)";
  t["--table-border"] = "var(--border-subtle)";

  applyOverrides(t, dna, isDark, typo);
  return t;
}

const WEIGHT_OVERRIDES = new Set(["--display-weight", "--heading-weight", "--btn-weight"]);

/**
 * Write `dna.overrides` after the solver, restricted to `SAFE_OVERRIDE_TOKENS` so a
 * colour override can never bypass the contrast contract. Safe tokens are
 * mode-independent geometry/type, so layers stack: `common`/`all`, then the primary
 * mode's set, then the compiled mode's own set (which wins on the same key).
 * Weights are snapped to what the chosen family actually ships.
 */
function applyOverrides(t, dna, isDark, typo) {
  const o = dna.overrides;
  if (!o || typeof o !== "object") return;
  const primary = dna.mode === "dark" ? "dark" : "light";
  const current = isDark ? "dark" : "light";
  const layers = [o.common, o.all, o[primary], current === primary ? null : o[current]];
  const safe = new Set(SAFE_OVERRIDE_TOKENS);
  for (const layer of layers) {
    if (!layer || typeof layer !== "object") continue;
    for (const [k, v] of Object.entries(layer)) {
      if (typeof v !== "string" || !safe.has(k) || !v.trim()) continue;
      if (WEIGHT_OVERRIDES.has(k)) {
        const n = Number(v);
        if (!Number.isFinite(n)) continue;
        const family = k === "--btn-weight" ? (t["--btn-font"] === "var(--font-mono)" ? typo.mono : typo.body) : typo.heading;
        t[k] = String(snapFontWeight(family, n));
      } else {
        t[k] = v;
      }
    }
  }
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

/** A strong inset catch-light, or a tight (<= 4px) drop shadow under an inset one. */
function isSpecularShadow(shadow) {
  const layers = shadow.split(/,(?![^(]*\))/);
  let dropBlur = null;
  for (const layer of layers) {
    if (/\binset\b/.test(layer)) {
      const alpha = layer.match(/rgba\(\s*(?:[^,()]+,\s*){3}([\d.]+)\s*\)/);
      if (alpha && parseFloat(alpha[1]) >= 0.07) return true;
    } else {
      const lengths = layer
        .replace(/[a-z-]+\([^()]*\)|#[0-9a-f]+/g, " ")
        .trim()
        .split(/\s+/)
        .map(parseFloat)
        .filter(Number.isFinite);
      dropBlur = Math.max(dropBlur ?? 0, lengths[2] ?? 0);
    }
  }
  return dropBlur !== null && dropBlur <= 4;
}

/**
 * Clean a list of free-text rules: trimmed, non-empty, de-duplicated in order.
 * A string input is split on newlines. There is deliberately no vocabulary filter.
 * @param {unknown} list
 * @returns {string[]}
 */
export function normalizeRuleList(list) {
  const items = Array.isArray(list) ? list : typeof list === "string" ? list.split(/\r?\n/) : [];
  const out = new Set();
  for (const item of items) {
    if (typeof item !== "string") continue;
    // One rule is one line: an embedded newline would break the agent brief's bullet list.
    const rule = item.replace(/\s*[\r\n]+\s*/g, " ").trim();
    if (rule) out.add(rule);
  }
  return [...out];
}

function pickOpenEndedFields(dna) {
  const sector = typeof dna.sector === "string" ? dna.sector.trim() : "";
  return {
    ...(sector ? { sector } : {}),
    ...(dna.guidelines != null ? { guidelines: normalizeRuleList(dna.guidelines) } : {}),
    ...(dna.forbid != null ? { forbid: normalizeRuleList(dna.forbid) } : {}),
  };
}

const MONO_STACK_JETBRAINS = "'JetBrains Mono', ui-monospace, monospace";
const MONO_STACK_PLEX = "'IBM Plex Mono', ui-monospace, monospace";
const sansStack = (family) => `'${family}', -apple-system, BlinkMacSystemFont, sans-serif`;

/**
 * Optional one-click starting profiles, calibrated against the eye-approved
 * knowledge-base envelopes. They only seed a DNA; nothing stays locked to them.
 */
export const SECTOR_STARTERS = {
  devtools: {
    id: "devtools",
    label: "Devtools",
    summary: "Dark, near-monochrome, shadowless depth, product UI carries the page.",
    sourceEnvelope: "devtools-landing",
    calibration:
      "n=4 (Linear, Raycast, Resend, Vercel). Chromatic area 0.1–2.1% (mid 0.4%), display weight 400–600, control radius 6–8px, motion 100–300ms.",
    dna: {
      sector: "devtools",
      mode: "dark",
      traits: {
        surface: "specular",
        ctaStrategy: "ink",
        navStyle: "canvas",
        corners: "subtle",
        density: "comfortable",
        motion: "crisp",
        labelStyle: "plain",
        displayStyle: "tight-grotesk",
        restraint: "monochrome",
        containment: "hairline",
      },
      seeds: {
        neutral: { hue: 260, chroma: 0.006, canvasL: 0.12 },
        accent: "#4F5BC4",
        danger: "#C23A3A",
        success: "#1F7A4D",
        warning: "#9A6200",
        info: "#2D628F",
      },
      typography: {
        heading: sansStack("Inter Tight"),
        body: sansStack("Inter"),
        mono: MONO_STACK_JETBRAINS,
      },
      guidelines: [
        "Set section headings in two tones: the claim in --fg-default, its continuation in --fg-muted.",
        "Put a quote or proof card on a high-contrast inverse island (--bg-inverse with --fg-inverse text).",
        "Frame product UI windows with a 1px border and a sharp inset top light instead of a drop shadow.",
        "Keep chromatic color to roughly 1–2% of the UI area; save saturation for status badges, code badges or a single proof card.",
      ],
      forbid: [
        "Stock photography or a decorative hero image in place of the real product interface.",
        "Wide diffuse drop shadows under cards.",
        "Unmotivated purple or pink gradients, and round dotted eyebrow pills.",
        "Huge scale jumps that detach section headings from body copy; keep the dramatic scale for the hero.",
      ],
    },
  },
  editorial: {
    id: "editorial",
    label: "Editorial",
    summary: "Light paper canvas, light serif display with sans/mono roles, whitespace and hairlines.",
    sourceEnvelope: "editorial-magazine-index",
    calibration:
      "n=4 (Aeon, Kinfolk, Noema, Works in Progress). Media area 39–44%, display weight 400–600, control and media radius ~0px, no backdrop blur.",
    dna: {
      sector: "editorial",
      mode: "light",
      traits: {
        surface: "hairline",
        ctaStrategy: "ink",
        navStyle: "canvas",
        corners: "sharp",
        density: "comfortable",
        motion: "fluid",
        labelStyle: "editorial",
        displayStyle: "editorial-light",
        restraint: "surgical",
        containment: "whitespace",
      },
      seeds: {
        neutral: { hue: 75, chroma: 0.01, canvasL: 0.99 },
        accent: "#8F3A24",
        danger: "#A31555",
        success: "#35693F",
        warning: "#8A5A00",
        info: "#315F7D",
      },
      typography: {
        heading: "'Source Serif 4', Georgia, serif",
        body: sansStack("Hanken Grotesk"),
        mono: MONO_STACK_PLEX,
      },
      guidelines: [
        "Build editorial weight from typeface changes, line spacing and thin full-width section rules, not from color or card boxes.",
        "Set metadata, dates and category runs in --font-mono with explicit separators.",
        "Carry images as full-bleed photography paired with a tidy, regular cover rhythm.",
      ],
      forbid: [
        "Drop shadows or backdrop glass blur behind cards.",
        "Heavily rounded photo corners.",
        "Chromatic ink in long body text.",
        "Enclosing every item in its own box.",
      ],
    },
  },
  commerce: {
    id: "commerce",
    label: "Commerce",
    summary: "Photography-led, generous CTA padding, flush, tonal and inverse band rhythm.",
    sourceEnvelope: "commerce-goods-landing",
    calibration:
      "n=3 (Analogue, Bellroy, Fellow). Media area 57–76% (mid 68%), inverse area 4–10%, button horizontal padding 21–47px (mid 30px), no backdrop blur.",
    dna: {
      sector: "commerce",
      mode: "light",
      traits: {
        surface: "flat-tonal",
        ctaStrategy: "ink",
        navStyle: "surface",
        corners: "sharp",
        density: "spacious",
        motion: "fluid",
        labelStyle: "plain",
        displayStyle: "architectural",
        restraint: "surgical",
        containment: "tonal",
      },
      seeds: {
        neutral: { hue: 60, chroma: 0.006, canvasL: 1 },
        accent: "#9C4221",
        danger: "#A5164F",
        success: "#2F6B45",
        warning: "#8C5B00",
        info: "#2F5F7E",
      },
      typography: {
        heading: sansStack("Figtree"),
        body: sansStack("Figtree"),
        mono: MONO_STACK_PLEX,
      },
      guidelines: [
        "Leave the main focus and most of the color to real product photography.",
        "Give CTA buttons generous horizontal padding (about 24–40px) and a clear weight, styled through the --btn-* tokens.",
        "Break up feature, philosophy or review bands with inverse islands (--bg-inverse with --fg-inverse*) or uninterrupted edge-to-edge media strips.",
      ],
      forbid: [
        "Piles of heavy illustration.",
        "Glass or blur layers.",
        "Dense description blocks longer than four lines inside a card.",
        "Decorative eyebrow dot pills.",
      ],
    },
  },
  fintech: {
    id: "fintech",
    label: "Fintech",
    summary: "Light, tight display type, slate two-tone headings, thin rules, controlled chroma.",
    sourceEnvelope: "fintech-landing",
    calibration:
      "n=3 (Mercury, Ramp, Stripe). Display weight 300–500 (mid 400), chromatic area 1–1.9%, control radius 4–6px, edge inset 64–152px.",
    dna: {
      sector: "fintech",
      mode: "light",
      traits: {
        surface: "hairline",
        ctaStrategy: "accent",
        navStyle: "surface",
        corners: "subtle",
        density: "comfortable",
        motion: "fluid",
        labelStyle: "plain",
        displayStyle: "editorial-light",
        restraint: "surgical",
        containment: "hairline",
      },
      seeds: {
        neutral: { hue: 250, chroma: 0.012, canvasL: 0.99 },
        accent: "#3E46B8",
        danger: "#B42332",
        success: "#1D7048",
        warning: "#8F5D00",
        info: "#1F6478",
      },
      typography: {
        heading: sansStack("Inter Tight"),
        body: sansStack("Inter"),
        mono: MONO_STACK_PLEX,
      },
      guidelines: [
        "Build authority with light, tight display type and the tonal contrast between --fg-default and --fg-muted instead of heavy weights.",
        "Separate page containers and metric rows with thin hairline borders that read like a technical ruler.",
        "Keep high chroma for the primary action and the data or product focal point only.",
      ],
      forbid: [
        "Shouting headlines at display weight 700 or above.",
        "Generic handshake or office stock photography.",
        "More than one bright accent color competing at the same time.",
      ],
    },
  },
};

export const SECTOR_IDS = Object.keys(SECTOR_STARTERS);

/**
 * Apply a sector starter onto a DNA, keeping its identity (`slug`, `name`).
 * `overrides` and `thesis` belong to the previous look and are dropped.
 * @param {Record<string, any> | null | undefined} baseDna
 * @param {string} sectorId
 * @returns {Record<string, any>}
 */
export function applySectorStarter(baseDna, sectorId) {
  if (!Object.hasOwn(SECTOR_STARTERS, sectorId)) throw new Error(`Unknown sector starter: ${sectorId}`);
  const { dna } = SECTOR_STARTERS[sectorId];
  return {
    format: baseDna?.format ?? "dsv-dna-v3",
    ...(baseDna?.slug !== undefined ? { slug: baseDna.slug } : {}),
    ...(baseDna?.name !== undefined ? { name: baseDna.name } : {}),
    mode: dna.mode,
    traits: { ...dna.traits },
    seeds: { ...dna.seeds, neutral: { ...dna.seeds.neutral } },
    typography: { ...dna.typography },
    sector: dna.sector,
    guidelines: [...dna.guidelines],
    forbid: [...dna.forbid],
  };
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
      ...pickOpenEndedFields(system.dna),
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
  const shadowPopover = (resolved.get("--shadow-popover") ?? "").trim().toLowerCase();
  let surface = DEFAULTS.traits.surface;
  if (backdropSurface.includes("blur(")) surface = "glass";
  else if (/\d+px\s+\d+px\s+0(?:px)?\b/.test(shadowSurface)) surface = "hard-offset";
  else if (shadowSurface.includes("inset")) {
    surface = isSpecularShadow(shadowSurface) ? "specular" : "soft-elevated";
  } else if (shadowSurface && shadowSurface !== "none") surface = "soft-elevated";
  else if (shadowSurface === "none") {
    surface = !shadowPopover || shadowPopover === "none" ? "hairline" : "flat-tonal";
  }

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
        canvasL: Number(bgOklch.L.toFixed(3)),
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
 * Contrast-independent geometry/type/spacing tokens a DNA may override. Every colour
 * token is solver-owned; the compiler ignores any override outside this list.
 */
export const SAFE_OVERRIDE_TOKENS = [
  "--display-size",
  "--heading-size",
  "--display-weight",
  "--display-leading",
  "--display-tracking",
  "--heading-weight",
  "--heading-tracking",
  "--measure-prose",
  "--label-tracking",
  "--label-transform",
  "--border-width",
  "--radius-control",
  "--radius-surface",
  "--radius-overlay",
  "--radius-badge",
  "--control-h-sm",
  "--control-h-md",
  "--control-h-lg",
  "--control-px-sm",
  "--control-px-md",
  "--control-px-lg",
  "--space-gap",
  "--space-card",
  "--space-dialog",
  "--space-section",
  "--btn-weight",
];

/**
 * Return the copyable prompt that asks any LLM for a new `dsv-dna-v3` JSON.
 * Describes only what each field mechanically compiles to — no aesthetic
 * examples or category recipes, which anchor LLMs onto the same few outputs.
 * @returns {string}
 */
export function buildAiPrompt() {
  return `You are designing a design system DNA for a deterministic compiler. The compiler turns a small JSON object into a full 3-tier CSS token set (primitives → semantic roles → component contract) for light and dark modes. Your job is to make the few decisions it needs, each one grounded in the BRIEF at the end of this message.

## Step 0 — Ask first
If the BRIEF section is empty, still contains the placeholder, or is too vague to decide from, DO NOT invent a design system. Reply only with 2–3 short questions:
1. What is the product/domain and what do people do in it?
2. Who uses it and in what context (device, frequency, stakes, environment)?
3. What character should it have — and what must it never feel like?
After the user answers, reply with ONLY one valid JSON object. If the BRIEF is filled, skip the questions and reply with ONLY one valid JSON object (no markdown fences, no commentary).

## Output contract
{
  "format": "dsv-dna-v3",
  "slug": "kebab-case-slug",
  "name": "Human Readable Name",
  "thesis": {
    "metaphor": "One sentence: the design direction derived from the brief",
    "surface": "Why this surface + containment fits the brief",
    "palette": "Why this neutral and accent fit the brief",
    "type": "Why this type pairing and displayStyle fit the brief"
  },
  "mode": "light",
  "traits": {
    "surface": "flat-tonal",
    "containment": "hairline",
    "restraint": "surgical",
    "ctaStrategy": "accent",
    "navStyle": "surface",
    "displayStyle": "balanced",
    "labelStyle": "plain",
    "corners": "subtle",
    "density": "comfortable",
    "motion": "crisp"
  },
  "seeds": {
    "neutral": { "hue": 0, "chroma": 0 },
    "accent": "#RRGGBB",
    "danger": "#RRGGBB",
    "success": "#RRGGBB",
    "warning": "#RRGGBB",
    "info": "#RRGGBB"
  },
  "typography": {
    "heading": "'Family', fallback-stack",
    "body": "'Family', fallback-stack",
    "mono": "'Family', ui-monospace, monospace"
  },
  "guidelines": [],
  "forbid": [],
  "overrides": { "light": {}, "dark": {} }
}
The values above are structural placeholders, not suggestions — replace every one with a decision.

## What each field compiles to
### mode
- "light": emits light tokens in :root AND derives a .dark block automatically.
- "dark": emits a dark-first :root only (no light variant).

### seeds.neutral
- hue: any 0–360. chroma: any 0–0.025; 0 = pure achromatic gray. Dark mode multiplies chroma by 0.85.
- canvasL (optional): OKLCH lightness of --bg-canvas for the primary mode only. Light 0.93–1.00 (1.00 = pure white page; surface "specular" or "glass" caps it at 0.95 so the white catch-light / glass veil stays visible). Dark 0.00–0.22 (0.00 = pure black). Omit it for the defaults (light 0.955, dark 0.14). Surface, subtle, sunken and interactive steps are derived from it.
- Border and text steps are solved by an OKLCH contrast solver — you only pick temperature and tint strength.
- Light mode: --bg-surface is #FFFFFF (except surface "glass" and satin off-white "specular" so top catch-lights stay visible), --bg-canvas is --raw-neutral-1.

### seeds.accent / seeds.danger
- Light mode keeps the accent seed's exact lightness (L) as the solid fill when it clears the dual WCAG >= 4.5 + APCA |Lc| >= 60 contrast lock; dead-zone seeds are automatically nudged along L to satisfy --accent-on-solid.
- Dark mode clamps the accent L into [0.54, 0.72] and validates against the same dual lock.
- Contrast dead zone: an accent with OKLCH L ≈ 0.58–0.68 (pale yellow/orange/cyan-like mid tones) cannot reach dual WCAG + APCA contrast against white OR dark ink without adjustment. Choose a seed clearly darker or clearly lighter/more saturated than that band.
- Accent and danger hues must be ≥ 22° apart in OKLCH. If you omit danger, the compiler picks a non-colliding red.
- success / warning / info are solved for contrast automatically; give them hues that stay distinguishable from the accent.

### traits.surface
- flat-tonal: no control/surface shadows; soft popover/modal shadows only.
- hairline: no shadows or blur anywhere; dialogs/popovers get strong borders.
- specular: 1px inset top highlight on controls/surfaces + small drop shadow.
- soft-elevated: diffuse drop shadows.
- hard-offset: 2px strong borders + solid offset shadows (no blur); pressed buttons translate 1px.
- glass: semi-transparent --bg-surface + backdrop blur.

### traits.containment (cards)
- whitespace: card bg, border and shadow all removed. Combined with hard-offset or glass, the card surface becomes invisible — only choose that pairing deliberately.
- hairline: surface bg + subtle border. tonal: --bg-subtle fill, no border. bordered: surface bg + default border.

### traits.restraint × ctaStrategy × navStyle (how far accent color spreads)
- restraint monochrome: checked controls and badges stay neutral (ink).
- restraint surgical: checked controls + accent badges use accent.
- restraint balanced: additionally secondary buttons, active nav item, tab indicator and popover highlight use accent.
- ctaStrategy accent: primary button = accent solid. ink: primary = inverse neutral. tinted: primary = accent subtle fill + accent text.
- navStyle canvas / surface: nav bg matches canvas / surface. inverse: dark-ink nav with accent active item. tinted: accent-subtle nav bar.

### traits.displayStyle (display weight / leading / tracking; heading weight / tracking)
- editorial-light: 300 / 1.04 / -0.025em; heading 500 / -0.02em
- tight-grotesk: 400 / 1.00 / -0.045em; heading 500 / -0.025em
- architectural: 500 / 1.04 / -0.01em; heading 500 / -0.01em
- balanced: 600 / 1.06 / -0.02em; heading 600 / -0.015em
- bold-impact: 700 / 1.00 / -0.03em; heading 600 / -0.02em

### traits.labelStyle
- plain: labels in body font, no transform.
- mono-caps: labels mono + uppercase (0.06em) AND button font becomes --font-mono.
- editorial: labels mono + uppercase (0.08em); buttons stay --font-body.

### traits.corners / density / motion
- corners: sharp 2px · subtle 4/8px · rounded 8/12px · pill full controls + 12px surfaces.
- density: control heights and spacing scale; --measure-prose compact 60ch · comfortable 66ch · spacious 68ch.
- motion: none 0ms · crisp 80–160ms · fluid 140–260ms ease-out · spring 180–320ms overshoot.

### typography
- Exactly 3 roles: heading, body, mono. No 4th role.
- The loader requests the first quoted family of each stack from Google Fonts with weights 300;400;500;600;700;800;900. Use real Google Fonts families (or plain system stacks) whose supported weights match your displayStyle (the compiler clamps heading display weights to real supported bounds via FONT_META).
- A heading stack ending in ", serif" is bound to --raw-font-serif.

### guidelines / forbid
- Free text, one sentence per array item. Neither compiles to CSS; both are passed verbatim to the agent that later builds UI with this system.
- guidelines: composition, lighting or typography decisions specific to the brief.
- forbid: visual clichés that must never appear in this product.

### overrides
- Default and preferred: { "light": {}, "dark": {} }.
- Overrides are written AFTER the contrast solver. Never override --bg-canvas, --bg-surface, --bg-subtle, any --fg-*, any --accent-*, any --raw-* or any other color: colors are solver-owned and the compiler ignores any override outside the allowed list.
- Only these tokens are allowed: ${SAFE_OVERRIDE_TOKENS.join(", ")}. Any other token name is invalid — do not invent tokens.
- Light overrides also apply to the derived dark mode unless "dark" sets the same token. --display-weight / --heading-weight / --btn-weight are snapped to the weights the chosen family ships.

## Avoid the generic default
- Do not collapse into the safe average: tinted gray neutral + default blue/purple accent + subtle corners + comfortable density chosen for no reason.
- Do not reach for a stock framework palette color as the accent; derive the hue and lightness from the brief.
- Every decision must trace to a concrete tension in the brief. Take a clear, mutually reinforcing stance on at least 2–3 axes.
- The thesis fields must explain why the decisions belong together for THIS brief, not describe a generic style.

## Self-Check Gate (verify silently before replying)
- Output is exactly one valid JSON object with "format": "dsv-dna-v3" and no placeholder values left.
- Every thesis line ties back to the brief.
- Heading font ships the weight required by the chosen displayStyle.
- Light mode: accent L is outside the ≈0.58–0.68 dead zone.
- Accent vs danger hue separation ≥ 22°.
- Overrides empty or only from the allowed list; no forbidden token.

BRIEF:
<describe the product, its users and context, and the character you want — leave empty and I will ask>`;
}

const AGENT_KEY_TOKENS = [
  "--bg-canvas", "--bg-surface", "--bg-subtle", "--bg-inverse",
  "--fg-default", "--fg-muted", "--fg-inverse", "--fg-inverse-muted",
  "--accent-solid", "--accent-on-solid", "--accent-text",
  "--border-default", "--border-inverse",
  "--radius-control", "--radius-surface", "--font-heading", "--font-body", "--font-mono",
  "--display-size", "--display-weight", "--shadow-surface",
];

/**
 * Deterministic brief telling a coding agent how to build UI with the given
 * system. Unlike buildAiPrompt it describes an existing system, not a new one.
 * @param {Record<string, any> | null | undefined} dna
 * @param {{ name?: string, slug?: string } | null | undefined} system
 * @returns {string}
 */
export function buildSystemAgentPrompt(dna, system) {
  const name = system?.name ?? dna?.name ?? "this design system";
  const lines = [
    `# Design system: ${name}`,
    "",
    "Build UI exclusively with this system's CSS custom properties. Load its exported CSS once at the app root.",
    "",
    "## Rules",
    "- Style components with Tier 3 component tokens first (--btn-*, --card-*, --input-*, --nav-*, --tabs-*, --dialog-*, --popover-*, --badge-*, --table-*, --tooltip-*), then Tier 2 semantic tokens (--bg-*, --fg-*, --border-*, --accent-*, --danger-*/--success-*/--warning-*/--info-*, --radius-*, --space-*, --shadow-*, --font-*).",
    "- Never reference --raw-* primitives in components and never hardcode hex, rgb or px values that a token covers.",
    "- Text on --accent-solid uses --accent-on-solid; status fills use their matching --*-on-solid.",
    "- Use --label-font / --label-transform / --label-tracking for labels and badges, --display-* for hero text, --measure-prose for reading width.",
    "- Respect motion tokens (--duration-*, --ease-*, --motion-*-transform) and honor prefers-reduced-motion.",
    "- Do not invent new tokens; if something is missing, compose existing ones.",
    "- For a high-contrast island (proof or quote card, callout band) use the inverse set together: --bg-inverse fill, --fg-inverse text, --fg-inverse-muted for attribution and secondary text, --border-inverse for its edge. Do not mix canvas foregrounds into it.",
    "- Size hero headlines with --display-size and section headings with --heading-size. Both are fluid clamp() values: do not replace them with fixed steps or add breakpoints for them.",
  ];
  if (dna && typeof dna === "object") {
    const t = Object.fromEntries(resolveTokenMap(compileDnaTokens(dna)));
    const traits = { ...DEFAULTS.traits, ...(dna.traits ?? {}) };
    lines.push(
      "",
      "## Character",
      `- mode: ${dna.mode === "dark" ? "dark-first (no light variant)" : "light, with .dark class variant"}`,
      ...Object.entries(traits).map(([k, v]) => `- ${k}: ${v}`),
    );
    if (dna.thesis?.metaphor) lines.push(`- direction: ${dna.thesis.metaphor}`);
    lines.push("", "## Key resolved values");
    for (const k of AGENT_KEY_TOKENS) if (t[k]) lines.push(`- ${k}: ${t[k]}`);
    const guidelines = normalizeRuleList(dna.guidelines);
    if (guidelines.length) lines.push("", "## Craft Guidelines", ...guidelines.map((r) => `- ${r}`));
    const forbid = normalizeRuleList(dna.forbid);
    if (forbid.length) lines.push("", "## Avoid / Forbid", ...forbid.map((r) => `- ${r}`));
  }
  return lines.join("\n");
}
