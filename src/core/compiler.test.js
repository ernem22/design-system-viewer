import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  CANVAS_L_RANGE,
  SAFE_OVERRIDE_TOKENS,
  SECTOR_IDS,
  SECTOR_STARTERS,
  applySectorStarter,
  normalizeRuleList,
  FONT_META,
  angularDistance,
  apcaLc,
  buildAiPrompt,
  buildSystemAgentPrompt,
  compileDnaToCss,
  compileDnaTokens,
  contrastRatio,
  extractSeedDnaFromSystem,
  fluidClamp,
  hexToOklch,
  isDarkTokenMap,
  oklchToHex,
  passesDualContrast,
  pickOnSolid,
  resolveTokenMap,
  snapFontWeight,
  solveHoverHex,
} from "./compiler.js";
import { buildSystem, lintTokens, parseThemes, parseTokens } from "./parse.js";
import { computeCoverage } from "./schema.js";
import { evaluateContract } from "./contrast.js";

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

test("buildAiPrompt returns dsv-dna-v3 contract with brief gate and no anchoring", () => {
  const p = buildAiPrompt();
  assert.ok(p.includes('"format": "dsv-dna-v3"'));
  assert.ok(!p.includes("dsv-dna-v2"));
  assert.ok(p.includes("hard-offset"));
  assert.ok(p.includes("ctaStrategy"));
  assert.ok(p.split("\n").includes("BRIEF:"));
  assert.ok(p.includes("0 = pure achromatic"));
  for (const banned of ["Braun", "Risograph", "Swiss", "Linear", "35–85°", "surgical-value", "--token-name"]) {
    assert.ok(!p.includes(banned), banned);
  }
});

