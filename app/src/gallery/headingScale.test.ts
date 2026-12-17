// Heading scale hierarchy guard under v2 (--text-2xl > --text-lg > --text-xs).
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

function readCss(...parts: string[]): string {
  return readFileSync(resolve(process.cwd(), "src", ...parts), "utf8").replace(
    /\/\*[\s\S]*?\*\//g,
    "",
  );
}

function declarationsFor(css: string, selector: string): string[] {
  const bodies: string[] = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  for (let m = re.exec(css); m !== null; m = re.exec(css)) {
    const selectors = m[1].split(",").map((s) => s.trim());
    if (selectors.includes(selector)) bodies.push(m[2]);
  }
  return bodies;
}

function fontSizeOf(css: string, selector: string): string {
  const sizes = declarationsFor(css, selector)
    .map((body) => body.match(/font-size:\s*([^;]+)/)?.[1]?.trim())
    .filter((value): value is string => value !== undefined);
  expect(sizes, `${selector} must declare exactly one font-size`).toHaveLength(1);
  return sizes[0];
}

const tokensCss = readCss("tokens", "tokens.css");
const galleryCss = readCss("gallery", "gallery.css");
const compareCss = readCss("compare", "compare.css");
const tokenGroupCss = readCss("tokens", "TokenGroup.css");
const tokensPropsCss = readCss("tokens", "TokensProps.css");
const drawerCss = readCss("gallery", "tokenInspector.css");
const welcomeCss = readCss("shell", "Welcome.css");
const errorCss = readCss("shell", "ErrorBoundary.css");
const screensCss = readCss("gallery", "components", "screens", "screens.css");

const ROOT_PX = 16;

function remPx(name: string): number {
  const match = tokensCss.match(new RegExp(`${name}:\\s*([\\d.]+)rem;`));
  expect(match, `${name} must be declared in rem`).not.toBeNull();
  return parseFloat(match![1]) * ROOT_PX;
}

const HEADINGS: Array<[selector: string, css: string, token: string]> = [
  [".dsv-section-head h2", galleryCss, "--heading-size"],
  [".tok-group > h2", tokenGroupCss, "--app-font-size-base"],
  [".app-welcome h2", welcomeCss, "--app-heading-section"],
  [".app-error-title", errorCss, "--text-2xl"],
  [".dsv-block-head h3", galleryCss, "--text-lg"],
  [".dsv-modal h3", galleryCss, "--text-lg"],
  [".dsv-drawer-head h3", drawerCss, "--app-font-size-base"],
  [".dsv-empty h4", galleryCss, "--text-lg"],
  [".cmp-props-block h3", compareCss, "--app-font-size-xs"],
  [".tok-props-block h3", tokensPropsCss, "--app-font-size-xs"],
  [".dsv-kanban-col h4", screensCss, "--text-xs"],
  [".cmp-col-head", compareCss, "--text-lg"],
];

describe("one heading scale by role (v2)", () => {
  it("defines strictly ordered type steps (2xl > lg > base > xs)", () => {
    expect(remPx("--text-2xl")).toBeGreaterThan(remPx("--text-lg"));
    expect(remPx("--text-lg")).toBeGreaterThan(remPx("--text-base"));
    expect(remPx("--text-base")).toBeGreaterThan(remPx("--text-xs"));
  });

  it("draws every chrome heading from its v2 type token", () => {
    for (const [selector, css, token] of HEADINGS) {
      expect(fontSizeOf(css, selector), selector).toBe(`var(${token})`);
    }
  });
});
