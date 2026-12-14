// @vitest-environment happy-dom
import { act } from "react";
import type { Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ImportSheet } from "./ImportSheet.tsx";
import { computeCoverage } from "../../../src/core/schema.js";
import { parseThemes } from "../../../src/core/parse.js";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const SAMPLE_DNA = JSON.stringify({
  format: "dsv-dna-v2",
  slug: "studio-paper",
  name: "Studio Paper",
  mode: "light",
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
});

const roots: Root[] = [];
afterEach(() => {
  for (const r of roots.splice(0)) act(() => r.unmount());
  document.body.innerHTML = "";
});

describe("ImportSheet DNA JSON import & AI prompt", () => {
  it("compiles a pasted dsv-dna-v2 JSON into 100% coverage v2 CSS and saves it", async () => {
    const { createRoot } = await import("react-dom/client");
    const onAdd = vi.fn();
    const onToast = vi.fn();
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

    // Verify Copy AI Prompt button exists
    const buttons = [...document.querySelectorAll("button")];
    const promptBtn = buttons.find((b) => b.textContent?.includes("Copy AI Prompt"));
    expect(promptBtn).toBeTruthy();

    // Paste DNA JSON into the textarea
    const textarea = document.querySelector<HTMLTextAreaElement>('textarea[name="import-css"]')!;
    expect(textarea).toBeTruthy();
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
    await act(async () => {
      setter.call(textarea, SAMPLE_DNA);
      textarea.dispatchEvent(new Event("input", { bubbles: true }));
    });

    // Compiled CSS in textarea should have 100% v2 coverage
    const compiled = textarea.value;
    const { base } = parseThemes(compiled);
    expect(computeCoverage(base.map((t) => t.name)).pct).toBe(100);

    // Clicking the primary Save/Add button calls onAdd with "Studio Paper" and compiled CSS
    const submit = document.querySelector<HTMLButtonElement>(".app-import-footer .tok-btn-primary") ??
      [...document.querySelectorAll("button")].find((b) => b.className.includes("tok-btn-primary"))!;
    expect(submit).toBeTruthy();
    await act(async () => {
      submit.click();
    });
    expect(onAdd).toHaveBeenCalledTimes(1);
    expect(onAdd.mock.calls[0][0]).toBe("Studio Paper");
    expect(onAdd.mock.calls[0][1]).toContain("--bg-canvas:");
  });
});
