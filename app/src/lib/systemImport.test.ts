import { describe, expect, it } from "vitest";
import { parseTokens } from "../../../src/core/parse.js";
import {
  detectImportFormat,
  detectPrefixes,
  extraSuggestions,
  isSchemaName,
  mergePreview,
  nameSimilarity,
  readSystemJson,
  stripPrefix,
  suggestSchemaName,
} from "./systemImport.ts";

// Issue #124: the import sources. These are the pure readers behind the
// dialog's Source step — a JSON export has to come back in, a vendor prefix has
// to be strippable, and a name the schema does not have has to be offered a
// near-miss suggestion instead of silently scoring as an extra.

const JSON_EXPORT = JSON.stringify({
  name: "Aurora",
  slug: "aurora",
  css: ":root {\n  --bg-canvas: #0a0a0f;\n}",
  createdAt: "2026-09-10T00:00:00.000Z",
  updatedAt: "2026-09-10T00:00:00.000Z",
});

describe("detectImportFormat", () => {
  it("reads a CSS block with a token line", () => {
    expect(detectImportFormat("--bg-canvas: #fff;")).toBe("css");
  });

  it("reads our own JSON export", () => {
    expect(detectImportFormat(JSON_EXPORT)).toBe("system-json");
  });

  it("rejects JSON without a css field, and plain text", () => {
    expect(detectImportFormat('{"name":"x"}')).toBe("unknown");
    expect(detectImportFormat("hello world")).toBe("unknown");
    expect(detectImportFormat("")).toBe("unknown");
  });
});

describe("readSystemJson", () => {
  it("returns the name, slug and css", () => {
    expect(readSystemJson(JSON_EXPORT)).toEqual({
      name: "Aurora",
      slug: "aurora",
      css: ":root {\n  --bg-canvas: #0a0a0f;\n}",
    });
  });

  it("falls back to the slug, then to Untitled", () => {
    expect(readSystemJson('{"slug":"ds","css":"--bg-canvas: #fff;"}').name).toBe("ds");
    expect(readSystemJson('{"css":"--bg-canvas: #fff;"}').name).toBe("Untitled");
  });

  it("explains a recoverable failure instead of returning an empty system", () => {
    expect(() => readSystemJson("not json")).toThrow(/valid JSON/);
    expect(() => readSystemJson('[{"css":"--a: 1;"}]')).toThrow(/array/);
    expect(() => readSystemJson('{"name":"x"}')).toThrow(/css/);
  });
});

describe("detectPrefixes", () => {
  const prefixed = ["--ds-color-bg: #fff;", "--ds-color-text: #000;", "--ds-space-4: 16px;"].join("\n");

  it("finds a vendor prefix the schema does not use", () => {
    expect(detectPrefixes(prefixed)).toEqual(["ds"]);
  });

  it("finds nothing in a block that is already schema-shaped", () => {
    expect(detectPrefixes("--bg-canvas: #fff;\n--fg-default: #000;")).toEqual([]);
  });

  it("ignores a single occurrence (a one-off name is not a prefix)", () => {
    expect(detectPrefixes("--ds-color-bg: #fff;\n--fg-default: #000;")).toEqual([]);
  });
});

describe("stripPrefix", () => {
  it("rewrites names and var() references to them", () => {
    const css = "--ds-bg-canvas: #fff;\n--fg-default: var(--ds-bg-canvas);";
    expect(stripPrefix(css, "ds")).toBe("--bg-canvas: #fff;\n--fg-default: var(--bg-canvas);");
  });

  it("accepts the prefix with or without its leading dashes", () => {
    expect(stripPrefix("--ds-bg-canvas: #fff;", "--ds-")).toBe("--bg-canvas: #fff;");
  });

  it("is a no-op for an empty prefix", () => {
    expect(stripPrefix("--ds-bg-canvas: #fff;", "")).toBe("--ds-bg-canvas: #fff;");
  });

  it("never rewrites a longer name that merely contains the prefix", () => {
    expect(stripPrefix("--foo--ds-x: 1;", "ds")).toBe("--foo--ds-x: 1;");
    expect(stripPrefix("--brand--ds-bg: #fff;", "ds")).toBe("--brand--ds-bg: #fff;");
  });

  it("still rewrites the prefix at a reference position", () => {
    expect(stripPrefix("--fg-default: var(--ds-bg-canvas);", "ds")).toBe(
      "--fg-default: var(--bg-canvas);",
    );
  });
});

