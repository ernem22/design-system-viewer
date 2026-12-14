// CSS-level guard for the viewer's own typography (issue #112): the chrome
// must render in the design system it displays, not the platform font. The
// live app resolves these through tokens; happy-dom has no cascade, so the
// invariants are read from the stylesheet text — same approach as
// shellContract.test.ts. A stylesheet-text assertion cannot prove the running
// cascade; it proves the chrome CSS names no platform font and no raw size,
// and that the base rules route through the token layer.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// vitest runs with cwd = app/, so the co-located stylesheets resolve from there.
function readCss(...parts: string[]): string {
  return readFileSync(resolve(process.cwd(), "src", ...parts), "utf8").replace(
    /\/\*[\s\S]*?\*\//g,
    "",
  );
}

// The old comment in shellContract.test.ts still holds: media queries contain
// braces, so match innermost `selector { body }` pairs and split a grouped
// selector (`button, input { ... }`) into its members. A selector declared
// again inside a media query is collected alongside its base rule.
function declarationsFor(css: string, selector: string): string[] {
  const bodies: string[] = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  for (let m = re.exec(css); m !== null; m = re.exec(css)) {
    const selectors = m[1].split(",").map((s) => s.trim());
    if (selectors.includes(selector)) bodies.push(m[2]);
  }
  return bodies;
}

const indexCss = readCss("index.css");
const shellCss = readCss("shell", "shell.css");
const toolbarCss = readCss("tokens", "TokenToolbar.css");
const tokensCss = readCss("tokens", "tokens.css");

// The chrome's own stylesheets — the token root is allowed to hold the single
// fallback chain, these three are not allowed to name a platform font.
const CHROME_CSS: Array<[string, string]> = [
  ["index.css", indexCss],
  ["shell.css", shellCss],
  ["TokenToolbar.css", toolbarCss],
];

describe("viewer chrome typography (issue #112)", () => {
  it("resolves :root font-family from the token layer, not a platform literal", () => {
    const root = declarationsFor(indexCss, ":root").join("\n");
    expect(root).toMatch(/font-family:\s*var\(--font-body\)/);
    expect(root).not.toMatch(/\bArial\b|\bHelvetica\b|\bAvenir\b/);
  });

  it("keeps the system's fallback chain on --font-body", () => {
    const root = declarationsFor(tokensCss, ":root").join("\n");
    const declared = root.match(/--raw-font-sans:\s*([^;]+);/);
    expect(declared).not.toBeNull();
    expect(declared![1]).toMatch(/sans-serif\s*$/);
    expect(root).toMatch(/--font-body:\s*var\(--raw-font-sans\)/);
  });

  it("makes native controls inherit the system stack instead of the UA Arial", () => {
    for (const selector of ["button", "input", "select", "textarea"]) {
      expect(declarationsFor(indexCss, selector).join("\n"), selector).toMatch(
        /font-family:\s*inherit/,
      );
    }
  });

  it("routes the chrome root and its controls through studio typography tokens", () => {
    expect(declarationsFor(shellCss, ".app-shell").join("\n")).toMatch(
      /font-family:\s*var\(--(app-font-sans|font-body)\)/,
    );
    expect(declarationsFor(shellCss, ".app-tabs button").join("\n")).toMatch(
      /font-family:\s*var\(--(app-font-sans|font-body)\)/,
    );
    expect(declarationsFor(toolbarCss, ".tok-btn").join("\n")).toMatch(
      /font-family:\s*var\(--(app-font-sans|font-body)\)/,
    );
  });

  it("never names a platform font literal in a chrome font-family", () => {
    const offenders: string[] = [];
    for (const [name, css] of CHROME_CSS) {
      for (const m of css.matchAll(/font-family:\s*([^;]+);/g)) {
        if (/\bArial\b|\bHelvetica\b|\bAvenir\b/.test(m[1])) {
          offenders.push(`${name}: font-family: ${m[1].trim()}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it("sources every chrome font-size from the token scale", () => {
    const offenders: string[] = [];
    for (const [name, css] of CHROME_CSS) {
      for (const m of css.matchAll(/font-size:\s*([^;]+);/g)) {
        // The shell chrome reads the viewer-private floor tokens so a compact
        // inspected system cannot shrink the chrome below legible size; both
        // the shared scale and the --app- floor resolve through the token root.
        if (!/var\(--(app-font-size-|text-|app-heading-)/.test(m[1])) {
          offenders.push(`${name}: font-size: ${m[1].trim()}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it("floors the chrome type scale above the inspected system's compact sizes", () => {
    const root = declarationsFor(tokensCss, ":root").join("\n");
    for (const [name, role] of [
      ["--app-font-size-xs", "--text-xs"],
      ["--app-font-size-sm", "--text-sm"],
      ["--app-font-size-base", "--text-base"],
    ] as const) {
      const m = root.match(new RegExp(`${name}\\s*:\\s*([^;]+);`));
      expect(m, `${name} is declared in tokens.css`).not.toBeNull();
      expect(m![1].trim(), `${name} is a max() floor`).toMatch(/^max\(/);
      expect(m![1], `${name} floors the shared ${role}`).toContain(`var(${role})`);
    }
  });

  it("gives the rail's Accordion heading a token size, not the UA default", () => {
    const heading = declarationsFor(shellCss, ".app-rail-group > h2").join("\n");
    expect(heading).toMatch(/font-size:\s*var\(--(app-)?font-size-/);
    expect(heading).toMatch(/font-family:\s*var\(--(app-font-sans|font-body)\)/);
  });

  it("keeps the system switcher's token size from a `font: inherit` reset", () => {
    // Issue #90: `.app-sysbtn, .app-iconbtn { font: inherit }` sat after the
    // trigger rule, so the shorthand reset font-size to the 16px base and won
    // over `.app-sysbtn`'s token size. The reset now lives only on
    // `.app-iconbtn`.
    const sysbtn = declarationsFor(shellCss, ".app-sysbtn").join("\n");
    expect(sysbtn).toMatch(/font-size:\s*var\(--(app-)?font-size-/);
    expect(sysbtn).not.toMatch(/font:\s*inherit\b/);
    expect(declarationsFor(shellCss, ".app-iconbtn").join("\n")).toMatch(
      /font:\s*inherit\b/,
    );
  });

  it("gives the topbar search input a visible token focus ring", () => {
    // Issue #90: `:focus-visible { outline: 0 }` left no focus indicator the
    // audit could measure (outline-width 0px on a focused input).
    const focus = declarationsFor(shellCss, ".app-rail-search input:focus-visible").join(
      "\n",
    );
    expect(focus).toMatch(/outline:\s*2px solid var\(--(app-focus|border-focus)\)/);
    expect(focus).not.toMatch(/outline:\s*0\b/);
  });
});
