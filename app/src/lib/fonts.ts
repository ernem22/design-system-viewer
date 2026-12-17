// Ported from preview/src/fonts.js (never import preview/ — it stays untouched).
// Shared by googleFonts.ts (dynamic Google Fonts loading) and any future
// caller needing the font families a system actually references (e.g. the
// Compare tab's combined multi-column CSS).
const GENERIC_FONT =
  /^(sans-serif|serif|monospace|system-ui|ui-sans-serif|ui-serif|ui-monospace|ui-rounded|-apple-system|blinkmacsystemfont|inherit|initial|cursive|fantasy|math|emoji)$/i;

/**
 * A plausible webfont family name: starts with a letter, then letters,
 * digits, spaces or hyphens. Rejects sizes (2.5rem, 16px), var() refs,
 * shorthands (16px/1.5) and anything with quotes/backslashes — any of those
 * in a Google Fonts URL poisons the whole request (400, no fonts at all).
 */
const FAMILY_NAME = /^[A-Za-z][A-Za-z0-9 -]*$/;

// Fonts the OS provides. They often lead a stack (the compiler's serif slot for
// a sans system) and Google answers 400 for them.
const SYSTEM_FONT =
  /^(georgia|times new roman|times|arial|helvetica|helvetica neue|verdana|tahoma|trebuchet ms|courier new|segoe ui|sf pro|sf pro display|sf pro text|sf mono|menlo|monaco|consolas|cambria|garamond|palatino|lucida grande|apple-system)$/i;

/**
 * Distinct, loadable font-family names named by any --font-* or --raw-font-*
 * token. A compiled system keeps its families in --raw-font-* and points
 * --font-* at them, so a leading var() is resolved one step.
 * Size tokens (--font-size-*, --font-*-display-* sizes) are skipped by name;
 * whatever slips through is rejected by the value check below.
 */
export function fontFamiliesIn(css: string): string[] {
  if (!css) return [];
  // Base and .dark may both declare a name, so every value is kept.
  const values = new Map<string, string[]>();
  for (const m of css.matchAll(/(--[\w-]+)\s*:\s*([^;{}]+)/g)) {
    values.set(m[1], [...(values.get(m[1]) ?? []), m[2]]);
  }
  return [...css.matchAll(/--((?:raw-)?font-[\w-]*(?:sans|serif|mono|family|body|heading|display|ui)[\w-]*)\s*:\s*([^;{}]+)/gi)]
    .filter((m) => !/size/i.test(m[1]))
    .flatMap((m) => {
      const ref = m[2].trim().match(/^var\(\s*(--[\w-]+)\s*\)/);
      return ref ? (values.get(ref[1]) ?? []) : [m[2]];
    })
    // strip quotes, collapse inner whitespace ("DM   Serif" → "DM Serif"):
    // double spaces would encode as "++" and Google 400s those too
    .map((v) => v.split(",")[0].trim().replace(/^["']|["']$/g, "").replace(/\s+/g, " "))
    .filter(
      (f, i, a) =>
        f &&
        FAMILY_NAME.test(f) &&
        !GENERIC_FONT.test(f) &&
        !SYSTEM_FONT.test(f) &&
        a.findIndex((x) => x.toLowerCase() === f.toLowerCase()) === i,
    );
}
