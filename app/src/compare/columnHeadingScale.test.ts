// @vitest-environment happy-dom
// Scoped column heading scale under v2: .cmp-col-head resolves --text-lg inside
// each column's own inline token scope, staying >= --text-base in every preset.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

function readCss(rel: string): string {
  return readFileSync(resolve(process.cwd(), rel), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
}

const compareCss = readCss("src/compare/compare.css");

function declarationsFor(css: string, selector: string): string[] {
  const bodies: string[] = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  for (let m = re.exec(css); m !== null; m = re.exec(css)) {
    const selectors = m[1].split(",").map((s) => s.trim());
    if (selectors.includes(selector)) bodies.push(m[2]);
  }
  return bodies;
}

describe("scoped column heading scale (v2)", () => {
  it("draws .cmp-col-head from var(--text-lg)", () => {
    const head = declarationsFor(compareCss, ".cmp-col-head").join("\n");
    expect(head).toMatch(/font-size:\s*var\(--text-lg\)/);
  });

  it("keeps --text-lg >= --text-base in every bundled v2 preset", () => {
    for (const slug of ["hydrogen-swiss", "obsidian-glass", "carbon-technical", "botanical-editorial"]) {
      const sys = JSON.parse(
        readFileSync(resolve(process.cwd(), `../systems/${slug}.json`), "utf8"),
      ) as { groups: { tokens: { name: string; value: string }[] }[] };
      const map = new Map(sys.groups.flatMap((g) => g.tokens).map((t) => [t.name, t.value]));
      const lg = parseFloat(map.get("--text-lg") ?? "0");
      const base = parseFloat(map.get("--text-base") ?? "0");
      expect(lg, `${slug} --text-lg >= --text-base`).toBeGreaterThanOrEqual(base);
    }
  });
});
