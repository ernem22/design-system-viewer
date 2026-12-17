import { test } from "node:test";
import assert from "node:assert/strict";
import { parseTokens, parseThemes, lintTokens, buildSystem, mergeSystem, slugify } from "./parse.js";
import { categorize } from "./taxonomy.js";
import { contrastRatio } from "./compiler.js";

test("parseTokens: extracts pairs, strips comments, last write wins", () => {
  const css = `
    /* --fake-color: #000; */
    :root {
      --bg-canvas: #ffffff;
      --bg-canvas: #f4f1ea;
      --raw-space-4: 1rem;
    }
  `;
  const tokens = parseTokens(css);
  assert.deepEqual(tokens, [
    { name: "--bg-canvas", value: "#f4f1ea" },
    { name: "--raw-space-4", value: "1rem" },
  ]);
});

test("parseTokens: strips pasted markdown code fences", () => {
  const tokens = parseTokens("```css\n:root { --bg-canvas: #fff; }\n```");
  assert.deepEqual(tokens, [{ name: "--bg-canvas", value: "#fff" }]);
});

test("parseTokens: bad input is safe", () => {
  assert.deepEqual(parseTokens(null), []);
  assert.deepEqual(parseTokens(""), []);
});

test("categorize: buckets v2 tokens and orders 'other' last", () => {
  const groups = categorize([
    { name: "--mystery-foo", value: "1" },
    { name: "--bg-canvas", value: "#fff" },
    { name: "--btn-radius", value: "4px" },
    { name: "--raw-neutral-1", value: "#f4f1ea" },
  ]);
  assert.equal(groups.at(-1).id, "other");
  assert.ok(groups.some((g) => g.id === "raw-neutral"));
  assert.ok(groups.some((g) => g.id === "semantic-surface"));
  assert.ok(groups.some((g) => g.id === "component-button"));
});

test("parseThemes: splits base from .dark / [data-theme] / media overrides", () => {
  const css = `
    :root { --bg-canvas: #ffffff; --fg-default: #111111; }
    .dark { --bg-canvas: #0f1117; }
    @media (prefers-color-scheme: dark) { :root { --fg-default: #f0f1f5; } }
  `;
  const { base, dark } = parseThemes(css);
  assert.equal(base.length, 2);
  assert.equal(dark.length, 2);
});

test("parseThemes: no theme block -> empty dark, base unchanged", () => {
  const { base, dark } = parseThemes(":root { --bg-canvas: #fff; }");
  assert.equal(base.length, 1);
  assert.equal(dark.length, 0);
});

test("lintTokens: flags unitless length, bad hex, unknown colour, dangling var", () => {
  const warnings = lintTokens(
    parseTokens(`
      --space-gap: 12;
      --bg-canvas: #12345;
      --fg-default: not_a_color_123;
      --btn-radius: var(--missing-radius);
    `),
  );
  assert.ok(warnings.some((w) => /unitless length/.test(w.msg)));
  assert.ok(warnings.some((w) => /invalid hex/.test(w.msg)));
  assert.ok(warnings.some((w) => /unrecognized color/.test(w.msg)));
  assert.ok(warnings.some((w) => /undefined variable --missing-radius/.test(w.msg)));
});

test("buildSystem: summary counts, slug, dark theme, warnings", () => {
  const sys = buildSystem({
    name: "My System",
    css: `:root { --bg-canvas: #ffffff; --fg-default: #111111; --unknown-x: 1; } .dark { --bg-canvas: #111111; }`,
  });
  assert.equal(sys.slug, "my-system");
  assert.equal(sys.tokenCount, 3);
  assert.equal(sys.knownCount, 2);
  assert.deepEqual(sys.unmatched, ["--unknown-x"]);
  assert.equal(sys.themes?.dark?.length, 1);
});

test("slugify: turkish + junk collapses", () => {
  assert.equal(slugify("Şekerli Çay & Öğle!"), "sekerli-cay-ogle");
});

test("mergeSystem overrides an existing value (the appended block wins)", () => {
  const base = buildSystem({ name: "Base", css: ":root { --bg-canvas: #ffffff; }" });
  const merged = mergeSystem(base, ":root { --bg-canvas: #000000; }");
  const bg = merged.groups.flatMap((g) => g.tokens).find((t) => t.name === "--bg-canvas");
  assert.equal(bg?.value, "#000000");
});

