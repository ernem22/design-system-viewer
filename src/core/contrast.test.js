import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parseRgb, contrastRatio, rating, apcaContrast, apcaLc,
  parseColorRgba, compositeOver, compositeOverHex, evaluateContract,
  CONTRAST_CONTRACT, CONTRAST_PAIRS,
} from "./contrast.js";

test("parseRgb: pulls a triple from any rgb-ish string", () => {
  assert.deepEqual(parseRgb("rgb(255, 255, 255)"), [255, 255, 255]);
  assert.deepEqual(parseRgb("rgba(0, 0, 0, 0.5)"), [0, 0, 0]);
  assert.deepEqual(parseRgb("12 34 56"), [12, 34, 56]);
  // naive: takes the first 3 numbers of anything. Fine — app.js only ever
  // feeds it browser-computed rgb(); Node tests pass explicit triples.
  assert.equal(parseRgb("nope"), null);
});

test("contrastRatio: known WCAG anchors", () => {
  assert.equal(Math.round(contrastRatio([0, 0, 0], [255, 255, 255])), 21);
  assert.equal(contrastRatio([255, 255, 255], [255, 255, 255]), 1);
  const midGrey = contrastRatio("rgb(119,119,119)", "rgb(255,255,255)");
  assert.ok(midGrey > 4 && midGrey < 5, `#777 on white ~4.48, got ${midGrey}`);
});

test("contrastRatio: unparseable colour -> null", () => {
  assert.equal(contrastRatio("oklch(0.2 0 0)", "#fff"), null);
});

test("rating: AA / AAA thresholds", () => {
  assert.equal(rating(21).label, "AAA");
  assert.equal(rating(4.6).label, "AA");
  assert.equal(rating(3.2).pass, "large");
  assert.equal(rating(2).pass, false);
  assert.equal(rating(null).label, "—");
});

test("apcaContrast / apcaLc match APCA-W3 0.0.98G-4g anchors", () => {
  const close = (actual, expected, msg) => {
    assert.ok(actual !== null && Math.abs(actual - expected) < 0.01, `${msg}: ${actual} vs ${expected}`);
  };
  close(apcaContrast([0, 0, 0], [255, 255, 255]), 106.0407, "black on white");
  close(apcaContrast("#FFFFFF", "#000000"), -107.8847, "white on black");
  close(apcaContrast("#888888", "#FFFFFF"), 63.0565, "#888 on white");
  close(apcaContrast("#FFFFFF", "#888888"), -68.5415, "white on #888");
  close(apcaContrast("#FFFFFF", "#2563EB"), -80.2479, "white on #2563EB");
  close(apcaContrast("#111214", "#FACC15"), 78.6244, "#111214 on #FACC15");
  close(apcaLc("rgb(255, 255, 255)", "#000000"), 107.8847, "apcaLc magnitude");
  assert.equal(apcaContrast("oklch(0.2 0 0)", "#fff"), null);
  assert.equal(apcaLc("not-a-color", "#fff"), null);
});

test("CONTRAST_PAIRS includes inverse text and muted pairs", () => {
  assert.ok(CONTRAST_PAIRS.some(([fg, bg]) => fg === "--fg-inverse" && bg === "--bg-inverse"));
  assert.ok(CONTRAST_PAIRS.some(([fg, bg]) => fg === "--fg-inverse-muted" && bg === "--bg-inverse"));
});

test("parseColorRgba is strict about channels, ranges and colour spaces", () => {
  assert.deepEqual(parseColorRgba("#f00"), [255, 0, 0, 1]);
  assert.deepEqual(parseColorRgba("#f000"), [255, 0, 0, 0]);
  assert.deepEqual(parseColorRgba("#11223344"), [17, 34, 51, 68 / 255]);
  assert.deepEqual(parseColorRgba("rgba(1, 2, 3, 0.5)"), [1, 2, 3, 0.5]);
  assert.deepEqual(parseColorRgba("rgb(1 2 3 / 50%)"), [1, 2, 3, 0.5]);
  assert.deepEqual(parseColorRgba("transparent"), [0, 0, 0, 0]);
  assert.deepEqual(parseColorRgba("12 34 56"), [12, 34, 56, 1]);
  assert.deepEqual(parseColorRgba([1, 2, 3, 0.25]), [1, 2, 3, 0.25]);
  for (const bad of [[null, null, null], ["1", "2", "3"], [NaN, 0, 0], "rgb(300,300,300)", "-1 0 0", "oklch(0.2 0 0)", "hsl(0 0% 0%)"]) {
    assert.equal(parseColorRgba(bad), null, String(bad));
  }
  assert.equal(apcaContrast("rgb(300,300,300)", "#000"), null);
  assert.equal(apcaContrast([null, null, null], "#fff"), null);
  assert.equal(apcaLc("#000", [null, null, null]), null);
});

test("compositeOver / compositeOverHex alpha-blend onto an opaque background", () => {
  assert.deepEqual(compositeOver("rgba(255, 255, 255, 0.5)", "#000000"), [127.5, 127.5, 127.5]);
  assert.deepEqual(compositeOver("#123456", "#ffffff"), [18, 52, 86]);
  assert.deepEqual(compositeOver("transparent", "#abcdef"), [171, 205, 239]);
  assert.equal(compositeOverHex("rgba(255, 255, 255, 0.72)", "#000000"), "#b8b8b8");
  assert.equal(compositeOverHex("oklch(1 0 0)", "#000000"), null);
});

test("evaluateContract composites translucent backgrounds over `under` and translucent text over the result", () => {
  const tokens = {
    "--bg-canvas": "#000000",
    "--bg-surface": "rgba(255, 255, 255, 0.5)",
    "--fg-default": "#ffffff",
    "--fg-muted": "rgba(0, 0, 0, 0.5)",
  };
  const results = evaluateContract(tokens);
  const find = (fg, bg) => results.find((r) => r.fg === fg && r.bg === bg);
  const onSurface = find("--fg-default", "--bg-surface");
  assert.equal(onSurface.effectiveBg, "#808080");
  assert.equal(onSurface.passWcag, false);
  assert.equal(onSurface.pass, false);
  assert.equal(find("--fg-muted", "--bg-surface").effectiveFg, "#404040");
  assert.equal(find("--fg-default", "--bg-canvas").pass, true);
  assert.equal(find("--fg-link", "--bg-canvas"), undefined);
  assert.deepEqual(evaluateContract(new Map(Object.entries(tokens))), results);
});

test("evaluateContract onlyLint and CONTRAST_PAIRS both derive from CONTRAST_CONTRACT", () => {
  const all = Object.fromEntries(CONTRAST_CONTRACT.flatMap((r) => [[r.fg, "#000000"], [r.bg, "#ffffff"]]));
  assert.equal(evaluateContract(all).length, CONTRAST_CONTRACT.length);
  assert.equal(evaluateContract(all, { onlyLint: true }).length, CONTRAST_CONTRACT.filter((r) => r.lint).length);
  assert.equal(CONTRAST_PAIRS.length, 14);
  assert.deepEqual(CONTRAST_PAIRS, CONTRAST_CONTRACT.filter((r) => r.ui).map((r) => [r.fg, r.bg, r.label]));
});
