// @vitest-environment happy-dom
import { act } from "react";
import type { Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ImportSheet } from "./ImportSheet.tsx";
import { computeCoverage } from "../../../src/core/schema.js";
import { parseThemes } from "../../../src/core/parse.js";
import { SECTOR_STARTERS } from "../../../src/core/compiler.js";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const SAMPLE_DNA_OBJ = {
  format: "dsv-dna-v2",
  slug: "studio-paper",
  name: "Studio Paper",
  mode: "light" as const,
  thesis: {
    metaphor: "Warm architectural tracing paper with crisp ink hierarchy.",
  },
  traits: {
    surface: "flat-tonal",
    ctaStrategy: "accent",
    navStyle: "surface",
    corners: "rounded",
    density: "comfortable",
    motion: "fluid",
    labelStyle: "plain",
  },
  seeds: {
    neutral: { hue: 50, chroma: 0.012 },
    accent: "#2563EB",
  },
  typography: {
    heading: "'Newsreader', Georgia, serif",
    body: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif",
    mono: "'JetBrains Mono', ui-monospace, monospace",
  },
};

const SAMPLE_DNA = JSON.stringify(SAMPLE_DNA_OBJ);

const roots: Root[] = [];
afterEach(() => {
  for (const r of roots.splice(0)) act(() => r.unmount());
  document.body.innerHTML = "";
});

async function mountSheet(onAdd = vi.fn(), onToast = vi.fn()) {
  const { createRoot } = await import("react-dom/client");
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  roots.push(root);
  await act(async () => {
    root.render(
      <ImportSheet
        open={true}
        onOpenChange={() => {}}
        onAdd={onAdd}
        systems={[]}
        onToast={onToast}
        onSaved={() => {}}
      />,
    );
  });
  return { onAdd, onToast };
}

function button(label: string): HTMLButtonElement | undefined {
  return [...document.querySelectorAll<HTMLButtonElement>("button")].find((b) =>
    b.textContent?.trim().includes(label),
  );
}

describe("ImportSheet DNA & AI tab", () => {
  it("loads a Quick Starter preset into the visual DNA Preview Card and saves with dna", async () => {
    const { onAdd } = await mountSheet();

    const starters = [...document.querySelectorAll<HTMLButtonElement>(".app-import-starter")];
    expect(starters).toHaveLength(4);
    expect(starters.map((b) => b.querySelector(".app-import-starter-name")?.textContent)).toEqual([
      "Devtools",
      "Editorial",
      "Commerce",
      "Fintech",
    ]);
    const editorial = starters.find((b) => b.textContent?.includes("Editorial"))!;

    await act(async () => {
      editorial.click();
    });

    // Visual DNA Preview Card opens with 6-swatch palette, traits, and collapsed CSS disclosure
    const card = document.querySelector(".app-import-dnacard");
    expect(card).not.toBeNull();
    expect(card!.textContent).toContain("Editorial");
    expect(card!.textContent).toContain("Light");
    expect(card!.textContent).toContain("100%");
    expect(card!.querySelectorAll(".app-import-swatchitem")).toHaveLength(6);
    expect(card!.textContent).toContain("hairline");
    expect(card!.textContent).toContain("Source Serif 4 / Hanken Grotesk");
    expect(card!.querySelector(".app-import-compiled")?.hasAttribute("open")).toBe(false);

    // System name input auto-filled
    const nameInput = document.querySelector<HTMLInputElement>('input[aria-label="System name"]')!;
    expect(nameInput.value).toBe("Editorial");

    // Clicking Create system calls onAdd with name, 100% compiled CSS, source, and dna
    await act(async () => {
      button("Create system")!.click();
    });
    expect(onAdd).toHaveBeenCalledTimes(1);
    const [savedName, savedCss, savedSource, savedDna] = onAdd.mock.calls[0];
    expect(savedName).toBe("Editorial");
    const { base } = parseThemes(savedCss);
    expect(computeCoverage(base.map((t) => t.name)).pct).toBe(100);
    expect(savedSource).toMatchObject({ kind: "dna" });
    expect(savedDna).toMatchObject({ format: "dsv-dna-v2", name: "Editorial", mode: "light" });
    expect(savedDna.sector).toBe("editorial");
    expect(savedDna.guidelines).toEqual(SECTOR_STARTERS.editorial.dna.guidelines);
    expect(savedDna.forbid).toEqual(SECTOR_STARTERS.editorial.dna.forbid);
    expect(savedDna.seeds.neutral.canvasL).toBe(SECTOR_STARTERS.editorial.dna.seeds.neutral.canvasL);
  });

  it("compiles a pasted fenced dsv-dna-v2 JSON into a visual DNA Preview Card (not raw CSS wall) and saves with dna", async () => {
    const { onAdd } = await mountSheet();

    expect(button("Copy AI Prompt")).toBeTruthy();

    const textarea = document.querySelector<HTMLTextAreaElement>('textarea[aria-label="DNA JSON"]')!;
    expect(textarea).toBeTruthy();
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
    await act(async () => {
      setter.call(textarea, "```json\n" + SAMPLE_DNA + "\n```");
      textarea.dispatchEvent(new Event("input", { bubbles: true }));
    });

    // Replaced by the visual DNA Preview Card (not a 300-line raw CSS textarea)
    expect(document.querySelector('textarea[aria-label="DNA JSON"]')).toBeNull();
    const card = document.querySelector(".app-import-dnacard")!;
    expect(card).not.toBeNull();
    expect(card.textContent).toContain("Studio Paper");
    expect(card.textContent).toContain("100%");
    expect(card.querySelector(".app-import-metaphor")?.textContent).toContain(
      "Warm architectural tracing paper",
    );
    expect(card.querySelectorAll(".app-import-swatchitem")).toHaveLength(6);

    // Clicking Create system passes compiled CSS + parsed dna
    await act(async () => {
      button("Create system")!.click();
    });
    expect(onAdd).toHaveBeenCalledTimes(1);
    const [savedName, savedCss, , savedDna] = onAdd.mock.calls[0];
    expect(savedName).toBe("Studio Paper");
    expect(savedCss).toContain("--bg-canvas:");
    const { base } = parseThemes(savedCss);
    expect(computeCoverage(base.map((t) => t.name)).pct).toBe(100);
    expect(savedDna).toMatchObject({ format: "dsv-dna-v2", name: "Studio Paper" });
  });
});
