import { test } from "node:test";
import assert from "node:assert/strict";
import { REFERENCE, REFERENCE_TOKEN_COUNT, coverage, templateCss } from "./schema.js";
import { CATEGORIES } from "./taxonomy.js";
import { buildSystem, mergeSystem, parseTokens } from "./parse.js";

test("REFERENCE group ids all have matching taxonomy categories", () => {
  const ids = new Set(CATEGORIES.map((c) => c.id));
  for (const g of REFERENCE) assert.ok(ids.has(g.id), `missing taxonomy category for ${g.id}`);
});

test("REFERENCE: every group non-empty, names unique, count matches", () => {
  const seen = new Set();
  for (const g of REFERENCE) {
    assert.ok(g.tokens.length > 0, `empty group ${g.id}`);
    for (const name of g.tokens) {
      assert.ok(!seen.has(name), `duplicate token ${name}`);
      seen.add(name);
    }
  }
  assert.equal(seen.size, REFERENCE_TOKEN_COUNT);
});

test("coverage: present / missing / extra split", () => {
  const cov = coverage(["--bg-canvas", "--fg-default", "--custom-foo"]);
  assert.equal(cov.present, 2);
  assert.equal(cov.missing, REFERENCE_TOKEN_COUNT - 2);
  assert.deepEqual(cov.extra, ["--custom-foo"]);
  assert.equal(cov.extraCount, 1);
});

test("coverage: full reference set = zero missing", () => {
  const cov = coverage(REFERENCE.flatMap((g) => g.tokens));
  assert.equal(cov.missing, 0);
  assert.equal(cov.pct, 100);
});

test("buildSystem: attaches coverage", () => {
  const sys = buildSystem({ name: "Tiny", css: ":root { --bg-canvas: #fff; --fg-default: #111; }" });
  assert.equal(sys.coverage.present, 2);
  assert.equal(sys.coverage.expected, REFERENCE_TOKEN_COUNT);
});

test("templateCss: full skeleton parses to zero tokens, subset scaffolds only requested names", () => {
  const full = templateCss();
  assert.equal(parseTokens(full).length, 0);
  for (const g of REFERENCE) {
    for (const n of g.tokens) assert.ok(full.includes(`${n}: ;`));
  }
  const sub = templateCss(["--bg-canvas", "--btn-radius"]);
  assert.ok(sub.includes("--bg-canvas: ;"));
  assert.ok(sub.includes("--btn-radius: ;"));
  assert.ok(!sub.includes("--tooltip-bg"));
});

test("mergeSystem: later block fills gaps and overrides", () => {
  const s1 = buildSystem({ name: "S", css: ":root { --bg-canvas: #fff; --fg-default: #111; }" });
  const s2 = mergeSystem(s1, "--fg-default: #222; --accent-solid: #2563eb;");
  assert.equal(s2.coverage.present, 3);
});
