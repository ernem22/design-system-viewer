// WCAG 2.1 relative-luminance contrast. Pure math on rgb triples; the browser
// resolves var()/color-mix()/oklch to rgb for us (see app.js probe), so this
// file never needs a colour parser beyond "pull three numbers out".

/** "rgb(12, 34, 56)" | "12 34 56" -> [12,34,56] | null */
export function parseRgb(str) {
  const nums = String(str).match(/-?\d*\.?\d+/g);
  if (!nums || nums.length < 3) return null;
  return nums.slice(0, 3).map(Number);
}

const channel = (c) => {
  c /= 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};

export function relLuminance([r, g, b]) {
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

/** @returns {number|null} contrast ratio 1..21, or null if either colour is unparseable */
export function contrastRatio(fg, bg) {
  const a = Array.isArray(fg) ? fg : parseRgb(fg);
  const b = Array.isArray(bg) ? bg : parseRgb(bg);
  if (!a || !b) return null;
  const l1 = relLuminance(a);
  const l2 = relLuminance(b);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

/** WCAG AA needs 4.5 (normal text) / 3 (large); AAA needs 7. */
export function rating(ratio) {
  if (ratio == null) return { label: "—", pass: null };
  if (ratio >= 7) return { label: "AAA", pass: true };
  if (ratio >= 4.5) return { label: "AA", pass: true };
  if (ratio >= 3) return { label: "AA Large", pass: "large" };
  return { label: "Fail", pass: false };
}

// ---------------------------------------------------------------------------
// APCA-W3 (0.0.98G-4g) perceptual lightness contrast — zero dependencies.
// ---------------------------------------------------------------------------

const NUM_TOKEN = /^[+-]?(?:\d+\.?\d*|\.\d+)%?$/;
const inByteRange = (n) => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 255;
const inUnitRange = (n) => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 1;

/**
 * Strict colour parser for sRGB inputs. Accepts `[r,g,b]` / `[r,g,b,a]` arrays,
 * hex (3/4/6/8 digits), `rgb()` / `rgba()`, `"transparent"` and a bare numeric triple.
 * Out-of-range channels and other colour spaces (oklch, hsl, ...) yield `null`.
 * @param {unknown} input
 * @returns {[number, number, number, number] | null} channels in 0..255, alpha in 0..1
 */
export function parseColorRgba(input) {
  if (Array.isArray(input)) {
    if (input.length !== 3 && input.length !== 4) return null;
    const [r, g, b] = input;
    const alpha = input.length === 4 ? input[3] : 1;
    if (![r, g, b].every(inByteRange) || !inUnitRange(alpha)) return null;
    return [r, g, b, alpha];
  }
  if (typeof input !== "string") return null;
  const s = input.trim();
  if (!s) return null;
  if (s.toLowerCase() === "transparent") return [0, 0, 0, 0];
  if (s.startsWith("#")) {
    const m = s.match(/^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i);
    if (!m) return null;
    let h = m[1];
    if (h.length <= 4) h = [...h].map((c) => c + c).join("");
    const ch = (i) => parseInt(h.slice(i, i + 2), 16);
    return [ch(0), ch(2), ch(4), h.length === 8 ? ch(6) / 255 : 1];
  }
  let toks = null;
  const fn = s.match(/^rgba?\(\s*([^)]+)\)$/i);
  if (fn) {
    toks = fn[1].split(/[\s,/]+/).filter(Boolean);
    if (toks.length !== 3 && toks.length !== 4) return null;
  } else {
    const bare = s.match(/^(-?\d*\.?\d+)[\s,]+(-?\d*\.?\d+)[\s,]+(-?\d*\.?\d+)$/);
    if (!bare) return null;
    toks = bare.slice(1, 4);
  }
  if (!toks.every((tok) => NUM_TOKEN.test(tok))) return null;
  const scaled = (tok, max) => (tok.endsWith("%") ? (parseFloat(tok) / 100) * max : parseFloat(tok));
  const rgb = toks.slice(0, 3).map((tok) => scaled(tok, 255));
  const alpha = toks.length === 4 ? scaled(toks[3], 1) : 1;
  if (!rgb.every(inByteRange) || !inUnitRange(alpha)) return null;
  return [rgb[0], rgb[1], rgb[2], alpha];
}

/**
 * Alpha-composite `fg` over an opaque `bg` (`c = fg * a + bg * (1 - a)`).
 * The alpha of `bg` is ignored.
 * @param {string | number[]} fg
 * @param {string | number[]} bg
 * @returns {[number, number, number] | null}
 */
export function compositeOver(fg, bg) {
  const f = parseColorRgba(fg);
  const b = parseColorRgba(bg);
  if (!f || !b) return null;
  const a = f[3];
  return [f[0] * a + b[0] * (1 - a), f[1] * a + b[1] * (1 - a), f[2] * a + b[2] * (1 - a)];
}

/**
 * `compositeOver` rounded to an 8-bit `#rrggbb`, or `null` if unparseable.
 * @param {string | number[]} fgStr
 * @param {string | number[]} bgHex
 * @returns {string | null}
 */
export function compositeOverHex(fgStr, bgHex) {
  const c = compositeOver(fgStr, bgHex);
  if (!c) return null;
  return "#" + c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");
}

/**
 * APCA 0.0.98G-4g luminance `Y` from `[r, g, b]` in `0..255`.
 * @param {number[]} rgb
 * @returns {number}
 */
export function sRGBtoY([r, g, b]) {
  const c = (v) => (v / 255) ** 2.4;
  return 0.2126729 * c(r) + 0.7151522 * c(g) + 0.0721750 * c(b);
}

/**
 * Signed APCA-W3 (0.0.98G-4g) Lightness Contrast `Lc` between foreground and background.
 * Positive for dark-on-light (BoW), negative for light-on-dark (WoB), or `null` if unparseable.
 * @param {string | number[]} fg
 * @param {string | number[]} bg
 * @returns {number | null}
 */
export function apcaContrast(fg, bg) {
  // Alpha is not applied here; translucent pairs go through `evaluateContract`.
  const fgRgb = parseColorRgba(fg)?.slice(0, 3);
  const bgRgb = parseColorRgba(bg)?.slice(0, 3);
  if (!fgRgb || !bgRgb) return null;

  let txtY = sRGBtoY(fgRgb);
  let bgY = sRGBtoY(bgRgb);
  if (!Number.isFinite(txtY) || !Number.isFinite(bgY)) return 0;

  txtY = txtY > 0.022 ? txtY : txtY + (0.022 - txtY) ** 1.414;
  bgY = bgY > 0.022 ? bgY : bgY + (0.022 - bgY) ** 1.414;

  if (Math.abs(bgY - txtY) < 0.0005) return 0;

  let out = 0;
  if (bgY > txtY) {
    const sapc = (bgY ** 0.56 - txtY ** 0.57) * 1.14;
    out = sapc < 0.1 ? 0 : sapc - 0.027;
  } else {
    const sapc = (bgY ** 0.65 - txtY ** 0.62) * 1.14;
    out = sapc > -0.1 ? 0 : sapc + 0.027;
  }
  return out * 100;
}

/**
 * Unsigned APCA `|Lc|` contrast magnitude, or `null` if unparseable.
 * @param {string | number[]} fg
 * @param {string | number[]} bg
 * @returns {number | null}
 */
export function apcaLc(fg, bg) {
  const lc = apcaContrast(fg, bg);
  return lc == null ? null : Math.abs(lc);
}

const rule = (fg, bg, minLc, label, lint, ui, under) => ({
  fg,
  bg,
  ...(under ? { under } : {}),
  minWcag: 4.5,
  minLc,
  label,
  lint,
  ui,
});
const CANVAS = "--bg-canvas";

/** Single source of truth for every fg/bg contrast guarantee (compiler tests, linter, UI). */
export const CONTRAST_CONTRACT = [
  rule("--fg-default", "--bg-canvas", 75, "Body text", true, true),
  rule("--fg-default", "--bg-surface", 75, "Surface text", true, true, CANVAS),
  rule("--fg-muted", "--bg-canvas", 60, "Muted on canvas", true, true),
  rule("--fg-muted", "--bg-surface", 60, "Muted on surface", true, true, CANVAS),
  rule("--fg-subtle", "--bg-canvas", 45, "Subtle on canvas", false, false),
  rule("--fg-subtle", "--bg-surface", 45, "Subtle on surface", false, false, CANVAS),
  rule("--fg-inverse", "--bg-inverse", 75, "Inverse text", true, true),
  rule("--fg-inverse-muted", "--bg-inverse", 60, "Inverse muted", true, true),
  rule("--fg-inverse-subtle", "--bg-inverse", 45, "Inverse subtle", false, false),
  rule("--fg-link", "--bg-canvas", 60, "Link", false, true),
  rule("--accent-text", "--bg-canvas", 60, "Accent text on canvas", false, false),
  rule("--accent-text", "--bg-surface", 60, "Accent text on surface", false, false, CANVAS),
  rule("--accent-text", "--accent-subtle", 60, "Accent text on subtle", false, false),
  rule("--badge-accent-fg", "--badge-accent-bg", 60, "Accent badge", false, false),
  rule("--accent-on-solid", "--accent-solid", 60, "On accent", true, true),
  rule("--accent-on-solid", "--accent-solid-hover", 60, "On accent hover", true, false),
  rule("--btn-primary-fg", "--btn-primary-bg", 60, "Primary button", true, true),
  rule("--btn-primary-fg", "--btn-primary-bg-hover", 60, "Primary button hover", true, false),
  rule("--btn-danger-fg", "--btn-danger-bg", 60, "Danger button", true, false),
  rule("--btn-danger-fg", "--btn-danger-bg-hover", 60, "Danger button hover", true, false),
  rule("--nav-fg", "--nav-bg", 60, "Navigation", true, true),
  rule("--danger-on-solid", "--danger-solid", 60, "On danger", false, true),
  rule("--danger-on-solid", "--danger-hover", 60, "On danger hover", false, false),
  rule("--danger-text", "--danger-surface", 60, "Danger text on surface", false, false, CANVAS),
  rule("--success-on-solid", "--success-solid", 60, "On success", false, true),
  rule("--warning-on-solid", "--warning-solid", 60, "On warning", false, true),
  rule("--info-on-solid", "--info-solid", 60, "On info", false, true),
];

/** `[fg, bg, label]` tuples shown in the viewer's contrast panel. */
export const CONTRAST_PAIRS = CONTRAST_CONTRACT.filter((r) => r.ui).map((r) => [r.fg, r.bg, r.label]);

const toHex = (rgb) => "#" + rgb.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");

/**
 * Evaluate `CONTRAST_CONTRACT` against a map of already-resolved token values.
 * A translucent background is composited over `under` (default `--bg-canvas`), then a
 * translucent foreground over that result. Pairs with missing or unparseable colours are skipped.
 * @param {Map<string, string> | Record<string, string>} resolvedMap
 * @param {{ onlyLint?: boolean }} [options]
 */
export function evaluateContract(resolvedMap, { onlyLint = false } = {}) {
  const get = (k) => (resolvedMap instanceof Map ? resolvedMap.get(k) : resolvedMap?.[k]);
  const results = [];
  for (const row of CONTRAST_CONTRACT) {
    if (onlyLint && !row.lint) continue;
    const fgRgba = parseColorRgba(get(row.fg));
    const bgRgba = parseColorRgba(get(row.bg));
    if (!fgRgba || !bgRgba) continue;

    let bgRgb = bgRgba.slice(0, 3);
    if (bgRgba[3] < 1) {
      const underName = row.under ?? CANVAS;
      const under = underName === row.bg ? null : parseColorRgba(get(underName));
      if (under) bgRgb = compositeOver(bgRgba, under);
      else if (bgRgba[3] === 0) continue;
    }
    const effectiveBg = toHex(bgRgb);
    const effectiveFg = compositeOverHex(fgRgba, effectiveBg);
    const wcag = contrastRatio(
      parseColorRgba(effectiveFg).slice(0, 3),
      parseColorRgba(effectiveBg).slice(0, 3),
    );
    const lc = apcaLc(effectiveFg, effectiveBg);
    const passWcag = wcag >= row.minWcag;
    const passLc = lc >= row.minLc;
    results.push({
      fg: row.fg,
      bg: row.bg,
      effectiveFg,
      effectiveBg,
      wcag,
      lc,
      minWcag: row.minWcag,
      minLc: row.minLc,
      passWcag,
      passLc,
      pass: passWcag && passLc,
    });
  }
  return results;
}
