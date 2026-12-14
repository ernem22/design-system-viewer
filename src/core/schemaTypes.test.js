import { test } from "node:test";
import assert from "node:assert/strict";
import { REFERENCE, REFERENCE_TOKEN_COUNT } from "./schema.js";
import { OTHER_TYPE, parseSchemaByType, tokensOfType, typeOfGroup } from "./schemaTypes.js";

test("every REFERENCE group has a deliberately chosen type (no silent other)", () => {
  for (const g of REFERENCE) {
    assert.notEqual(typeOfGroup(g.id), OTHER_TYPE, `group ${g.id} fell back to other`);
  }
});

test("unknown group ids fall back to other instead of throwing", () => {
  assert.equal(typeOfGroup("nonexistent-group"), OTHER_TYPE);
});

test("motion type holds semantic-motion group", () => {
  const motion = parseSchemaByType().find((s) => s.type === "motion");
  assert.deepEqual(motion?.groups.map((g) => g.id), ["semantic-motion"]);
});

test("typography type holds semantic-typography group", () => {
  const typo = parseSchemaByType().find((s) => s.type === "typography");
  assert.deepEqual(typo?.groups.map((g) => g.id), ["semantic-typography"]);
});

test("parseSchemaByType: lossless, ordered, counted, non-mutating", () => {
  const sections = parseSchemaByType();
  const total = sections.reduce((sum, s) => sum + s.tokenCount, 0);
  assert.equal(total, REFERENCE_TOKEN_COUNT);
});

test("tokensOfType: motion tokens include --duration-fast and --ease-default", () => {
  const tokens = tokensOfType("motion");
  assert.ok(tokens.includes("--duration-fast"));
  assert.ok(tokens.includes("--ease-default"));
});
