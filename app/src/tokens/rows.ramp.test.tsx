// @vitest-environment happy-dom
// Tier 1 Accent 1-12 scale renders as a single continuous color ramp strip.
import { act } from "react";
import type { Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { buildSystem } from "../../../src/core/parse.js";
import type { DesignSystem, Token as RawToken } from "../systems/store.ts";
import { TokenGroup } from "./TokenGroup.tsx";
import type { VisibleGroup } from "./useTokensView.ts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const presetJson = JSON.parse(
  readFileSync(resolve(process.cwd(), "../systems/hydrogen-swiss.json"), "utf8"),
) as { name: string; css: string };

const system = buildSystem({ name: presetJson.name, css: presetJson.css }) as DesignSystem;

function groupOf(id: string): VisibleGroup {
  const group = system.groups.find((g) => g.id === id);
  if (!group) throw new Error(`missing group ${id}`);
  return { group, tokens: group.tokens, missing: [] };
}

const accentGroup = groupOf("raw-accent");
const EXPECTED_ORDER = Array.from({ length: 12 }, (_, i) => `--raw-accent-${i + 1}`);

const roots: Root[] = [];

async function renderGroup(
  visible: VisibleGroup,
  opts?: { onPick?: (t: RawToken) => void },
): Promise<HTMLDivElement> {
  const { createRoot } = await import("react-dom/client");
  document.documentElement.style.setProperty("--bg-canvas", "#f4f1ea");
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  roots.push(root);
  await act(async () => {
    root.render(
      <TokenGroup
        visible={visible}
        showMissing={false}
        selectedName={null}
        onPick={opts?.onPick ?? (() => {})}
      />,
    );
  });
  await act(async () => {});
  return host;
}

afterEach(() => {
  for (const root of roots.splice(0)) act(() => root.unmount());
  document.body.innerHTML = "";
  document.documentElement.style.removeProperty("--bg-canvas");
});

describe("color scale ramp (v2 1–12)", () => {
  it("renders Accent 1–12 as exactly one ramp of 12 cells in step order", async () => {
    const el = await renderGroup(accentGroup);
    const ramps = el.querySelectorAll(".tok-ramp");
    expect(ramps).toHaveLength(1);
    const cells = [...ramps[0].querySelectorAll(".tok-ramp-cell")];
    expect(cells.map((c) => c.getAttribute("data-token"))).toEqual(EXPECTED_ORDER);
  });

  it("keeps the swatch picking behaviour on ramp cells", async () => {
    const onPick = vi.fn();
    const el = await renderGroup(accentGroup, { onPick });
    const cell = el.querySelector<HTMLElement>('.tok-ramp-cell[data-token="--raw-accent-9"]')!;
    expect(cell.getAttribute("role")).toBe("option");
    act(() => {
      cell.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(onPick).toHaveBeenCalledTimes(1);
    expect(onPick.mock.calls[0][0].name).toBe("--raw-accent-9");
  });

  it("keeps non-scale color groups on the swatch grid", async () => {
    const el = await renderGroup(groupOf("semantic-foreground"));
    expect(el.querySelector(".tok-ramp")).toBeNull();
    expect(el.querySelectorAll(".tok-swatch").length).toBeGreaterThan(0);
  });
});
