// Shared-system link payload (issue #337) — encode and decode.
//
// A copied view link carries no system data on its own (urlState's params
// describe which system, not what is in it), and a recipient has only the
// bundled catalogue: a link to a sender-added or edited system opens on some
// other system, or on nothing. This module embeds the active system's tokens
// in the link as one `s` param: serialised as `{ v: 2, n: name, c?: css, d?: dna }`
// (`c` is omitted when `d` compiles to that exact CSS; `v: 1` links, which
// carry only `c`, still decode), compressed with the browser's
// `CompressionStream("deflate-raw")`, and emitted as unpadded base64url.
// No new dependencies. Both directions are async (the platform streams are).

import { parseThemes, parseTokens } from "../../../src/core/parse.js";
import { compileDnaToCss } from "../../../src/core/compiler.js";
import type { DesignSystemDna } from "../systems/store.ts";

export interface SharedSystemInput {
  name: string;
  css: string;
  dna?: DesignSystemDna;
}

export interface SharedToken {
  name: string;
  value: string;
}

export interface DecodedSharedSystem {
  name: string;
  /** Sanitised stylesheet rebuilt from the kept tokens only — never the raw
      string. Apply or store this, never the payload's `c` field. */
  css: string;
  /** Flat token stream of `css` (a `.dark` value wins over its base value). */
  tokens: SharedToken[];
  /** Token and DNA values refused as unsafe (url(, @import, expression(,
      javascript:). Reported in the banner. */
  dropped: number;
  dna?: DesignSystemDna;
}

/** Copy path refuses to embed a payload past this many characters and falls
    back to a system-less link instead. perp-ultra-v2 (the largest bundled
    system) encodes to ~4.6k chars, comfortably inside. */
export const SHARE_EMBED_LIMIT = 7000;

/** Decode refuses input past this many characters, or inflating past 200 KB
    (decompression-bomb guard), before even looking at the JSON. */
const MAX_INPUT_CHARS = 20000;
const MAX_OUTPUT_BYTES = 200 * 1024;

/** Values that must never reach a live stylesheet or the network log:
    remote fetches, stylesheet imports, and script vectors. Case-insensitive,
    matched against the parsed value (not the raw payload) so casing or
    spacing around the keyword cannot smuggle one through. */