test("buildSystemAgentPrompt is deterministic and lists resolved tokens", () => {
  const dna = { format: "dsv-dna-v3", name: "X", mode: "light", seeds: { accent: "#7A2E1F" } };
  const a = buildSystemAgentPrompt(dna, { name: "X" });
  assert.equal(a, buildSystemAgentPrompt(dna, { name: "X" }));
  assert.ok(a.includes("# Design system: X"));
  assert.ok(a.includes("--accent-solid:"));
  assert.ok(a.includes("--raw-*"));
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

test("dead-zone accent seeds (#888888 and #E8A800) satisfy dual WCAG >= 4.5 + APCA |Lc| >= 60", () => {
  for (const accent of ["#888888", "#E8A800"]) {
    for (const mode of ["light", "dark"]) {
      const css = compileDnaToCss({
        format: "dsv-dna-v3",
        slug: `deadzone-${mode}`,
        name: "Deadzone",
        mode,
        seeds: { accent },
      });
      const { base } = parseThemes(css);
      assert.deepEqual(lintTokens(base), [], `${accent} ${mode} zero lint warnings`);
      const resolved = resolveTokenMap(Object.fromEntries(base.map((t) => [t.name, t.value])));
      const solid = resolved.get("--accent-solid");
      const onSolid = resolved.get("--accent-on-solid");
      assert.ok(
        passesDualContrast(onSolid, solid, 4.5, 60),
        `${accent} ${mode}: ${onSolid} on ${solid} -> WCAG=${contrastRatio(onSolid, solid)}, Lc=${apcaLc(onSolid, solid)}`,
      );
    }
  }
});

test("foreground and inverse trios satisfy dual contrast locks and monotonic order", () => {
  for (const mode of ["light", "dark"]) {
    const raw = compileDnaTokens({
      format: "dsv-dna-v3",
      slug: `trio-${mode}`,
      name: "Trio",
      mode,
      traits: { surface: "specular" },
      seeds: { neutral: { hue: 42, chroma: 0.015 }, accent: "#D9381E" },
    });
    const r = resolveTokenMap(raw);
    const canvas = r.get("--bg-canvas");
    const surface = r.get("--bg-surface");
    const invBg = r.get("--bg-inverse");

    const fg1 = r.get("--fg-default");
    const fg2 = r.get("--fg-muted");
    const fg3 = r.get("--fg-subtle");
    for (const bg of [canvas, surface]) {
      assert.ok(passesDualContrast(fg1, bg, 4.5, 75), `${mode} fg-default on ${bg}`);
      assert.ok(passesDualContrast(fg2, bg, 4.5, 60), `${mode} fg-muted on ${bg}`);
      assert.ok(passesDualContrast(fg3, bg, 4.5, 45), `${mode} fg-subtle on ${bg}`);
      assert.ok(contrastRatio(fg1, bg) >= contrastRatio(fg2, bg));
      assert.ok(contrastRatio(fg2, bg) >= contrastRatio(fg3, bg));
    }

    const inv1 = r.get("--fg-inverse");
    const inv2 = r.get("--fg-inverse-muted");
    const inv3 = r.get("--fg-inverse-subtle");
    assert.ok(passesDualContrast(inv1, invBg, 4.5, 75), `${mode} fg-inverse`);
    assert.ok(passesDualContrast(inv2, invBg, 4.5, 60), `${mode} fg-inverse-muted`);
    assert.ok(passesDualContrast(inv3, invBg, 4.5, 45), `${mode} fg-inverse-subtle`);
    assert.ok(contrastRatio(inv1, invBg) >= contrastRatio(inv2, invBg));
    assert.ok(contrastRatio(inv2, invBg) >= contrastRatio(inv3, invBg));
  }
});

test("light-mode specular emits non-pure-white surface for visible top inset highlight and round-trips", () => {
  const dna = {
    format: "dsv-dna-v3",
    slug: "spec-light",
    name: "Spec Light",
    mode: "light",
    traits: { surface: "specular", containment: "whitespace" },
    seeds: { neutral: { hue: 220, chroma: 0.008 }, accent: "#0F62FE" },
  };
  const css = compileDnaToCss(dna);
  const tokens = compileDnaTokens(dna, false);
  const r = resolveTokenMap(tokens);
  const bgSurface = r.get("--bg-surface");
  const bgCanvas = r.get("--bg-canvas");
  assert.notEqual(bgSurface.toUpperCase(), "#FFFFFF");
  assert.ok(hexToOklch(bgSurface).L < 0.99, `specular surface L should sit below pure white (${bgSurface})`);
  assert.ok(Math.abs(hexToOklch(bgCanvas).L - hexToOklch(bgSurface).L) >= 0.025);
  assert.ok(r.get("--shadow-surface").includes("inset 0 1px 0 rgba(255, 255, 255"));

  const built = buildSystem({ name: "Spec", css });
  assert.deepEqual(built.warnings, []);
  assert.equal(extractSeedDnaFromSystem(built).traits.surface, "specular");
});

test("FONT_META clamps heading display weights to real supported font bounds", () => {
  assert.ok(FONT_META["Playfair Display"].min === 400);
  assert.equal(snapFontWeight("'Playfair Display', Georgia, serif", 300), 400);
  assert.equal(snapFontWeight("'Instrument Serif', serif", 700), 400);
  assert.equal(snapFontWeight("'Newsreader', Georgia, serif", 300), 300);

  const clampedTokens = compileDnaTokens({
    format: "dsv-dna-v3",
    mode: "light",
    traits: { displayStyle: "editorial-light" },
    typography: { heading: "'Playfair Display', Georgia, serif" },
  });
  assert.equal(clampedTokens["--display-weight"], "400");
});

test("fluidClamp and semantic display/heading sizes preserve hierarchy from 390px to 1440px", () => {
  const evalClampRem = (expr, vwPx) => {
    const m = expr.match(/^clamp\(([\d.]+)rem,\s*([\d.]+)rem\s*\+\s*([\d.]+)vw,\s*([\d.]+)rem\)$/);
    if (m) {
      const lo = parseFloat(m[1]) * 16;
      const hi = parseFloat(m[4]) * 16;
      const pref = parseFloat(m[2]) * 16 + (parseFloat(m[3]) / 100) * vwPx;
      return Math.min(hi, Math.max(lo, pref));
    }
    return parseFloat(expr) * 16;
  };

  const sample = fluidClamp(32, 64, 390, 1440);
  assert.ok(Math.abs(evalClampRem(sample, 390) - 32) < 0.05);
  assert.ok(Math.abs(evalClampRem(sample, 1440) - 64) < 0.05);

  for (const displayStyle of ["editorial-light", "tight-grotesk", "architectural", "balanced", "bold-impact"]) {
    for (const density of ["compact", "comfortable", "spacious"]) {
      const tok = compileDnaTokens({ traits: { displayStyle, density } });
      for (const vw of [390, 1440]) {
        const h = evalClampRem(tok["--heading-size"], vw);
        const d = evalClampRem(tok["--display-size"], vw);
        assert.ok(16 < h && h < d, `${displayStyle}/${density} @${vw}px: 16 < ${h} < ${d}`);
      }
    }
  }
});

const resolveDna = (dna, isDark) => resolveTokenMap(compileDnaTokens(dna, isDark));
const contractFailures = (dna, isDark) =>
  evaluateContract(resolveDna(dna, isDark))
    .filter((r) => !r.pass)
    .map((r) => `${r.fg} on ${r.bg}: ${r.effectiveFg}/${r.effectiveBg} wcag=${r.wcag.toFixed(2)} lc=${r.lc.toFixed(1)}`);

test("glass satisfies every contract pair on the alpha-blended surface in dark and light", () => {
  const neutrals = [{ hue: 0, chroma: 0 }, { hue: 150, chroma: 0.016 }];
  for (let hue = 30; hue < 360; hue += 60) neutrals.push({ hue, chroma: 0.008 }, { hue, chroma: 0.025 });
  for (const isDark of [false, true]) {
    for (const neutral of neutrals) {
      for (const accent of ["#2563EB", "#888888", "#E8A800", "#1F6E4A"]) {
        const dna = { traits: { surface: "glass" }, seeds: { neutral, accent } };
        assert.deepEqual(contractFailures(dna, isDark), [], JSON.stringify({ isDark, neutral, accent }));
      }
    }
  }
});

test("light specular keeps borderless surfaces separated and leaves headroom for the catch-light", () => {
  for (let hue = 0; hue < 360; hue += 15) {
    for (const chroma of [0, 0.005, 0.012, 0.018, 0.025]) {
      const tokens = compileDnaTokens(
        { traits: { surface: "specular", containment: "whitespace" }, seeds: { neutral: { hue, chroma } } },
        false,
      );
      const r = resolveTokenMap(tokens);
      const surfaceL = hexToOklch(r.get("--bg-surface")).L;
      assert.ok(Math.abs(surfaceL - hexToOklch(r.get("--bg-canvas")).L) >= 0.026);
      assert.ok(1 - surfaceL >= 0.02);
      const warnings = lintTokens(Object.entries(tokens).map(([name, value]) => ({ name, value })));
      assert.deepEqual(warnings.filter((w) => /low surface separation/.test(w.msg)), []);
    }
  }
});

test("hover fills of all 4 presets pass the contract in dark and light", () => {
  for (const slug of ["hydrogen-swiss", "obsidian-glass", "carbon-technical", "botanical-editorial"]) {
    const { dna } = JSON.parse(readFileSync(`systems/${slug}.json`, "utf8"));
    for (const isDark of [false, true]) {
      const results = evaluateContract(resolveDna(dna, isDark));
      for (const [fg, bg] of [
        ["--accent-on-solid", "--accent-solid-hover"],
        ["--btn-danger-fg", "--btn-danger-bg-hover"],
      ]) {
        const row = results.find((x) => x.fg === fg && x.bg === bg);
        assert.ok(row?.pass, `${slug} dark=${isDark} ${fg} on ${bg}: ${JSON.stringify(row)}`);
      }
    }
  }
});

test("solveHoverHex keeps a visible step and readable text, including at the lightness limits", () => {
  for (const solid of ["#000000", "#111214", "#2563eb", "#facc15", "#ffffff"]) {
    const on = pickOnSolid(solid);
    const { L, C, H } = hexToOklch(solid);
    for (const isDark of [false, true]) {
      const hover = solveHoverHex(solid, on, L, C, H, isDark);
      assert.ok(Math.abs(hexToOklch(hover).L - L) >= 0.04, `${solid} -> ${hover}`);
      assert.ok(passesDualContrast(on, hover, 4.6, 60), `${on} on ${hover}`);
    }
  }
});

test("--accent-text clears the dual lock on --accent-subtle and the accent badge", () => {
  for (const isDark of [false, true]) {
    for (const accent of ["#2563EB", "#D9381E", "#1F6E4A", "#888888", "#E8A800", "#FACC15", "#7C3AED", "#000000"]) {
      for (const restraint of ["monochrome", "surgical", "balanced"]) {
        const r = resolveDna({ traits: { restraint }, seeds: { accent } }, isDark);
        assert.ok(passesDualContrast(r.get("--accent-text"), r.get("--accent-subtle"), 4.6, 60), `${accent} dark=${isDark}`);
        assert.ok(
          passesDualContrast(r.get("--badge-accent-fg"), r.get("--badge-accent-bg"), 4.5, 60),
          `${accent} ${restraint} dark=${isDark}`,
        );
      }
    }
  }
});

test("extractSeedDnaFromSystem round-trips all 6 surfaces in both modes (12/12)", () => {
  for (const mode of ["light", "dark"]) {
    for (const surface of ["flat-tonal", "hairline", "specular", "soft-elevated", "hard-offset", "glass"]) {
      const built = buildSystem({ name: surface, css: compileDnaToCss({ mode, traits: { surface } }) });
      assert.equal(extractSeedDnaFromSystem(built).traits.surface, surface, `${mode} ${surface}`);
    }
  }
});

test("all 4 sector starters compile to 100% coverage, 0 lint warnings and 0 contract failures in light and dark", () => {
  assert.deepEqual(SECTOR_IDS, ["devtools", "editorial", "commerce", "fintech"]);
  for (const id of SECTOR_IDS) {
    const starter = SECTOR_STARTERS[id];
    assert.deepEqual(Object.keys(starter), ["id", "label", "summary", "sourceEnvelope", "calibration", "dna"]);
    assert.equal(starter.dna.sector, id);
    assert.ok(starter.dna.guidelines.length && starter.dna.forbid.length);
    for (const isDark of [false, true]) {
      const tokens = compileDnaTokens(starter.dna, isDark);
      const arr = Object.entries(tokens).map(([name, value]) => ({ name, value }));
      assert.equal(computeCoverage(Object.keys(tokens)).pct, 100, `${id} dark=${isDark}`);
      assert.deepEqual(lintTokens(arr), [], `${id} dark=${isDark}`);
      assert.deepEqual(contractFailures(starter.dna, isDark), [], `${id} dark=${isDark}`);
    }
    // The emitted stylesheet, as the app loads it.
    const { base, dark } = parseThemes(compileDnaToCss(starter.dna));
    assert.deepEqual(lintTokens(base), [], `${id} css base`);
    const merged = new Map(base.map((x) => [x.name, x.value]));
    for (const x of dark) merged.set(x.name, x.value);
    assert.deepEqual(lintTokens([...merged].map(([name, value]) => ({ name, value }))), [], `${id} css dark`);
  }
});

test("normalizeRuleList keeps any free-text rule, trimmed, ordered and de-duplicated", () => {
  assert.deepEqual(
    normalizeRuleList(["  Hiçbir zaman üç sütun kullanma  ", "", "rule b", 42, "rule b", "🌒 ay ışığı"]),
    ["Hiçbir zaman üç sütun kullanma", "rule b", "🌒 ay ışığı"],
  );
  assert.deepEqual(normalizeRuleList(" one\n\ntwo \r\none"), ["one", "two"]);
  assert.deepEqual(normalizeRuleList(["a\nb"]), ["a b"]);
  assert.deepEqual(normalizeRuleList(null), []);
});

test("applySectorStarter keeps slug/name, applies the profile and does not alias the shared starter", () => {
  const base = { slug: "mine", name: "Mine", mode: "light", guidelines: ["old"], overrides: { light: { "--border-width": "3px" } } };
  const next = applySectorStarter(base, "devtools");
  const ref = SECTOR_STARTERS.devtools.dna;
  assert.equal(next.slug, "mine");
  assert.equal(next.name, "Mine");
  for (const k of ["mode", "traits", "seeds", "typography", "sector", "guidelines", "forbid"]) {
    assert.deepEqual(next[k], ref[k], k);
  }
  assert.equal(next.overrides, undefined);
  next.guidelines.push("local");
  next.seeds.neutral.hue = 1;
  assert.ok(!ref.guidelines.includes("local"));
  assert.notEqual(ref.seeds.neutral.hue, 1);
  assert.throws(() => applySectorStarter(base, "nope"), /Unknown sector starter/);
});

test("extractSeedDnaFromSystem preserves sector, guidelines and forbid", () => {
  const dna = { sector: "my-own-sector", guidelines: [" keep me ", "keep me"], forbid: ["never this"] };
  const out = extractSeedDnaFromSystem({ dna });
  assert.equal(out.sector, "my-own-sector");
  assert.deepEqual(out.guidelines, ["keep me"]);
  assert.deepEqual(out.forbid, ["never this"]);
  assert.ok(!("sector" in extractSeedDnaFromSystem({ dna: {} })));
});

test("buildSystemAgentPrompt writes craft guidelines, forbids, and the inverse + fluid size rules", () => {
  const p = buildSystemAgentPrompt({ guidelines: ["free rule one"], forbid: ["free ban one"] }, { name: "X" });
  assert.ok(p.includes("## Craft Guidelines\n- free rule one"));
  assert.ok(p.includes("## Avoid / Forbid\n- free ban one"));
  const rules = p.slice(p.indexOf("## Rules"), p.indexOf("## Character"));
  for (const tok of ["--bg-inverse", "--fg-inverse", "--fg-inverse-muted", "--border-inverse", "--display-size", "--heading-size"]) {
    assert.ok(rules.includes(tok), tok);
  }
  const bare = buildSystemAgentPrompt({ guidelines: [], forbid: [] }, { name: "X" });
  assert.ok(!bare.includes("## Craft Guidelines") && !bare.includes("## Avoid / Forbid"));
});

test("buildAiPrompt exposes guidelines/forbid as empty placeholders with no starter content or sector anchors", () => {
  const p = buildAiPrompt();
  assert.ok(p.includes('"guidelines": [],'));
  assert.ok(p.includes('"forbid": [],'));
  assert.ok(!p.includes("sector"));
  for (const id of SECTOR_IDS) {
    // Not a label check: "editorial" is also a legitimate trait value.
    const { summary, sourceEnvelope, dna } = SECTOR_STARTERS[id];
    for (const s of [summary, sourceEnvelope]) assert.ok(!p.includes(s), s);
    for (const rule of [...dna.guidelines, ...dna.forbid]) assert.ok(!p.includes(rule), rule);
    assert.ok(!p.includes(dna.seeds.accent), dna.seeds.accent);
  }
});

const SURFACES = ["flat-tonal", "hairline", "specular", "soft-elevated", "hard-offset", "glass"];
const CONTAINMENTS = ["whitespace", "hairline", "tonal", "bordered"];
const tokenArr = (tokens) => Object.entries(tokens).map(([name, value]) => ({ name, value }));

test("canvasL extremes × 6 surfaces × 4 containments: 0 contract fails, 0 lint warnings", () => {
  for (const [mode, values] of [["light", [0.93, 1]], ["dark", [0, 0.22]]]) {
    for (const canvasL of values) {
      for (const surface of SURFACES) {
        for (const containment of CONTAINMENTS) {
          const dna = { mode, traits: { surface, containment }, seeds: { neutral: { hue: 60, chroma: 0.02, canvasL } } };
          const isDark = mode === "dark";
          const tag = JSON.stringify({ mode, canvasL, surface, containment });
          assert.deepEqual(contractFailures(dna, isDark), [], tag);
          assert.deepEqual(lintTokens(tokenArr(compileDnaTokens(dna, isDark))), [], tag);
        }
      }
    }
  }
});

test("dark canvasL: sunken never lighter than the canvas, surface lighter, borders >= 1.20 on both", () => {
  for (const canvasL of [0, 0.02, 0.1, 0.22]) {
    const r = resolveDna({ mode: "dark", seeds: { neutral: { hue: 245, chroma: 0.018, canvasL } } }, true);
    const L = (k) => hexToOklch(r.get(k)).L;
    assert.ok(L("--bg-sunken") <= L("--bg-canvas") + 1e-9, `sunken @${canvasL}`);
    assert.ok(L("--bg-surface") > L("--bg-canvas"), `surface @${canvasL}`);
    for (const bg of ["--bg-canvas", "--bg-surface"]) {
      assert.ok(contrastRatio(r.get("--border-subtle"), r.get(bg)) >= 1.2, `border on ${bg} @${canvasL}`);
    }
  }
  assert.equal(resolveDna({ mode: "dark", seeds: { neutral: { canvasL: 0 } } }, true).get("--bg-canvas"), "#000000");
});

test("canvasL drives only the primary mode, clamps per mode and keeps layered light surfaces below white", () => {
  const white = { mode: "light", seeds: { neutral: { hue: 0, chroma: 0, canvasL: 1 } } };
  assert.equal(resolveDna(white, false).get("--bg-canvas"), "#ffffff");
  // derived dark keeps the default canvas instead of clamping 1.0 into the dark range
  assert.equal(resolveDna(white, true).get("--bg-canvas"), resolveDna({ mode: "light", seeds: { neutral: { hue: 0, chroma: 0 } } }, true).get("--bg-canvas"));
  for (const surface of ["specular", "glass"]) {
    const L = hexToOklch(resolveDna({ ...white, traits: { surface } }, false).get("--bg-canvas")).L;
    assert.ok(Math.abs(L - CANVAS_L_RANGE.lightLayered[1]) < 0.005, `${surface} canvas ${L}`);
  }
  const lo = hexToOklch(resolveDna({ mode: "light", seeds: { neutral: { canvasL: 0.5 } } }, false).get("--bg-canvas")).L;
  assert.ok(Math.abs(lo - 0.93) < 0.005);
});

test("light canvasL 0.93: interactive fills stay distinct from the canvas", () => {
  const r = resolveDna({ mode: "light", seeds: { neutral: { hue: 220, chroma: 0.008, canvasL: 0.93 } } }, false);
  const canvas = hexToOklch(r.get("--bg-canvas")).L;
  for (const k of ["--bg-interactive", "--bg-interactive-hover", "--bg-sunken", "--bg-subtle"]) {
    assert.ok(Math.abs(hexToOklch(r.get(k)).L - canvas) >= 0.025, k);
  }
});

test("extractSeedDnaFromSystem keeps canvasL from raw CSS and from an existing DNA", () => {
  const built = buildSystem({ name: "W", css: compileDnaToCss({ mode: "light", seeds: { neutral: { hue: 0, chroma: 0, canvasL: 1 } } }) });
  assert.equal(extractSeedDnaFromSystem(built).seeds.neutral.canvasL, 1);
  assert.equal(extractSeedDnaFromSystem({ dna: { seeds: { neutral: { hue: 1, chroma: 0, canvasL: 0.97 } } } }).seeds.neutral.canvasL, 0.97);
});

test("overrides: only safe tokens apply, weights snap to the family, light geometry survives in .dark", () => {
  assert.ok(!SAFE_OVERRIDE_TOKENS.includes("--card-border"));
  assert.ok(SAFE_OVERRIDE_TOKENS.every((k) => !/^--(bg|fg|accent|raw|border-(?!width))/.test(k)));
  const dna = {
    mode: "light",
    typography: { heading: "'Lora', Georgia, serif" },
    overrides: {
      light: { "--fg-default": "#ff00ff", "--display-weight": "900", "--radius-control": "6px", "--bg-canvas": "#000" },
      dark: { "--heading-weight": "450" },
    },
  };
  const light = compileDnaTokens(dna, false);
  assert.equal(light["--fg-default"], "var(--raw-neutral-12)");
  assert.equal(light["--bg-canvas"], "var(--raw-neutral-1)");
  assert.equal(light["--display-weight"], "700");
  assert.equal(light["--radius-control"], "6px");
  const dark = compileDnaTokens(dna, true);
  assert.equal(dark["--radius-control"], "6px");
  assert.equal(dark["--display-weight"], "700");
  assert.equal(dark["--heading-weight"], "500");
  const css = compileDnaToCss(dna);
  const darkBlock = css.slice(css.indexOf(".dark {"));
  assert.ok(!/--radius-control:/.test(darkBlock), "light override must not be reverted in .dark");
  assert.equal(compileDnaTokens({ overrides: { common: { "--space-card": "2rem" } } }, true)["--space-card"], "2rem");
});

test("a pure sans DNA does not pull Newsreader through --raw-font-serif", () => {
  const css = compileDnaToCss({ typography: { heading: "'Inter', sans-serif", body: "'Inter', sans-serif" } });
  assert.ok(!css.includes("Newsreader"));
  assert.ok(buildAiPrompt().includes("300;400;500;600;700;800;900"));
  assert.ok(buildAiPrompt().includes("canvasL"));
  assert.ok(!/#3B82F6/i.test(buildAiPrompt()));
});
