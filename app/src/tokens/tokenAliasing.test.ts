// Three-tier v2 token architecture contract:
// Tier 1 (--raw-*) holds primitives; Tier 2 semantic roles alias Tier 1;
// Tier 3 Radix component tokens alias ONLY Tier 2 (never --raw-*).
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const rawTokensCss = readFileSync(fileURLToPath(new URL("./tokens.css", import.meta.url)), "utf8");
const tokensCss = rawTokensCss.replace(/\/\*[\s\S]*?\*\//g, "");

function rootTokens(): Map<string, string> {
  const scope = new Map<string, string>();
  const rootBlock = tokensCss.match(/:root\s*\{([\s\S]*?)\}/)?.[1] ?? tokensCss;
  for (const m of rootBlock.matchAll(/(--[a-z0-9-]+):\s*([^;]+);/gi)) {
    if (!scope.has(m[1])) scope.set(m[1], m[2].trim());
  }
  return scope;
}

const tokens = rootTokens();
const value = (name: string): string => {
  const found = tokens.get(name);
  expect(found, `${name} must be declared`).toBeDefined();
  return found as string;
};

describe("v2 3-tier token architecture", () => {
  it("aliases Tier 2 accent roles to Tier 1 --raw-accent-* primitives", () => {
    expect(value("--accent-solid")).toBe("var(--raw-accent-9)");
    expect(value("--accent-solid-hover")).toBe("var(--raw-accent-10)");
    expect(value("--accent-subtle")).toBe("var(--raw-accent-2)");
    expect(value("--accent-border")).toBe("var(--raw-accent-6)");
    expect(value("--accent-text")).toBe("var(--raw-accent-11)");
  });

  it("aliases Tier 2 neutral surfaces & foreground to Tier 1 --raw-neutral-* primitives", () => {
    expect(value("--bg-canvas")).toBe("var(--raw-neutral-1)");
    expect(value("--bg-subtle")).toBe("var(--raw-neutral-2)");
    expect(value("--bg-sunken")).toBe("var(--raw-neutral-3)");
    expect(value("--fg-default")).toBe("var(--raw-neutral-12)");
    expect(value("--fg-muted")).toBe("var(--raw-neutral-11)");
  });

  it("ensures Tier 3 component tokens NEVER reference Tier 1 (--raw-*) directly", () => {
    const tier3Re =
      /^--(btn|card|input|control-track|control-checked|control-indicator|control-thumb|nav|tabs|dialog|popover|tooltip|badge|table)-/;
    for (const [name, declared] of tokens) {
      if (!tier3Re.test(name)) continue;
      expect(declared, `${name} must not reference --raw-*`).not.toMatch(/var\(\s*--raw-/);
    }
  });
});
