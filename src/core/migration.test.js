import { test } from "node:test";
import assert from "node:assert/strict";
import { computeCoverage, coverage, templateCss, REFERENCE, REFERENCE_TOKEN_COUNT } from "./schema.js";
import { buildSystem, lintTokens, parseTokens } from "./parse.js";
import { CATEGORIES, categorize } from "./taxonomy.js";

const bucketOf = (name) => {
  const groups = categorize([{ name, value: "x" }]);
  return groups[0]?.id;
};

test("migration v2: every REFERENCE group has a matching taxonomy category", () => {
  const catIds = new Set(CATEGORIES.map((c) => c.id));
  for (const g of REFERENCE) {
    assert.ok(catIds.has(g.id), `REFERENCE group "${g.id}" has no matching taxonomy category`);
  }
});

test("migration v2: 3-tier groups exist in schema + taxonomy", () => {
  const refIds = new Set(REFERENCE.map((g) => g.id));
  for (const id of [
    "raw-neutral", "raw-accent", "raw-status", "raw-font", "raw-radius", "raw-space",
    "semantic-surface", "semantic-foreground", "semantic-accent", "semantic-status",
    "semantic-border", "semantic-elevation", "semantic-typography", "semantic-geometry",
    "semantic-motion", "semantic-charts", "semantic-z",
    "component-button", "component-card", "component-input", "component-controls",
    "component-nav", "component-tabs", "component-dialog", "component-popover",
    "component-tooltip", "component-badge-table",
  ]) {
    assert.ok(refIds.has(id), `REFERENCE missing group "${id}"`);
  }
});

test("migration v2: every token buckets into its own schema group", () => {
  const bad = [];
  for (const g of REFERENCE) {
    for (const name of g.tokens) {
      if (bucketOf(name) !== g.id) bad.push(`${name} (want ${g.id}, got ${bucketOf(name)})`);
    }
  }
  assert.deepEqual(bad, [], "every token must categorize into its schema group");
});

test("migration v2: token aliases round-trip without warnings", () => {
  const sys = buildSystem({
    name: "Aliased",
    css: `:root {
      --raw-neutral-12: #111111;
      --fg-default: var(--raw-neutral-12);
      --radius-control: 4px;
      --btn-radius: var(--radius-control);
      --duration-fast: 80ms;
      --ease-default: cubic-bezier(0.2, 0, 0, 1);
    }`,
  });
  const map = Object.fromEntries(
    sys.groups.flatMap((g) => g.tokens).map((t) => [t.name, t.value]),
  );
  assert.equal(map["--fg-default"], "var(--raw-neutral-12)", "alias value preserved verbatim");
  assert.deepEqual(sys.warnings, [], "defined refs produce no warnings");
  assert.equal(bucketOf("--btn-radius"), "component-button");
});

test("migration v2: undefined var() refs still warn, never block", () => {
  const warnings = lintTokens(parseTokens("--btn-radius: var(--radius-missing);"));
  assert.equal(warnings.length, 1);
  assert.match(warnings[0].msg, /undefined variable --radius-missing/);
});

test("migration v2: template skeleton and computeCoverage cover full v2 set", () => {
  const full = templateCss();
  assert.equal(parseTokens(full).length, 0);
  const subset = templateCss(["--bg-canvas", "--btn-radius"]);
  assert.ok(subset.includes("--bg-canvas: ;"));
  assert.ok(subset.includes("--btn-radius: ;"));
  const cov = computeCoverage(REFERENCE.flatMap((g) => g.tokens));
  assert.equal(cov.expected, REFERENCE_TOKEN_COUNT);
  assert.equal(cov.missing, 0);
  assert.equal(cov.pct, 100);
  assert.equal(coverage([]).present, 0);
});
