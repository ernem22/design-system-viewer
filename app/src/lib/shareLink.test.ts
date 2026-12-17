import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { deflateRawSync, inflateRawSync } from "node:zlib";
import type { DesignSystemDna } from "../systems/store.ts";
import { compileDnaToCss } from "../../../src/core/compiler.js";
import {
  decode,
  decodeSystem,
  encode,
  encodeSystem,
  SHARE_EMBED_LIMIT,
} from "./shareLink.ts";
import { parseThemes, parseTokens } from "../../../src/core/parse.js";

// Issue #337: "Copy link to this view" copied a URL with no system data, so a
// recipient with only the bundled catalogue opened some other system. The `s`
// payload embeds the tokens (minified, deflate-raw, base64url). RED on the
// parent commit, where shareLink.ts does not exist.

const UNSAFE_VALUE = /(url\(|@import|expression\(|javascript:)/i;

function bundled(slug: string): { name: string; css: string; dna: DesignSystemDna } {
  return JSON.parse(
    readFileSync(new URL(`../../../systems/${slug}.json`, import.meta.url), "utf8"),
  ) as { name: string; css: string; dna: DesignSystemDna };
}

async function encodeRaw(payload: unknown): Promise<string> {
  return deflateRawSync(JSON.stringify(payload)).toString("base64url");
}

function readRaw(encoded: string): Record<string, unknown> {
  return JSON.parse(inflateRawSync(Buffer.from(encoded, "base64url")).toString()) as Record<string, unknown>;
}

function bundledCss(slug: string): { name: string; css: string } {
  const raw = JSON.parse(
    readFileSync(new URL(`../../../systems/${slug}.json`, import.meta.url), "utf8"),
  ) as { name: string; css: string };
  return { name: raw.name, css: raw.css };
}

describe("shareLink round-trip (issue #337)", () => {
  it("round-trips hydrogen-swiss's CSS token-for-token within the embed limit", async () => {
    const { name, css } = bundledCss("hydrogen-swiss");
    const encoded = await encode({ name, css });
    expect(encoded.length).toBeLessThanOrEqual(SHARE_EMBED_LIMIT);
    expect(encoded.length).toBeLessThanOrEqual(7000);

    const decoded = await decode(encoded);
    expect(decoded.name).toBe(name);
    // Token-for-token: the same parsed stream the viewer renders, unsafe
    // values aside (perp-ultra-v2 ships none, so this is the whole stream).
    const expected = (
      parseTokens(css) as { name: string; value: string }[]
    ).filter((t) => !UNSAFE_VALUE.test(t.value));
    expect(decoded.tokens).toEqual(expected);
    expect(decoded.dropped).toBe(
      (parseTokens(css) as unknown[]).length - expected.length,
    );
  });

  it("drops a url(...) value and reports 1 dropped", async () => {
    const encoded = await encodeSystem({
      name: "Unsafe demo",
      css: ":root { --ok: #ffffff; --x: url(https://e.example/a.png); }",
    });
    const decoded = await decodeSystem(encoded);
    expect(decoded.tokens.map((t) => t.name)).not.toContain("--x");
    expect(decoded.tokens.map((t) => t.name)).toContain("--ok");
    expect(decoded.dropped).toBe(1);
  });

  it("rejects a damaged payload instead of applying it", async () => {
    await expect(decode("a".repeat(100))).rejects.toThrow();
    await expect(decode("!!!not-a-payload!!!")).rejects.toThrow();
    await expect(decode("a".repeat(20001))).rejects.toThrow();
  });
});

describe("shareLink v2: full handoff", () => {
  it.each(["hydrogen-swiss", "carbon-technical", "botanical-editorial", "obsidian-glass"])(
    "%s round-trips as compact DNA with dark tokens and rules intact",
    async (slug) => {
      const { name, css, dna } = bundled(slug);
      const withRules: DesignSystemDna = {
        ...dna,
        sector: dna.sector ?? "editorial",
        guidelines: dna.guidelines ?? ["Keep rules thin; separate with space."],
        forbid: dna.forbid ?? ["Drop shadows."],
      };
      const encoded = await encode({ name, css, dna: withRules });
      expect(encoded.length).toBeLessThanOrEqual(SHARE_EMBED_LIMIT);
      expect(readRaw(encoded)).toEqual({ v: 2, n: name, d: withRules });

      const decoded = await decode(encoded);
      expect(decoded.dropped).toBe(0);
      expect(decoded.dna).toEqual(withRules);
      expect(decoded.dna?.guidelines).toEqual(withRules.guidelines);
      expect(decoded.dna?.forbid).toEqual(withRules.forbid);
      expect(decoded.dna?.sector).toBe(withRules.sector);
      expect(parseThemes(decoded.css)).toEqual(parseThemes(css));
    },
  );

  it("still decodes a v1 link, keeping its .dark block separate", async () => {
    const encoded = await encodeRaw({
      v: 1,
      n: "Legacy",
      c: ":root { --bg-canvas: #ffffff; --fg-default: #111111; } .dark { --bg-canvas: #000000; --x: url(a.png); }",
    });
    const decoded = await decode(encoded);
    expect(decoded.name).toBe("Legacy");
    expect(decoded.dna).toBeUndefined();
    expect(decoded.dropped).toBe(1);
    expect(parseThemes(decoded.css)).toEqual({
      base: [
        { name: "--bg-canvas", value: "#ffffff" },
        { name: "--fg-default", value: "#111111" },
      ],
      dark: [{ name: "--bg-canvas", value: "#000000" }],
    });
  });

  it("round-trips hand-written CSS with a .dark block", async () => {
    const css = ":root { --bg-canvas: #ffffff; } .dark { --bg-canvas: #0a0a0a; }";
    const encoded = await encode({ name: "Raw", css });
    expect(readRaw(encoded)).toEqual({ v: 2, n: "Raw", c: css });
    const decoded = await decode(encoded);
    expect(parseThemes(decoded.css)).toEqual(parseThemes(css));
  });

  it("carries CSS beside the DNA when the two have diverged", async () => {
    const { name, css, dna } = bundled("hydrogen-swiss");
    const edited = css.replace("--border-width: 1px;", "--border-width: 3px;");
    expect(edited).not.toBe(css);
    const encoded = await encode({ name, css: edited, dna });
    expect(readRaw(encoded).c).toBeTypeOf("string");
    const decoded = await decode(encoded);
    expect(parseThemes(decoded.css)).toEqual(parseThemes(edited));
    expect(decoded.dna).toEqual(dna);
  });

  it("strips url(...) and declaration breakouts injected through the DNA", async () => {
    const encoded = await encodeRaw({
      v: 2,
      n: "Evil",
      d: {
        format: "dsv-dna-v2",
        name: "url(https://e.example/n)",
        thesis: { metaphor: "javascript:alert(1)" },
        typography: { body: "url(https://e.example/f), sans-serif", mono: "Menlo; } body { color: red" },
        overrides: { all: { "--bg-canvas": "url(https://e.example/bg.png)", "--fg-default": "#123456" } },
        guidelines: ["Keep it calm.", "@import 'https://e.example/x.css'"],
        forbid: ["expression(alert(1))", "No gradients; no glow."],
      },
    });
    const decoded = await decode(encoded);
    expect(decoded.dropped).toBe(7);
    expect(JSON.stringify(decoded.dna)).not.toMatch(UNSAFE_VALUE);
    expect(decoded.dna?.typography).toEqual({});
    expect(decoded.dna?.overrides?.all).toEqual({ "--fg-default": "#123456" });
    expect(decoded.dna?.guidelines).toEqual(["Keep it calm."]);
    expect(decoded.dna?.forbid).toEqual(["No gradients; no glow."]);
    expect(decoded.css).not.toMatch(UNSAFE_VALUE);
    expect(compileDnaToCss(decoded.dna!)).not.toMatch(UNSAFE_VALUE);
  });

  it("rejects a v2 payload with neither CSS nor DNA", async () => {
    await expect(decode(await encodeRaw({ v: 2, n: "Empty" }))).rejects.toThrow();
    await expect(decode(await encodeRaw({ v: 3, n: "Future", c: ":root{}" }))).rejects.toThrow();
  });
});
