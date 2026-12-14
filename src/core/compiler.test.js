import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  angularDistance,
  buildAiPrompt,
  compileDnaToCss,
  compileDnaTokens,
  contrastRatio,
  hexToOklch,
  isDarkTokenMap,
  oklchToHex,
  pickOnSolid,
  resolveTokenMap,
} from "./compiler.js";
import { lintTokens, parseThemes, parseTokens } from "./parse.js";
import { computeCoverage } from "./schema.js";

test("OKLCH round-trip preserves sRGB hex within small tolerance", () => {
  for (const hex of ["#d9381e", "#3b82f6", "#1f6e4a", "#f4f1ea", "#161614"]) {
    const { L, C, H } = hexToOklch(hex);
    const back = oklchToHex(L, C, H);
    const { L: L2, C: C2, H: H2 } = hexToOklch(back);
    assert.ok(Math.abs(L - L2) < 0.01, `L mismatch for ${hex}: ${L} vs ${L2}`);
    assert.ok(Math.abs(C - C2) < 0.01, `C mismatch for ${hex}: ${C} vs ${C2}`);
    if (C > 0.02) assert.ok(angularDistance(H, H2) < 2, `H mismatch for ${hex}`);
  }
});

test("pickOnSolid chooses dark ink on bright accent and white on dark accent", () => {
  assert.equal(pickOnSolid("#facc15"), "#111214");
  assert.equal(pickOnSolid("#1f6e4a"), "#FFFFFF");
  assert.ok((contrastRatio("#FFFFFF", "#1f6e4a") ?? 0) >= 4.5);
});

test("resolveTokenMap resolves multi-hop var() chains and survives cycles", () => {
  const m = resolveTokenMap({
    "--raw-accent-9": "#2563eb",
    "--accent-solid": "var(--raw-accent-9)",
    "--btn-primary-bg": "var(--accent-solid)",
    "--loop-a": "var(--loop-b)",
    "--loop-b": "var(--loop-a)",
  });
  assert.equal(m.get("--btn-primary-bg"), "#2563eb");
  assert.equal(m.get("--loop-a"), "var(--loop-b)");
});

test("compileDnaToCss produces 100% v2 coverage and zero lint warnings", () => {
  const css = compileDnaToCss({
    format: "dsv-dna-v2",
    slug: "sample",
    name: "Sample",
    mode: "light",
    traits: {
      surface: "flat-tonal",
      ctaStrategy: "accent",
      navStyle: "surface",
      corners: "rounded",
      density: "comfortable",
      motion: "fluid",
      labelStyle: "plain",
    },
    seeds: {
      neutral: { hue: 220, chroma: 0.01 },
      accent: "#2563EB",
    },
  });
  const { base, dark } = parseThemes(css);
  assert.equal(computeCoverage(base.map((t) => t.name)).pct, 100);
  assert.deepEqual(lintTokens(base), []);
  assert.ok(dark.length > 0, "light-first DNA emits .dark overrides");
  const darkMap = new Map(base.map((t) => [t.name, t.value]));
  for (const t of dark) darkMap.set(t.name, t.value);
  const darkArr = [...darkMap].map(([name, value]) => ({ name, value }));
  assert.equal(computeCoverage(darkArr.map((t) => t.name)).pct, 100);
  assert.deepEqual(lintTokens(darkArr), []);
  assert.equal(isDarkTokenMap(darkMap), true);
  assert.equal(isDarkTokenMap(new Map(base.map((t) => [t.name, t.value]))), false);
});

test("all 4 bundled v2 presets have 100% coverage and 0 lint warnings in both light and dark", () => {
  for (const slug of ["hydrogen-swiss", "obsidian-glass", "carbon-technical", "botanical-editorial"]) {
    const raw = JSON.parse(readFileSync(`systems/${slug}.json`, "utf8"));
    const { base, dark } = parseThemes(raw.css);
    const baseCov = computeCoverage(base.map((t) => t.name));
    assert.equal(baseCov.pct, 100, `${slug} base coverage`);
    assert.deepEqual(lintTokens(base), [], `${slug} base lint`);

    const darkMap = new Map(base.map((t) => [t.name, t.value]));
    for (const t of dark) darkMap.set(t.name, t.value);
    const darkArr = [...darkMap].map(([name, value]) => ({ name, value }));
    assert.equal(computeCoverage(darkArr.map((t) => t.name)).pct, 100, `${slug} dark coverage`);
    assert.deepEqual(lintTokens(darkArr), [], `${slug} dark lint`);
  }
});

test("semantic linter catches WCAG contrast, tier leak, zombie motion, conflicting material, hue clash, and v1 schema", () => {
  const lowContrast = lintTokens(parseTokens("--bg-canvas: #ffffff; --fg-default: #cccccc;"));
  assert.ok(lowContrast.some((w) => /WCAG AA/i.test(w.msg)));

  const tierLeak = lintTokens(parseTokens("--raw-neutral-1: #fff; --card-bg: var(--raw-neutral-1);"));
  assert.ok(tierLeak.some((w) => /Tier 3/i.test(w.msg)));

  const zombie = lintTokens(parseTokens("--duration-fast: 1ms;"));
  assert.ok(zombie.some((w) => /zombie/i.test(w.msg)));

  const conflict = lintTokens(parseTokens("--card-shadow: 3px 3px 0px #000; --card-backdrop: blur(12px);"));
  assert.ok(conflict.some((w) => /conflicting surface material/i.test(w.msg)));

  const clash = lintTokens(
    parseTokens("--accent-solid: #d9381e; --danger-solid: #d92b1e; --btn-primary-bg: var(--accent-solid);"),
  );
  assert.ok(clash.some((w) => /hue clash/i.test(w.msg)));

  const legacy = lintTokens(parseTokens("--glow-md: 0 0 24px #fff; --color-brand-500: #4f46e5;"));
  assert.ok(legacy.some((w) => /v1/i.test(w.msg)));
});

test("buildAiPrompt returns dsv-dna-v2 contract instructions", () => {
  const p = buildAiPrompt();
  assert.ok(p.includes("dsv-dna-v2"));
  assert.ok(p.includes("hard-offset"));
  assert.ok(p.includes("ctaStrategy"));
});

test("compileDnaTokens returns raw token map matching compileDnaToCss and respects isDarkOverride", () => {
  const dna = {
    format: "dsv-dna-v2",
    slug: "fast-preview",
    name: "Fast Preview",
    mode: "light",
    traits: { surface: "glass", ctaStrategy: "ink", navStyle: "inverse", corners: "pill" },
    seeds: { neutral: { hue: 210, chroma: 0.012 }, accent: "#D9381E" },
  };
  const lightTokens = compileDnaTokens(dna, null);
  const darkTokens = compileDnaTokens(dna, true);
  assert.equal(typeof lightTokens, "object");
  assert.equal(computeCoverage(Object.keys(lightTokens)).pct, 100);
  assert.equal(isDarkTokenMap(lightTokens), false);
  assert.equal(isDarkTokenMap(darkTokens), true);
  assert.equal(lightTokens["--backdrop-surface"], "blur(14px) saturate(140%)");
  assert.equal(lightTokens["--card-backdrop"], "var(--backdrop-surface)");
  assert.notEqual(lightTokens["--raw-neutral-1"], darkTokens["--raw-neutral-1"]);

  // Explicit false override on a dark-first DNA forces light tokens
  const darkFirstLightOverride = compileDnaTokens({ ...dna, mode: "dark" }, false);
  assert.equal(isDarkTokenMap(darkFirstLightOverride), false);
});