test("Rule 7 catches muddy diffuse shadows with unitless 0 offsets, color-first layers, and rem blurs", () => {
  const muddyUnitless = lintTokens(parseTokens("--card-shadow: 0 12px 32px rgba(0, 0, 0, 0.2);"));
  assert.ok(muddyUnitless.some((w) => /muddy diffuse card shadow/i.test(w.msg)));

  const muddyColorFirst = lintTokens(parseTokens("--card-shadow: rgba(0, 0, 0, 0.2) 0 10px 24px;"));
  assert.ok(muddyColorFirst.some((w) => /muddy diffuse card shadow/i.test(w.msg)));

  const muddyRem = lintTokens(parseTokens("--card-shadow: 0 0 2rem rgba(0, 0, 0, 0.2);"));
  assert.ok(muddyRem.some((w) => /muddy diffuse card shadow/i.test(w.msg)));

  const specular = lintTokens(
    parseTokens("--card-shadow: inset 0 1px 0 rgba(255,255,255,0.9), 0 1px 3px rgba(0,0,0,0.06);"),
  );
  assert.deepEqual(specular, []);

  const crispDrop = lintTokens(parseTokens("--card-shadow: 0 2px 8px rgba(0, 0, 0, 0.36);"));
  assert.deepEqual(crispDrop, []);
});

test("Rule 1 checks --fg-inverse-muted contrast against --bg-inverse", () => {
  const badInverse = lintTokens(parseTokens("--bg-inverse: #111111; --fg-inverse-muted: #222222;"));
  assert.ok(badInverse.some((w) => w.name === "--fg-inverse-muted" && /--bg-inverse/.test(w.msg)));
});

test("Rule 2 border threshold is 1.15:1 — a 1.12 border warns, a 1.20 hairline is clean", () => {
  const lint = (border) =>
    lintTokens(parseTokens(`--bg-canvas: #ffffff; --bg-surface: #ffffff; --card-shadow: none; --card-border: ${border};`));
  assert.ok(Math.abs(contrastRatio("#f2f2f2", "#ffffff") - 1.12) < 0.01);
  assert.ok(Math.abs(contrastRatio("#eaeaea", "#ffffff") - 1.2) < 0.01);
  assert.ok(lint("#f2f2f2").some((w) => /low surface separation/.test(w.msg)));
  assert.deepEqual(lint("#eaeaea"), []);
});

test("Rule 7 edge cases: signs, calc() slots, transparent layers, nested color-mix", () => {
  const muddy = (shadow) =>
    lintTokens(parseTokens(`--card-shadow: ${shadow};`)).some((w) => /muddy diffuse card shadow/.test(w.msg));
  assert.ok(muddy("0 +12px +32px #000"));
  assert.ok(muddy("0 12px calc(2rem) #000"));
  assert.ok(muddy("0 12px 32px color-mix(in srgb, rgb(0,0,0) 20%, transparent)"));
  assert.ok(muddy("0 12px 32px rgba(0,0,0,0), 0 12px 32px #000"));
  assert.ok(!muddy("0 calc(4px + 8px) 4px 32px #000"));
  assert.ok(!muddy("0 12px 32px rgba(0,0,0,0)"));
  assert.ok(!muddy("0 12px 32px rgb(0 0 0 / 0)"));
  assert.ok(!muddy("0 12px 32px transparent"));
  assert.ok(!muddy("inset 0 12px 32px color-mix(in srgb, rgb(0,0,0) 20%, transparent)"));
  assert.ok(!muddy("0 1px 2px #000, inset 0 12px 32px color-mix(in srgb, rgb(0, 0, 0) 20%, rgb(9, 9, 9))"));
});

test("Rule 1 composites a translucent surface over the canvas", () => {
  const warnings = lintTokens(
    parseTokens("--bg-canvas: #000000; --bg-surface: rgba(255, 255, 255, 0.5); --fg-default: #ffffff;"),
  );
  assert.ok(warnings.some((w) => /WCAG AA/i.test(w.msg) && /against --bg-surface/.test(w.msg)));
});

test("Rule 2 measures the card actually on the canvas: --card-bg composited, transparent skipped", () => {
  const sep = (css) => lintTokens(parseTokens(css)).some((w) => /low surface separation/.test(w.msg));
  // whitespace layout: a transparent card is not a surface, even on a matching canvas
  assert.ok(!sep("--bg-canvas: #ffffff; --bg-surface: #ffffff; --card-bg: transparent; --card-shadow: none; --card-border: transparent;"));
  // a tonal card that matches the canvas is flagged even though --bg-surface is far away
  assert.ok(sep("--bg-canvas: #f4f4f4; --bg-surface: #ffffff; --card-bg: #f5f5f5; --card-shadow: none; --card-border: transparent;"));
  // a translucent card is composited over the canvas before measuring
  assert.ok(sep("--bg-canvas: #ffffff; --bg-surface: #ffffff; --card-bg: rgba(0, 0, 0, 0.01); --card-shadow: none;"));
  assert.ok(!sep("--bg-canvas: #ffffff; --bg-surface: #ffffff; --card-bg: rgba(0, 0, 0, 0.2); --card-shadow: none;"));
});
