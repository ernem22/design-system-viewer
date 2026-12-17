// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Issue #337: a copied view link carried no system data, so a recipient with
// only the bundled catalogue opened some other system. Loading with a valid
// `?s=` now shows the SharedSystemBanner; Dismiss consumes the one-shot
// param. RED on the parent commit, where shareLink.ts does not exist.
vi.mock("./gallery/components/index.ts", () => ({
  COMPONENT_ENTRIES: [],
  preloadGalleryBodies: () => {},
}));

import { act, StrictMode } from "react";
import type { Root } from "react-dom/client";
import App from "./App.tsx";
import { encodeSystem } from "./lib/shareLink.ts";
import { compileDnaToCss } from "../../src/core/compiler.js";
import type { DesignSystem } from "./systems/store.ts";

const seeded = {
  slug: "wire-house",
  name: "Wire house",
  css: ":root { --accent-solid: #111111; }",
  groups: [
    {
      id: "color-accent",
      label: "Accent / Brand",
      kind: "color",
      tokens: [{ name: "--accent-solid", value: "#111111" }],
    },
  ],
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
} as unknown as DesignSystem;

const SHARED_CSS = `:root {
  --shr-one: #111111;
  --shr-two: 8px;
  --shr-three: 4px;
}`;

let root: Root | null = null;
let host: HTMLDivElement | null = null;

async function mountApp(): Promise<HTMLDivElement> {
  const { createRoot } = await import("react-dom/client");
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => {
    root!.render(<App />);
  });
  return host;
}

async function waitForBanner(el: HTMLElement): Promise<HTMLElement | null> {
  for (let i = 0; i < 50; i++) {
    const banner = el.querySelector<HTMLElement>(".app-shared-banner");
    if (banner) return banner;
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
  }
  return el.querySelector<HTMLElement>(".app-shared-banner");
}

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("dsv.app.systems.v2", JSON.stringify([seeded]));
  localStorage.setItem("dsv.app.active.v2", seeded.slug);
  window.history.replaceState(null, "", "/");
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  host?.remove();
  host = null;
  localStorage.clear();
  window.history.replaceState(null, "", "/");
});

