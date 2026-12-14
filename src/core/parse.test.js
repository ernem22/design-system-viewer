import { test } from "node:test";
import assert from "node:assert/strict";
import { parseTokens, parseThemes, lintTokens, buildSystem, mergeSystem, slugify } from "./parse.js";
import { categorize } from "./taxonomy.js";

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
