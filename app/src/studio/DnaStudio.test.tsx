// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildSystem } from "../../../src/core/parse.js";
import {
  buildAiPrompt,
  buildSystemAgentPrompt,
  SAFE_OVERRIDE_TOKENS,
  SECTOR_IDS,
  SECTOR_STARTERS,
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

  it("writes seeds.neutral.canvasL from the Canvas Lightness slider and keeps hue/chroma", () => {
    const onUpdateDna = vi.fn();
    const el = renderNode(
      <DnaStudio system={makeSystem(true)} onUpdateDna={onUpdateDna} onToast={vi.fn()} />,
    );
    const thumb = el.querySelector('[aria-label="Canvas Lightness"] [role="slider"]') as HTMLElement | null;
    expect(thumb).toBeTruthy();
    expect(thumb!.getAttribute("aria-valuemin")).toBe("0.93");
    expect(thumb!.getAttribute("aria-valuemax")).toBe("1");
    act(() => {
      thumb!.dispatchEvent(new KeyboardEvent("keydown", { key: "End", bubbles: true }));
    });
    expect(onUpdateDna).toHaveBeenCalled();
    const [, nextDna] = onUpdateDna.mock.calls.at(-1)!;
    expect(nextDna.seeds?.neutral).toEqual({ hue: 42, chroma: 0.015, canvasL: 1 });
  });

  it("drops canvasL when switching base mode, since the ranges do not overlap", () => {
    const onUpdateDna = vi.fn();
    const sys = makeSystem(true);
    const dna = { ...SAMPLE_DNA, seeds: { ...SAMPLE_DNA.seeds, neutral: { hue: 42, chroma: 0.015, canvasL: 1 } } };
    const el = renderNode(<DnaStudio system={{ ...sys, dna }} onUpdateDna={onUpdateDna} onToast={vi.fn()} />);
    const darkBtn = Array.from(el.querySelectorAll('[aria-label="Base mode"] button')).find(
      (b) => b.textContent === "Dark",
    ) as HTMLButtonElement;
    act(() => darkBtn.click());
    const [, nextDna] = onUpdateDna.mock.calls.at(-1)!;
    expect(nextDna.mode).toBe("dark");
    expect(nextDna.seeds?.neutral).toEqual({ hue: 42, chroma: 0.015 });
  });

  it("applies a free Google Font family to the chosen role", () => {
    const onUpdateDna = vi.fn();
    const el = renderNode(
      <DnaStudio system={makeSystem(true)} onUpdateDna={onUpdateDna} onToast={vi.fn()} />,
    );
    const input = el.querySelector('[aria-label="Custom Google Font family"]') as HTMLInputElement;
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    act(() => {
      setValue.call(input, "Fraunces");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const useHeading = Array.from(el.querySelectorAll("button")).find(
      (b) => b.textContent === "Use as Heading",
    ) as HTMLButtonElement;
    expect(useHeading.disabled).toBe(false);
    act(() => useHeading.click());
    const [, nextDna] = onUpdateDna.mock.calls.at(-1)!;
    expect(nextDna.typography?.heading).toBe("'Fraunces', Georgia, serif");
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

describe("DnaStudio KB starters and open-ended rules", () => {
  function render() {
    const onUpdateDna = vi.fn();
    const onStudioFocus = vi.fn();
    const el = renderNode(
      <DnaStudio
        system={makeSystem(true)}
        onUpdateDna={onUpdateDna}
        onStudioFocus={onStudioFocus}
        onToast={vi.fn()}
      />,
    );
    return { el, onUpdateDna, onStudioFocus };
  }

  function typeInto(input: HTMLInputElement, value: string) {
    act(() => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
      setter.call(input, value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
  }

  it.each(SECTOR_IDS)("applies the %s starter and keeps slug/name", (id) => {
    const { el, onUpdateDna, onStudioFocus } = render();
    const { label, dna } = SECTOR_STARTERS[id as keyof typeof SECTOR_STARTERS];
    const btn = Array.from(el.querySelectorAll<HTMLButtonElement>(".stu-starter-btn")).find(
      (b) => b.textContent === label,
    );
    act(() => btn!.click());

    expect(onUpdateDna).toHaveBeenCalledTimes(1);
    const [slug, next, opts] = onUpdateDna.mock.calls[0];
    expect(slug).toBe("studio-test");
    expect(opts?.saveNow).toBe(true);
    expect(next).toMatchObject({
      slug: "studio-test",
      name: "Studio Test",
      sector: id,
      mode: dna.mode,
      guidelines: dna.guidelines,
      forbid: dna.forbid,
    });
    expect(next.traits).toEqual(dna.traits);
    expect(next.seeds).toEqual(dna.seeds);
    expect(next.typography).toEqual(dna.typography);
    expect(onStudioFocus).toHaveBeenCalledTimes(1);
  });

  it("does not lock traits after a starter is applied", () => {
    const { el, onUpdateDna } = render();
    act(() => el.querySelector<HTMLButtonElement>(".stu-starter-btn")!.click());
    const glass = Array.from(el.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("Glass"),
    );
    act(() => glass!.click());
    expect(onUpdateDna.mock.calls.at(-1)![1].traits.surface).toBe("glass");
  });

  it.each([
    ["Guidelines", "guidelines", "Başlıkları sola yasla, asla ortalama"],
    ["Forbid", "forbid", "Kedili 404 illüstrasyonu"],
  ])("adds (button and Enter) and removes free text in %s", (label, key, text) => {
    const { el, onUpdateDna } = render();
    const input = el.querySelector<HTMLInputElement>(`input[aria-label="New item for ${label}"]`)!;

    typeInto(input, `  ${text}  `);
    act(() => el.querySelector<HTMLButtonElement>(`button[aria-label="Add to ${label}"]`)!.click());
    expect(onUpdateDna.mock.calls.at(-1)![1][key]).toEqual([text]);
    expect(input.value).toBe("");

    typeInto(input, "second, via Enter");
    act(() => {
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    expect(onUpdateDna.mock.calls.at(-1)![1][key]).toEqual([text, "second, via Enter"]);

    const remove = el.querySelector<HTMLButtonElement>(
      `button[aria-label="Remove from ${label}: ${text}"]`,
    );
    act(() => remove!.click());
    expect(onUpdateDna.mock.calls.at(-1)![1][key]).toEqual(["second, via Enter"]);
    expect(onUpdateDna).toHaveBeenCalledTimes(3);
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

  it("buildAiPrompt is brief-first, v3, compiler-grounded and free of anchoring examples", () => {
    const prompt = buildAiPrompt();
    expect(prompt).toContain('"format": "dsv-dna-v3"');
    expect(prompt).toContain('"metaphor"');
    expect(prompt).toMatch(/\nBRIEF:\n/);
    expect(prompt).toContain("DO NOT invent a design system");
    expect(prompt).toContain("0 = pure achromatic gray");
    expect(prompt).toContain('"overrides": { "light": {}, "dark": {} }');
    expect(prompt).toContain("Never override --bg-canvas");
    for (const tok of SAFE_OVERRIDE_TOKENS) expect(prompt).toContain(tok);
    expect(prompt).not.toMatch(/Banned hex/i);
    expect(prompt).toContain("Self-Check Gate");
    for (const anchor of ["Braun", "Risograph", "Swiss", "35–85°", "95–145°", "215–255°", "distinctive `--bg-canvas`"]) {
      expect(prompt).not.toContain(anchor);
    }
  });

  it("buildSystemAgentPrompt describes the active system for a coding agent", () => {
    const prompt = buildSystemAgentPrompt(SAMPLE_DNA, { name: "Active" });
    expect(prompt).toContain("# Design system: Active");
    expect(prompt).toContain("Never reference --raw-*");
    expect(prompt).toMatch(/--accent-solid: #/);
    expect(prompt).toBe(buildSystemAgentPrompt(SAMPLE_DNA, { name: "Active" }));
  });
});