describe("near-miss suggestions", () => {
  it("scores an abbreviation of the same idea high", () => {
    expect(nameSimilarity("--background-canvas", "--bg-canvas")).toBeGreaterThan(0.75);
  });

  it("scores a different idea low", () => {
    expect(nameSimilarity("--background-canvas", "--bg-surface")).toBeLessThan(0.75);
    expect(suggestSchemaName("--background-canvas")).toBe("--bg-canvas");
  });

  it("suggests the schema name for a rename", () => {
    expect(suggestSchemaName("--background-canvas")).toBe("--bg-canvas");
    expect(suggestSchemaName("--bg")).toBe("--bg-canvas");
  });

  it("never suggests for a name the schema already has, or for noise", () => {
    expect(suggestSchemaName("--bg-canvas")).toBeNull();
    expect(suggestSchemaName("--totally-unrelated-noise")).toBeNull();
  });

  it("lists the extras with their suggestions", () => {
    expect(extraSuggestions("--bg-canvas: #fff;\n--background-canvas: #eee;")).toEqual([
      { name: "--background-canvas", suggest: "--bg-canvas" },
    ]);
  });
});

describe("isSchemaName", () => {
  it("tells a schema name from an extra", () => {
    expect(isSchemaName("--text-base")).toBe(true);
    expect(isSchemaName("--color-background")).toBe(false);
  });
});

// Issue #125: merge mode's review step. A merge is last-write, so the counts
// have to classify every incoming name against the target's current value.
describe("mergePreview", () => {
  const target = "--bg-canvas: #ffffff;\n--fg-default: #000000;";

  it("classifies added, overridden and unchanged against the target", () => {
    const incoming = "--bg-canvas: #000000;\n--fg-default: #000000;\n--accent-solid: #ff0000;";
    expect(mergePreview(target, incoming)).toEqual({ added: 1, overridden: 1, unchanged: 1 });
  });

  it("reports an empty incoming block as all zeros", () => {
    expect(mergePreview(target, "")).toEqual({ added: 0, overridden: 0, unchanged: 0 });
  });

  it("counts every name in an empty target as added", () => {
    expect(mergePreview("", "--a: 1;\n--b: 2;")).toEqual({ added: 2, overridden: 0, unchanged: 0 });
  });
});

// Issue #214, slice 2: the Tokens tab JSON export round-trips. The export is
// `JSON.stringify(system)` (TokensView), so reading it back must yield the
// same CSS and the same tokens — otherwise a system can leave and never come
// back.
describe("JSON export round-trip (#214)", () => {
  it("export → import yields the same tokens", () => {
    const system = {
      name: "Aurora",
      slug: "aurora",
      css: "--bg-canvas: #0a0a0f;\n--fg-default: #f0f0f3;",
      createdAt: "2026-09-10T00:00:00.000Z",
      updatedAt: "2026-09-10T00:00:00.000Z",
    };
    const exported = JSON.stringify(system, null, 2);
    expect(detectImportFormat(exported)).toBe("system-json");
    const imported = readSystemJson(exported);
    expect(imported.css).toBe(system.css);
    expect(imported.name).toBe(system.name);
    const before = parseTokens(system.css) as unknown[];
    const after = parseTokens(imported.css) as unknown[];
    expect(after).toHaveLength(before.length);
    expect(after).toEqual(before);
  });
});