async function clickButton(banner: HTMLElement, label: string): Promise<void> {
  const button = [...banner.querySelectorAll("button")].find(
    (b) => b.textContent === label,
  );
  expect(button).toBeTruthy();
  await act(async () => {
    button!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
}

describe("shared-system link (issue #337)", () => {
  it("shows the banner for a valid ?s= and clears s= on Dismiss", async () => {
    const encoded = await encodeSystem({ name: "Shared Three", css: SHARED_CSS });
    window.history.replaceState(null, "", `/?s=${encoded}`);

    const el = await mountApp();
    const banner = await waitForBanner(el);
    expect(banner).not.toBeNull();
    expect(banner!.textContent).toContain("Shared system");
    expect(banner!.textContent).toContain("Shared Three");
    expect(banner!.textContent).toContain("3 tokens");

    await clickButton(banner!, "Dismiss");

    expect(el.querySelector(".app-shared-banner")).toBeNull();
    // The one-shot param is gone (?sys= remains — "sys=" merely contains
    // the substring "s=", so assert on the parsed param, not the raw string).
    expect(new URLSearchParams(window.location.search).has("s")).toBe(false);
  });

  it("Open applies the shared tokens for the session without saving", async () => {
    const encoded = await encodeSystem({ name: "Shared Three", css: SHARED_CSS });
    window.history.replaceState(null, "", `/?s=${encoded}`);

    const el = await mountApp();
    const banner = await waitForBanner(el);
    expect(banner).not.toBeNull();
    await clickButton(banner!, "Open (not saved)");

    // The Tokens tab shows the three shared tokens, from the session system.
    expect(el.querySelector('[data-token="--shr-one"]')).not.toBeNull();
    expect(el.querySelector('[data-token="--shr-two"]')).not.toBeNull();
    expect(el.querySelector('[data-token="--shr-three"]')).not.toBeNull();
    // Nothing saved: the stored list still holds only the seeded system.
    const stored = JSON.parse(localStorage.getItem("dsv.app.systems.v2") ?? "[]") as unknown[];
    expect(stored).toHaveLength(1);
    expect(new URLSearchParams(window.location.search).has("s")).toBe(false);
  });

  it("Add to my systems saves, and the system survives a reload", async () => {
    const encoded = await encodeSystem({ name: "Shared Three", css: SHARED_CSS });
    window.history.replaceState(null, "", `/?s=${encoded}`);

    const el = await mountApp();
    const banner = await waitForBanner(el);
    expect(banner).not.toBeNull();
    await clickButton(banner!, "Add to my systems");

    const stored = JSON.parse(localStorage.getItem("dsv.app.systems.v2") ?? "[]") as { name: string }[];
    expect(stored.map((s) => s.name)).toContain("Shared Three");

    // A reload (fresh mount, no `s`) has no banner and names the system in
    // the switcher.
    act(() => root?.unmount());
    root = null;
    host?.remove();
    host = null;
    const reloaded = await mountApp();
    expect(reloaded.querySelector(".app-shared-banner")).toBeNull();
    expect(new URLSearchParams(window.location.search).has("s")).toBe(false);
    expect(reloaded.textContent).toContain("Shared Three");
  });

  it("keeps the DNA and .dark tokens through Add to my systems", async () => {
    const dna = {
      format: "dsv-dna-v2",
      name: "Shared DNA",
      mode: "light" as const,
      sector: "fintech",
      guidelines: ["Keep hairlines thin."],
      forbid: ["Shouting headlines."],
    };
    const encoded = await encodeSystem({ name: "Shared DNA", css: compileDnaToCss(dna), dna });
    window.history.replaceState(null, "", `/?s=${encoded}`);

    const el = await mountApp();
    const banner = await waitForBanner(el);
    expect(banner).not.toBeNull();
    await clickButton(banner!, "Add to my systems");

    const stored = JSON.parse(localStorage.getItem("dsv.app.systems.v2") ?? "[]") as DesignSystem[];
    const added = stored.find((s) => s.name === "Shared DNA");
    expect(added?.dna).toEqual(dna);
    expect(added?.css).toContain(".dark {");
    expect(added?.themes?.dark?.length).toBeGreaterThan(0);
  });

  // StrictMode runs the decode effect, cancels it, and runs it again. Reading
  // `?s=` inside the effect lost the link: the first run had already cleared it.
  it("decodes a v2 DNA link under StrictMode and opens it with the DNA active", async () => {
    const dna = {
      format: "dsv-dna-v2",
      name: "Strict DNA",
      mode: "light" as const,
      guidelines: ["Survive the double mount."],
    };
    const css = compileDnaToCss(dna);
    expect(css).toContain(".dark {");
    const encoded = await encodeSystem({ name: "Strict DNA", css, dna });
    window.history.replaceState(null, "", `/?tab=preview&s=${encoded}`);

    const { createRoot } = await import("react-dom/client");
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => {
      root!.render(
        <StrictMode>
          <App />
        </StrictMode>,
      );
    });

    const banner = await waitForBanner(host);
    expect(banner).not.toBeNull();
    expect(banner!.textContent).toContain("Strict DNA");
    expect(new URLSearchParams(window.location.search).has("s")).toBe(false);

    await clickButton(banner!, "Open (not saved)");

    const el = host;
    await vi.waitFor(async () => {
      await act(async () => {});
      expect(el.querySelector(".stu-rule-text")?.textContent).toBe("Survive the double mount.");
    });
    const stored = JSON.parse(localStorage.getItem("dsv.app.systems.v2") ?? "[]") as unknown[];
    expect(stored).toHaveLength(1);
  });

  it("reports refused values in the banner without fetching them", async () => {
    const encoded = await encodeSystem({
      name: "Shared Unsafe",
      css: ":root { --shr-ok: #111111; --shr-x: url(https://e.example/a.png); }",
    });
    window.history.replaceState(null, "", `/?s=${encoded}`);

    const el = await mountApp();
    const banner = await waitForBanner(el);
    expect(banner).not.toBeNull();
    expect(banner!.textContent).toContain("1 value skipped (unsafe)");
    expect(el.querySelector('[data-token="--shr-x"]')).toBeNull();
  });
});
