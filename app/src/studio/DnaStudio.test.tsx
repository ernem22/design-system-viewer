// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildSystem } from "../../../src/core/parse.js";
import {
  buildAiPrompt,
  compileDnaToCss,
  extractSeedDnaFromSystem,
} from "../../../src/core/compiler.js";
import { useSystems, type DesignSystem, type DesignSystemDna } from "../systems/store.ts";
import { DnaStudio } from "./DnaStudio.tsx";

const SAMPLE_DNA: DesignSystemDna = {
  format: "dsv-dna-v2",
  slug: "studio-test",
  name: "Studio Test",
  mode: "light",
  traits: {
    surface: "hard-offset",
    ctaStrategy: "accent",
    navStyle: "inverse",
    corners: "sharp",
    density: "comfortable",
    motion: "crisp",
    labelStyle: "mono-caps",
  },
  seeds: {
    neutral: { hue: 42, chroma: 0.015 },
    accent: "#C23B22",
    danger: "#A90E4C",
    info: "#1D56B8",
    success: "#1B7A43",
    warning: "#B56800",
  },
  typography: {
    heading: "'Newsreader', Georgia, serif",
    body: "'IBM Plex Sans', -apple-system, BlinkMacSystemFont, sans-serif",
    mono: "'IBM Plex Mono', ui-monospace, monospace",
  },
};

function makeSystem(withDna = true): DesignSystem {
  const css = compileDnaToCss(SAMPLE_DNA);
  const built = buildSystem({ name: "Studio Test", slug: "studio-test", css }) as DesignSystem;
  return withDna ? { ...built, dna: SAMPLE_DNA } : built;
}

let root: Root | null = null;
let host: HTMLDivElement | null = null;

function renderNode(node: React.ReactNode): HTMLDivElement {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => {
    root!.render(node);
  });
  return host;
}

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  host?.remove();
  host = null;
  localStorage.clear();
  vi.useRealTimers();
});

describe("DnaStudio", () => {
  it("updates traits.surface when clicking a Surface Material card", () => {
    const onUpdateDna = vi.fn();
    const el = renderNode(
      <DnaStudio system={makeSystem(true)} onUpdateDna={onUpdateDna} onToast={vi.fn()} />,
    );

    const glassBtn = Array.from(el.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("Glass"),
    );
    expect(glassBtn).toBeTruthy();

    act(() => {
      glassBtn!.click();
    });

    expect(onUpdateDna).toHaveBeenCalledTimes(1);
    const [slug, nextDna] = onUpdateDna.mock.calls[0];
    expect(slug).toBe("studio-test");
    expect(nextDna.traits?.surface).toBe("glass");
  });

  it("updates neutral hue when clicking a hue quick chip", () => {
    const onUpdateDna = vi.fn();
    const el = renderNode(
      <DnaStudio system={makeSystem(true)} onUpdateDna={onUpdateDna} onToast={vi.fn()} />,
    );

    const zincChip = Array.from(el.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("Zinc 220°"),
    );
    expect(zincChip).toBeTruthy();

    act(() => {
      zincChip!.click();
    });

    expect(onUpdateDna).toHaveBeenCalledTimes(1);
    const [, nextDna, opts] = onUpdateDna.mock.calls[0];
    expect((nextDna.seeds?.neutral as { hue: number }).hue).toBe(220);
    expect(opts?.saveNow).toBe(true);
  });

  it("initializes DNA from raw CSS when system.dna is absent", () => {
    const onUpdateDna = vi.fn();
    const onToast = vi.fn();
    const el = renderNode(
      <DnaStudio system={makeSystem(false)} onUpdateDna={onUpdateDna} onToast={onToast} />,
    );

    const initBtn = Array.from(el.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("Initialize DNA Studio"),
    );
    expect(initBtn).toBeTruthy();

    act(() => {
      initBtn!.click();
    });

    expect(onUpdateDna).toHaveBeenCalledTimes(1);
    const [slug, nextDna] = onUpdateDna.mock.calls[0];
    expect(slug).toBe("studio-test");
    expect(nextDna.format).toBe("dsv-dna-v2");
    expect(nextDna.traits?.surface).toBe("hard-offset");
    expect(onToast).toHaveBeenCalledWith("DNA Studio initialized", "ok");
  });

  it("warns when accent and danger hues are closer than 22 degrees", () => {
    const closeDna: DesignSystemDna = {
      ...SAMPLE_DNA,
      seeds: {
        ...SAMPLE_DNA.seeds,
        accent: "#D9381E",
        danger: "#D1341B",
      },
    };
    const sys = { ...makeSystem(true), dna: closeDna };
    const el = renderNode(
      <DnaStudio system={sys} onUpdateDna={vi.fn()} onToast={vi.fn()} />,
    );
    expect(el.textContent).toContain("< 22°");
  });
});

describe("updateSystemDna in useSystems", () => {
  it("recompiles CSS immediately and persists dna to localStorage", () => {
    const initial = makeSystem(true);
    localStorage.setItem("dsv.app.systems.v2", JSON.stringify([initial]));
    localStorage.setItem("dsv.app.active.v2", initial.slug);

    let api: ReturnType<typeof useSystems> | null = null;
    function Harness() {
      api = useSystems();
      return null;
    }

    renderNode(<Harness />);
    expect(api!.active?.dna?.traits?.surface).toBe("hard-offset");

    const nextDna: DesignSystemDna = {
      ...SAMPLE_DNA,
      traits: { ...SAMPLE_DNA.traits, surface: "glass", corners: "rounded" },
    };

    act(() => {
      api!.updateSystemDna(initial.slug, nextDna, { saveNow: true });
    });

    expect(api!.active?.dna?.traits?.surface).toBe("glass");
    expect(api!.active?.css).toContain("blur(14px)");

    const persisted = JSON.parse(localStorage.getItem("dsv.app.systems.v2") ?? "[]") as DesignSystem[];
    expect(persisted[0]?.dna?.traits?.surface).toBe("glass");
    expect(persisted[0]?.dna?.traits?.corners).toBe("rounded");
  });
});

describe("compiler helpers", () => {
  it("extractSeedDnaFromSystem derives a valid dsv-dna-v2 seed from raw CSS", () => {
    const rawSys = makeSystem(false);
    const seed = extractSeedDnaFromSystem(rawSys);
    expect(seed.format).toBe("dsv-dna-v2");
    expect(seed.mode).toBe("light");
    expect(seed.traits.surface).toBe("hard-offset");
    expect(seed.traits.corners).toBe("sharp");
  });

  it("buildAiPrompt includes thesis, banned Tailwind hexes, overrides, and self-check gate", () => {
    const prompt = buildAiPrompt();
    expect(prompt).toContain('"thesis"');
    expect(prompt).toContain("#6366F1");
    expect(prompt).toContain("statistical average SaaS");
    expect(prompt).toContain('"overrides"');
    expect(prompt).toContain("Self-Check Gate");
  });
});
