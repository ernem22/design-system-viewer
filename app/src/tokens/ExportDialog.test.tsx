// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Root } from "react-dom/client";
import type { DesignSystem } from "../systems/store.ts";
import { SystemMenu } from "../systems/SystemMenu.tsx";

const downloadMock = vi.hoisted(() => vi.fn());
vi.mock("./export.ts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./export.ts")>()),
  download: downloadMock,
}));

const { ExportDialog } = await import("./ExportDialog.tsx");

const system = JSON.parse(
  readFileSync(resolve(process.cwd(), "../systems/hydrogen-swiss.json"), "utf8"),
) as DesignSystem;

let root: Root | null = null;
let host: HTMLDivElement | null = null;

async function render(node: React.ReactNode): Promise<void> {
  const { createRoot } = await import("react-dom/client");
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => {
    root!.render(node);
  });
}

const tabs = () => [...document.querySelectorAll<HTMLElement>('[role="tab"]')];
const code = () => document.querySelector<HTMLElement>(".app-export-code code")?.textContent ?? "";
const button = (label: string) =>
  [...document.querySelectorAll<HTMLButtonElement>(".app-export button")].find(
    (b) => b.textContent?.trim() === label,
  )!;

async function selectTab(label: string): Promise<void> {
  const tab = tabs().find((t) => t.textContent === label)!;
  expect(tab, `${label} tab`).toBeDefined();
  // Radix Tabs activates on mousedown (automatic activation also follows focus).
  await act(async () => {
    tab.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }));
  });
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  downloadMock.mockReset();
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  host?.remove();
  host = null;
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

describe("ExportDialog", () => {
  it("renders the five format tabs when open", async () => {
    await render(<ExportDialog open onOpenChange={() => {}} system={system} onToast={() => {}} />);
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();
    expect(tabs().map((t) => t.textContent)).toEqual([
      "Tailwind v4",
      "shadcn",
      "DESIGN.md",
      "Figma DTCG",
      "CSS",
    ]);
    expect(code()).toContain('@import "tailwindcss";');
    expect(document.querySelector(".app-export-file")?.textContent).toBe("hydrogen-swiss-tailwind-v4.css");
    expect(document.querySelector(".app-export-size")?.textContent).toMatch(/KB · \d+ lines/);
  });

  it("renders nothing while closed", async () => {
    await render(<ExportDialog open={false} onOpenChange={() => {}} system={system} onToast={() => {}} />);
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it("switches content between tabs", async () => {
    await render(<ExportDialog open onOpenChange={() => {}} system={system} onToast={() => {}} />);
    await selectTab("DESIGN.md");
    expect(code()).toMatch(/^# DESIGN\.md — Hydrogen Swiss/);
    expect(document.querySelector(".app-export-file")?.textContent).toBe("hydrogen-swiss-DESIGN.md");
    await selectTab("Figma DTCG");
    expect(JSON.parse(code()).$description).toBe("Hydrogen Swiss (hydrogen-swiss)");
    expect(document.querySelector(".app-export-file")?.textContent).toBe("hydrogen-swiss.tokens.json");
  });

  it("toggles the .dark block with the checkbox", async () => {
    await render(<ExportDialog open onOpenChange={() => {}} system={system} onToast={() => {}} />);
    await selectTab("CSS");
    expect(code()).toContain(".dark {");
    const box = document.querySelector<HTMLInputElement>('.app-export-check input[type="checkbox"]')!;
    expect(box, "dark checkbox renders").not.toBeNull();
    await act(async () => {
      box.click();
    });
    expect(code()).not.toContain(".dark {");
  });

  it("hides the dark checkbox for a system without a dark theme", async () => {
    const lightOnly = { ...system, themes: undefined } as DesignSystem;
    await render(<ExportDialog open onOpenChange={() => {}} system={lightOnly} onToast={() => {}} />);
    expect(document.querySelector(".app-export-check")).toBeNull();
  });

  it("copies to the clipboard and toasts", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    const onToast = vi.fn();
    await render(<ExportDialog open onOpenChange={() => {}} system={system} onToast={onToast} />);
    await selectTab("shadcn");
    await act(async () => {
      button("Copy").click();
    });
    expect(writeText).toHaveBeenCalledTimes(1);
    expect((writeText.mock.calls[0] as unknown as [string])[0]).toContain("--background: var(--bg-canvas);");
    expect(onToast).toHaveBeenCalledWith("shadcn copied", "ok");
  });

  it("downloads the active format with its filename and MIME type", async () => {
    await render(<ExportDialog open onOpenChange={() => {}} system={system} onToast={() => {}} />);
    await selectTab("Figma DTCG");
    await act(async () => {
      button("Download").click();
    });
    expect(downloadMock).toHaveBeenCalledTimes(1);
    const [filename, text, type] = downloadMock.mock.calls[0];
    expect(filename).toBe("hydrogen-swiss.tokens.json");
    expect(type).toBe("application/json");
    expect(() => JSON.parse(text)).not.toThrow();
  });
});

describe("SystemMenu export entry", () => {
  it("offers Export formats… only when onOpenExport is wired", async () => {
    const onOpenExport = vi.fn();
    const noop = () => {};
    await render(
      <SystemMenu
        system={system}
        onRename={noop}
        onDuplicate={noop}
        onExportCss={noop}
        onExportJson={noop}
        onOpenExport={onOpenExport}
        onDelete={noop}
      />,
    );
    const trigger = document.querySelector<HTMLButtonElement>('[aria-label="System actions"]')!;
    await act(async () => {
      trigger.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0 }));
      trigger.click();
    });
    const items = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')];
    const labels = items.map((el) => el.textContent ?? "");
    const json = labels.findIndex((l) => l.startsWith("Export JSON"));
    expect(labels[json + 1]).toMatch(/^Export formats…/);
    await act(async () => {
      items[json + 1].click();
    });
    expect(onOpenExport).toHaveBeenCalledTimes(1);
  });
});
