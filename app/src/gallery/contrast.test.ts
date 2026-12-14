// Contrast & token hygiene guard for gallery CSS under v2.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const galleryCss = readFileSync(fileURLToPath(new URL("./gallery.css", import.meta.url)), "utf8");
const formsCss = readFileSync(fileURLToPath(new URL("./components/forms.css", import.meta.url)), "utf8");

describe("gallery v2 contrast & Tier 3 contract", () => {
  it("uses token-based disabled states instead of opacity veils", () => {
    expect(galleryCss).toContain("background: var(--bg-disabled);");
    expect(galleryCss).toContain("color: var(--fg-disabled);");
    expect(formsCss).toContain("background: var(--bg-disabled);");
  });

  it("uses Tier 3 button, card, dialog, and popover tokens with no raw leaks or fallbacks", () => {
    expect(galleryCss).toContain("var(--btn-primary-bg)");
    expect(galleryCss).toContain("var(--card-backdrop)");
    expect(galleryCss).toContain("var(--dialog-backdrop)");
    expect(galleryCss).toContain("var(--popover-backdrop)");
    expect(galleryCss).toContain("var(--motion-press-transform)");
    expect(galleryCss).not.toMatch(/var\(\s*--raw-/);
    expect(galleryCss).not.toMatch(/var\(--[^)]*,/);
  });
});