const UNSAFE_VALUE = /(url\(|@import|expression\(|javascript:)/i;

/** Drop comments, collapse every whitespace run to one space. parseTokens
    already strips comments and normalises space, so this only shrinks the
    payload — the token stream is unchanged. */
export function minifyCss(css: string): string {
  return String(css ?? "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function bytesToBase64Url(bytes: Uint8Array): string {
  const g = globalThis as unknown as { Buffer?: { from: (b: Uint8Array) => { toString: (e: string) => string } } };
  if (typeof g.Buffer !== "undefined") return g.Buffer.from(bytes).toString("base64url");
  let bin = "";
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlToBytes(s: string): Uint8Array {
  const g = globalThis as unknown as { Buffer?: { from: (s: string, e: string) => Uint8Array } };
  if (typeof g.Buffer !== "undefined") return new Uint8Array(g.Buffer.from(s, "base64url"));
  let b64 = s.replace(/-/g, "+").replace(/_/g, "/");
  const pad = b64.length % 4;
  if (pad) b64 += "=".repeat(4 - pad);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function deflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const stream = new CompressionStream("deflate-raw");
  const writer = stream.writable.getWriter();
  const reader = stream.readable.getReader();
  // The readable side must drain concurrently with writing: Chromium applies
  // backpressure to the writable side, so awaiting write()/close() before
  // the first read() never resolves in a real browser.
  const chunks: Uint8Array[] = [];
  let total = 0;
  const reading = (async () => {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      total += value.length;
    }
  })();
  try {
    await writer.write(data);
    await writer.close();
  } catch (e) {
    try {
      await reader.cancel();
    } catch {
      /* already closed — the write error below is the signal */
    }
    // The drain above already rejected against the same stream error; settle
    // it here so its rejection is consumed, not reported as unhandled.
    try {
      await reading;
    } catch {
      /* the write error below is the signal */
    }
    throw e;
  }
  await reading;
  const out = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}

async function inflateRaw(data: Uint8Array): Promise<string> {
  const stream = new DecompressionStream("deflate-raw");
  const writer = stream.writable.getWriter();
  const reader = stream.readable.getReader();
  // Same backpressure deadlock as deflateRaw above: drain while writing.
  const chunks: Uint8Array[] = [];
  let total = 0;
  const reading = (async () => {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > MAX_OUTPUT_BYTES) {
        try {
          await reader.cancel();
        } catch {
          /* already closed — the throw below is the signal */
        }
        throw new Error("shared link payload too large");
      }
      chunks.push(value);
    }
  })();
  try {
    await writer.write(data);
    await writer.close();
  } catch (e) {
    try {
      await reader.cancel();
    } catch {
      /* already closed — the write error below is the signal */
    }
    // The drain above already rejected against the same stream error; settle
    // it here so its rejection is consumed, not reported as unhandled.
    try {
      await reading;
    } catch {
      /* the write error below is the signal */
    }
    throw e;
  }
  await reading;
  const out = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return new TextDecoder().decode(out);
}

/** Serialise, compress and encode one system for the `s` param. */
export async function encodeSystem(input: SharedSystemInput): Promise<string> {
  const css = minifyCss(input.css);
  const { dna } = input;
  let compiled: string | null = null;
  if (dna) {
    try {
      compiled = minifyCss(compileDnaToCss(dna));
    } catch {
      /* uncompilable DNA still travels beside its CSS */
    }
  }
  const payload = JSON.stringify(
    dna && compiled === css
      ? { v: 2, n: input.name, d: dna }
      : { v: 2, n: input.name, c: css, ...(dna ? { d: dna } : {}) },
  );
  const compressed = await deflateRaw(new TextEncoder().encode(payload));
  return bytesToBase64Url(compressed);
}

/** DNA fields whose strings are free prose and never reach a stylesheet. */
const PROSE_KEYS = new Set(["guidelines", "forbid", "thesis", "name", "slug"]);
/** Characters that let a compiled value leave its declaration, or (backslash)
    spell an unsafe keyword as a CSS escape. DNA is recompiled by the Studio
    without passing through the token sanitiser, so it is checked here. */
const CSS_BREAKOUT = /[{};\\]/;
const MAX_DNA_DEPTH = 8;

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

function sanitizeDna(raw: Record<string, unknown>): {
  dna: DesignSystemDna | undefined;
  dropped: number;
} {
  let dropped = 0;
  const walk = (value: unknown, css: boolean, depth: number): unknown => {
    if (typeof value === "string") {
      if (UNSAFE_VALUE.test(value) || (css && CSS_BREAKOUT.test(value))) {
        dropped++;
        return undefined;
      }
      return value;
    }
    if (typeof value !== "object" || value === null) return value;
    if (depth >= MAX_DNA_DEPTH) return undefined;
    if (Array.isArray(value)) {
      return value.map((v) => walk(v, css, depth + 1)).filter((v) => v !== undefined);
    }
    const out: Record<string, unknown> = {};
    for (const [key, v] of Object.entries(value)) {
      if (key === "__proto__" || key === "constructor" || key === "prototype") continue;
      // Keys can be emitted as custom-property names (overrides).
      if (UNSAFE_VALUE.test(key) || CSS_BREAKOUT.test(key)) {
        dropped++;
        continue;
      }
      const clean = walk(v, depth === 0 ? !PROSE_KEYS.has(key) : css, depth + 1);
      if (clean !== undefined) out[key] = clean;
    }
    return out;
  };
  const dna = walk(raw, true, 0) as Record<string, unknown>;
  for (const key of ["traits", "seeds", "typography", "overrides", "thesis"]) {
    if (key in dna && !isRecord(dna[key])) delete dna[key];
  }
  for (const key of ["guidelines", "forbid"]) {
    const list = dna[key];
    if (Array.isArray(list)) dna[key] = list.filter((v) => typeof v === "string");
    else delete dna[key];
  }
  for (const key of ["format", "slug", "name", "mode", "sector"]) {
    if (key in dna && typeof dna[key] !== "string") delete dna[key];
  }
  try {
    compileDnaToCss(dna);
  } catch {
    return { dna: undefined, dropped };
  }
  return { dna: dna as DesignSystemDna, dropped };
}

/** Inverse of encodeSystem: decompress, validate, sanitise. Rejects input
    longer than 20000 chars, output past 200 KB, invalid JSON, or an unknown
    `v` by throwing — the caller toasts "This shared link is damaged" and
    continues normally. The stylesheet is rebuilt from parsed base and dark
    tokens only, dropping unsafe values and reporting how many were dropped. */
export async function decodeSystem(s: string): Promise<DecodedSharedSystem> {
  if (typeof s !== "string" || s.length === 0 || s.length > MAX_INPUT_CHARS) {
    throw new Error("shared link is damaged");
  }
  if (!/^[A-Za-z0-9\-_]*$/.test(s)) throw new Error("shared link is damaged");
  let json: string;
  try {
    json = await inflateRaw(base64UrlToBytes(s));
  } catch {
    throw new Error("shared link is damaged");
  }
  let obj: unknown;
  try {
    obj = JSON.parse(json);
  } catch {
    throw new Error("shared link is damaged");
  }
  if (!isRecord(obj) || (obj.v !== 1 && obj.v !== 2) || typeof obj.n !== "string") {
    throw new Error("shared link is damaged");
  }
  const name = obj.n;
  let dropped = 0;
  let dna: DesignSystemDna | undefined;
  if (obj.v === 2 && obj.d !== undefined) {
    if (!isRecord(obj.d)) throw new Error("shared link is damaged");
    const clean = sanitizeDna(obj.d);
    dna = clean.dna;
    dropped += clean.dropped;
  }
  let css: string;
  if (typeof obj.c === "string") css = obj.c;
  else if (obj.c === undefined && dna) css = compileDnaToCss(dna);
  else throw new Error("shared link is damaged");

  const themes = parseThemes(css);
  const keepSafe = (list: SharedToken[]): SharedToken[] =>
    list.filter((t) => {
      if (!UNSAFE_VALUE.test(t.value)) return true;
      dropped++;
      return false;
    });
  const base = keepSafe(themes.base);
  const dark = keepSafe(themes.dark);
  const block = (selector: string, list: SharedToken[]): string =>
    `${selector} {\n${list.map((t) => `  ${t.name}: ${t.value};`).join("\n")}\n}\n`;
  const out = block(":root", base) + (dark.length ? `\n${block(".dark", dark)}` : "");
  return {
    name,
    css: out,
    tokens: parseTokens(out) as SharedToken[],
    dropped,
    ...(dna ? { dna } : {}),
  };
}

// Short aliases: the round-trip contract reads `decode(encode(x))`.
export const encode = encodeSystem;
export const decode = decodeSystem;
