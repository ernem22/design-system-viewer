import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Shell, { type AppTab, type ShellTab } from "./shell/Shell.tsx";
import ErrorBoundary from "./shell/ErrorBoundary.tsx";
import Brand from "./shell/Brand.tsx";
import HelpDialog from "./shell/HelpDialog.tsx";
import IconToggleButton from "./shell/IconToggleButton.tsx";
import IconActionButton from "./shell/IconActionButton.tsx";
import { Toasts } from "./shell/Toasts.tsx";
import { DropOverlay, Welcome } from "./shell/Welcome.tsx";
import { copyLinkToView } from "./lib/copyLink.ts";
import { decodeSystem, type DecodedSharedSystem } from "./lib/shareLink.ts";
import { SharedSystemBanner } from "./shell/SharedSystemBanner.tsx";
import { buildSystem, parseTokens } from "../../src/core/parse.js";
import { compileDnaToCss, compileDnaTokens, isDarkTokenMap } from "../../src/core/compiler.js";
import { isJsonFile, readCssFile, useCssFileDrop } from "./lib/cssImport.ts";
import { readSystemJson } from "./lib/systemImport.ts";
import { useGoogleFonts } from "./lib/googleFonts.ts";
import { Icon } from "./lib/icons.tsx";
import { useToasts } from "./lib/toasts.ts";
import { clearAll, countOverrides, useInspector } from "./lib/tokenOverrides.ts";
import { useSystems, resolveSystemTokens } from "./systems/store.ts";
import type { DesignSystem, DesignSystemDna } from "./systems/store.ts";
import { usePanels } from "./lib/panelStorage.ts";
import SystemSwitcher from "./systems/SystemSwitcher.tsx";
import { SystemMenu } from "./systems/SystemMenu.tsx";
import { ImportSheet } from "./systems/ImportSheet.tsx";
import "./systems/ImportSheet.css";
import Rail from "./shell/Rail.tsx";
import { COMPONENT_ENTRIES, preloadGalleryBodies } from "./gallery/components/index.ts";
import { buildRailGroups } from "./gallery/registry.ts";
import { GallerySection } from "./gallery/ui.tsx";
import { TokensProps } from "./tokens/TokensProps.tsx";
import { TokensView } from "./tokens/TokensView.tsx";
import { download, systemToCss } from "./tokens/export.ts";
import { ExportDialog } from "./tokens/ExportDialog.tsx";
import { useTokensView, type TierFilter } from "./tokens/useTokensView.ts";
import { CONTRAST_SECTION_ID, useContrastRows } from "./tokens/useContrastRows.ts";
import { useGalleryOutline } from "./lib/galleryOutline.ts";
import { CompareView } from "./compare/CompareView.tsx";
import { CompareRail } from "./compare/CompareRail.tsx";
import { CompareProps } from "./compare/CompareProps.tsx";
import { useCompareView, DEFAULT_COMPONENT_ID } from "./compare/useCompareView.ts";
import { PreviewProps, PreviewScopeDialog } from "./preview/PreviewProps.tsx";
import { PreviewNotes } from "./preview/PreviewNotes.tsx";
import { StudioBoard, type StudioFocusState } from "./preview/StudioBoard.tsx";
import type { StudioFocusPayload } from "./studio/DnaStudio.tsx";
import { clearSharedParam, initialSectionHash, readSharedParam, readViewUrl, scrollToSection, writeViewUrl } from "./lib/urlState.ts";
import "./gallery/gallery.css";

// Stable across renders — buildRailGroups reads this by entry id, and
// useGalleryOutline's effect only needs to re-scan the DOM if this changes.
const ENTRY_IDS = COMPONENT_ENTRIES.map((e) => e.id);
const APP_TITLE = "Design System Viewer";
const PREVIEW_DEFAULT_OPEN = ["Components", "Extras"];
const TIER_OPTIONS: Array<{ value: TierFilter; label: string }> = [
  { value: "all", label: "All" },
  { value: "T1", label: "T1" },
  { value: "T2", label: "T2" },
  { value: "T3", label: "T3" },
];

function App() {
  const {
    systems,
    loading,
    error: loadError,
    active: storedActive,
    activeSlug: storedActiveSlug,
    retry,
    setActiveSlug,
    addSystem,
    mergeCss,
    replaceSystem,
    updateSystemDna,
    renameSystem,
    duplicateSystem,
    patchToken,
    removeSystem,
  } = useSystems();
  const [toasts, pushToast, toastQueue] = useToasts();
  // Shared-system offer from a `?s=` link (issue #337): the decoded payload
  // waits here until the recipient clicks — nothing is saved without a click.
  // `sessionSystem` is the Open choice: the shared system applied as the
  // active one for this session only, held in App state, never localStorage.
  const [sharedOffer, setSharedOffer] = useState<DecodedSharedSystem | null>(null);
  const [sessionSystem, setSessionSystem] = useState<DesignSystem | null>(null);
  const active = sessionSystem ?? storedActive;
  const activeSlug = sessionSystem?.slug ?? storedActiveSlug;

  // One-shot `?s=` decode on load (issue #337). The param is cleared before
  // the async decode even finishes, in every case — damaged included — so a
  // refresh never re-triggers the banner and later copies carry no stale `s`.
  // A rejection toasts "This shared link is damaged" and the app continues
  // normally, with no banner and nothing saved.
  // Captured during the first render and released only by a decode that was not
  // cancelled: StrictMode re-runs this effect after the first run has already
  // cleared the URL, so re-reading `?s=` there would find nothing.
  const pendingShareRef = useRef<string | null | undefined>(undefined);
  if (pendingShareRef.current === undefined) pendingShareRef.current = readSharedParam();
  useEffect(() => {
    const s = pendingShareRef.current;
    if (!s) return;
    clearSharedParam();
    let alive = true;
    decodeSystem(s).then(
      (decoded) => {
        if (!alive) return;
        pendingShareRef.current = null;
        setSharedOffer(decoded);
      },
      () => {
        if (!alive) return;
        pendingShareRef.current = null;
        pushToast("This shared link is damaged", "warn");
      },
    );
    return () => {
      alive = false;
    };
  }, [pushToast]);

  // Picking a stored system ends the shared session: the switcher names a
  // saved system, and the session one was never saved.
  const handleSelectSystem = useCallback(
    (slug: string) => {
      setSessionSystem(null);
      setActiveSlug(slug);
    },
    [setActiveSlug],
  );

  // Open applies the shared system for this session without saving; Add
  // saves through the existing addSystem path (which resolves name/slug
  // collisions), selecting the stored twin when its tokens already match
  // instead of adding a duplicate. Both consume the one-shot offer.
  const handleSharedOpen = useCallback(() => {
    if (!sharedOffer) return;
    setSessionSystem(
      {
        ...(buildSystem({ name: sharedOffer.name, css: sharedOffer.css }) as DesignSystem),
        ...(sharedOffer.dna ? { dna: sharedOffer.dna } : {}),
      },
    );
    setSharedOffer(null);
  }, [sharedOffer]);
  const handleSharedAdd = useCallback(() => {
    if (!sharedOffer) return;
    const wanted = new Map(sharedOffer.tokens.map((t) => [t.name, t.value]));
    const twin = systems.find((s) => {
      let theirs: { name: string; value: string }[];
      try {
        theirs = parseTokens(s.css) as { name: string; value: string }[];
      } catch {
        return false;
      }
      return (
        // Same tokens but different DNA is not a twin: its rules would be lost.
        (!sharedOffer.dna || JSON.stringify(s.dna) === JSON.stringify(sharedOffer.dna)) &&
        theirs.length === sharedOffer.tokens.length &&
        theirs.every((t) => wanted.get(t.name) === t.value)
      );
    });
    if (twin) setActiveSlug(twin.slug);
    else addSystem(sharedOffer.name, sharedOffer.css, undefined, sharedOffer.dna);
    setSessionSystem(null);
    setSharedOffer(null);
  }, [sharedOffer, systems, addSystem, setActiveSlug]);
  const handleSharedDismiss = useCallback(() => {
    setSharedOffer(null);
  }, []);
  // Panel collapse lives here so the toggles can sit in the topbar —
  // no floating edge handle next to the main scrollbar. Same storage
  // keys as before, so persisted choices survive the move. On narrow
  // viewports (issue #282) the two panels are overlay drawers instead:
  // both start closed, opening one closes the other, and toggles there
  // never touch the stored desktop preference.
  const {
    railOpen,
    propsOpen,
    narrow: narrowPanels,
    toggleRail,
    toggleProps,
    revealProps,
    closePanels,
  } = usePanels();

  // Narrow drawers are dismissible: Esc or a pointer outside both drawers
  // (and outside the topbar, whose toggles own their own clicks) closes the
  // open one. Desktop panels are unaffected — Esc never collapses them.
  useEffect(() => {
    if (!narrowPanels || (!railOpen && !propsOpen)) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closePanels();
    };
    const onPointer = (e: PointerEvent) => {
      const target = e.target as Element | null;
      // A token row/swatch is a selecting tap, not an outside tap: it reveals
      // the props drawer (issue #315), so dismissing on its pointerdown would
      // close the drawer before the click could re-open it — leaving a re-tap
      // of the same token looking like a toggle. Its click owns the reveal.
      if (target?.closest?.(".app-rail, .app-props, .app-topbar, .app-toasts, [data-token]")) return;
      closePanels();
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [narrowPanels, railOpen, propsOpen, closePanels]);

  // Narrow drawers move focus into the drawer on open and return it to the
  // rail toggle on close (WCAG 2.4.3 — focus is never orphaned behind a
  // closed overlay). Desktop panels keep their own inline controls.
  const railToggleRef = useRef<HTMLSpanElement>(null);
  const wasRailOpen = useRef(false);
  useEffect(() => {
    if (!narrowPanels) return;
    if (railOpen && !wasRailOpen.current) {
      const panel = document.querySelector<HTMLElement>(
        '#app-rail [role="tabpanel"]:not([data-state="inactive"])',
      );
      panel?.querySelector<HTMLElement>("input, button, a[href]")?.focus();
    } else if (!railOpen && wasRailOpen.current) {
      railToggleRef.current?.querySelector<HTMLButtonElement>("button")?.focus();
    }
    wasRailOpen.current = railOpen;
  }, [narrowPanels, railOpen]);

  // Lock the background scroller while a drawer is open. `overflow: hidden` is
  // banned on the shell's layout containers, so the lock is wheel/touch
  // prevention: `.app-main` is still the one scroller, it just cannot move.
  useEffect(() => {
    if (!narrowPanels || (!railOpen && !propsOpen)) return;
    const main = document.querySelector<HTMLElement>(".app-main");
    if (!main) return;
    const block = (e: Event) => e.preventDefault();
    main.addEventListener("wheel", block, { passive: false });
    main.addEventListener("touchmove", block, { passive: false });
    return () => {
      main.removeEventListener("wheel", block);
      main.removeEventListener("touchmove", block);
    };
  }, [narrowPanels, railOpen, propsOpen]);
  // Active tab lives here (not in Shell) so the URL sync below sees every
  // switch — Shell stays a controlled chrome shell. A deep-linked ?tab=
  // wins; otherwise this is "tokens", exactly as before.
  const [tab, setTab] = useState<AppTab>(() => readViewUrl().tab ?? "tokens");
  // Section-hash sync stays off until the initial deep-link restore lands,
  // so the first scrollspy scan can't clobber a #section before it scrolls.
  const [sectionSyncArmed, setSectionSyncArmed] = useState(false);
  // Seeded from ?q= so a copied Preview link reopens with the same search —
  // the writer below keeps the URL in sync while the Preview tab is active.
  const [query, setQuery] = useState(() => readViewUrl().q ?? "");

  // One import surface, two entry points: the topbar "+" opens it for a new
  // system, the Tokens "Add tokens" opens it scoped to the active system.
  const [importOpen, setImportOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const openExport = useCallback(() => setExportOpen(true), []);
  const [importInitialCss, setImportInitialCss] = useState("");
  const [importScope, setImportScope] = useState<DesignSystem | null>(null);
  const openAdd = useCallback((css = "") => {
    setImportInitialCss(css);
    setImportScope(null);
    setImportOpen(true);
  }, []);
  const openAddTokens = useCallback(() => {
    setImportInitialCss("");
    setImportScope(active);
    setImportOpen(true);
  }, [active]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const searching = query.trim().length > 0;
  // Section bodies are code-split (issue #328): Shell force-mounts every tab's
  // panel, so rendering them on the default Tokens tab would still fetch every
  // demo chunk. Mount the Preview sections only after Preview has been opened
  // (deep-linked ?tab=preview counts from the first render).
  const [previewOpened, setPreviewOpened] = useState(
    () => (readViewUrl().tab ?? "tokens") === "preview",
  );
  useEffect(() => {
    if (tab === "preview") setPreviewOpened(true);
  }, [tab]);
  // Bumped as each lazy Body resolves, so the rail outline re-reads the demo
  // anchors that only exist post-load.
  const [bodiesLoaded, setBodiesLoaded] = useState(0);
  const onBodyLoaded = useCallback(() => setBodiesLoaded((n) => n + 1), []);
  const outline = useGalleryOutline(ENTRY_IDS, bodiesLoaded);
  // First Preview open: wake the remaining section chunks on idle so scrolling
  // to a section that has not mounted never waits on the network (issue #328).
  useEffect(() => {
    if (!previewOpened) return;
    const run = () => preloadGalleryBodies();
    if (typeof requestIdleCallback === "function") {
      const handle = requestIdleCallback(run);
      return () => cancelIdleCallback(handle);
    }
    const handle = window.setTimeout(run, 1);
    return () => window.clearTimeout(handle);
  }, [previewOpened]);
  const railGroups = useMemo(
    () => buildRailGroups(COMPONENT_ENTRIES, outline, query),
    [outline, query],
  );
  // Search narrows the Preview content too, not just its rail (legacy). A
  // rail row is a section, so the surviving row ids are exactly the entries
  // to keep visible.
  const shownEntries = useMemo(() => {
    if (!searching) return null;
    // Rail rows ARE sections now, so a surviving row id is exactly the entry
    // to keep: matching section labels become row ids, and there is no
    // separate parent-label path to reconcile.
    const ids = new Set(railGroups.flatMap(([, links]) => links.map((l) => l.id)));
    return new Set(COMPONENT_ENTRIES.filter((e) => ids.has(e.id)).map((e) => e.id));
  }, [searching, railGroups]);

  // A new query reshapes the page — start the results from the top instead
  // of wherever the old scroll position now lands.
  useEffect(() => {
    document.querySelector(".app-main")?.scrollTo({ top: 0 });
  }, [query]);

  // Tokens tab view model — one hook instance feeds its main content, its
  // left-rail group nav and its right-rail inspector (lifted to App, passed
  // down as props; no context).
  const tokensView = useTokensView(active, pushToast);
  const { rows: contrastRows, pairs: contrastPairs } = useContrastRows(
    tokensView.valueMap,
    tab === "tokens" && !tokensView.schemaMode,
  );
  const contrastPassCount = useMemo(
    () => contrastRows.filter((r) => r.tone === "yes").length,
    [contrastRows],
  );
  const [revealBoardSeq, setRevealBoardSeq] = useState(0);
  const [focusStudioSeq, setFocusStudioSeq] = useState(0);

  const previewDnaSwatches = useMemo(() => {
    const m = tokensView.resolvedMap;
    return [
      { label: "Canvas", color: m.get("--bg-canvas") ?? "#ffffff" },
      { label: "Surface", color: m.get("--bg-surface") ?? "#ffffff" },
      { label: "Ink", color: m.get("--fg-default") ?? "#111111" },
      { label: "Accent", color: m.get("--accent-solid") ?? "#18181b" },
      { label: "Danger", color: m.get("--danger-solid") ?? "#b91c1c" },
    ];
  }, [tokensView.resolvedMap]);

  const previewTraitLine = useMemo(() => {
    const t = active?.dna?.traits;
    if (!t) return "Raw CSS tokens";
    const parts = [t.surface, t.corners, t.navStyle].filter(Boolean);
    return parts.length > 0 ? parts.join(" · ") : "Raw CSS tokens";
  }, [active]);

  const previewCovPct = tokensView.cov.expected
    ? Math.round((tokensView.cov.present / tokensView.cov.expected) * 100)
    : 0;

  // Compare tab view model — same lifted-to-App.tsx shape as tokensView,
  // fed its own tab's rail/content/props (see Scope note in issue #1).
  const compareView = useCompareView(systems);
  // Slug-bound mutation callbacks — useCallback (not inline closures) so the
  // memo()'d token rows downstream keep stable onSave/onMerge identities
  // across unrelated App re-renders (e.g. filter keystrokes).
  const handlePatch = useCallback(
    (name: string, value: string) => {
      if (active) patchToken(active.slug, name, value);
    },
    [active, patchToken],
  );
  const handleDelete = useCallback(
    (slug: string) => {
      removeSystem(slug);
      pushToast("System deleted", "ok");
    },
    [removeSystem, pushToast],
  );
  // System-menu actions (issue #313): whole-system operations that used to
  // live in the Tokens toolbar, now reachable from every tab through the
  // menu beside the switcher. Export reuses the Tokens tab's download calls.
  const handleRename = useCallback(
    (slug: string, name: string) => {
      renameSystem(slug, name);
    },
    [renameSystem],
  );
  const handleDuplicate = useCallback(
    (slug: string) => {
      duplicateSystem(slug);
      pushToast("Duplicated", "ok");
    },
    [duplicateSystem, pushToast],
  );
  const handleExportCss = useCallback(() => {
    if (active) download(`${active.slug}.css`, systemToCss(active), "text/css");
  }, [active]);
  const handleExportJson = useCallback(() => {
    if (active)
      download(`${active.slug}.json`, JSON.stringify(active, null, 2), "application/json");
  }, [active]);

  // A dropped/picked file merges into the active system, or seeds the
  // Add dialog when there is none yet (legacy drop behavior). CSS arrives as
  // text; our own JSON export arrives as raw JSON — without an active system
  // it opens the dialog unparsed so the dialog keeps its name, with one it
  // merges the exported CSS.
  const importCss = useCallback(
    (css: string) => {
      // While the Add dialog is open, a page drop must not write behind the
      // modal (merge into the active system) or re-seed/reset the dialog's
      // steps: the dialog is the only place a write can be staged.
      if (importOpen) {
        pushToast("Import is open — finish or cancel it first", "warn");
        return;
      }
      if (!active) {
        openAdd(css);
        return;
      }
      try {
        mergeCss(active.slug, css);
        pushToast("File imported", "ok");
      } catch (e) {
        pushToast(e instanceof Error ? e.message : String(e), "err");
      }
    },
    [active, importOpen, mergeCss, openAdd, pushToast],
  );
  const importFile = useCallback(
    (file: File | null) => {
      if (!file) {
        pushToast("Only .css/.json files", "warn");
        return;
      }
      if (isJsonFile(file)) {
        file.text().then(
          (text) => {
            if (importOpen) {
              pushToast("Import is open — finish or cancel it first", "warn");
              return;
            }
            if (!active) {
              // Raw JSON: the dialog detects and parses it on open, keeping
              // the exported name for the collision flow.
              openAdd(text);
              return;
            }
            try {
              importCss(readSystemJson(text).css);
            } catch (e) {
              pushToast(e instanceof Error ? e.message : String(e), "warn");
            }
          },
          (e: unknown) => pushToast(e instanceof Error ? e.message : String(e), "warn"),
        );
        return;
      }
      readCssFile(file).then(importCss, (e: unknown) =>
        pushToast(e instanceof Error ? e.message : String(e), "warn"),
      );
    },
    [active, importOpen, importCss, openAdd, pushToast],
  );
  const dragging = useCssFileDrop(importFile);

  const [studioTheme, setStudioTheme] = useState<"light" | "dark">(() => {
    try {
      return localStorage.getItem("dsv.app.studio") === "dark" ? "dark" : "light";
    } catch {
      return "light";
    }
  });
  useLayoutEffect(() => {
    document.documentElement.dataset.studio = studioTheme;
    try {
      localStorage.setItem("dsv.app.studio", studioTheme);
    } catch {
      /* ignore */
    }
  }, [studioTheme]);
  const toggleStudioTheme = useCallback(
    () => setStudioTheme((cur) => (cur === "dark" ? "light" : "dark")),
    [],
  );

  const [darkPreview, setDarkPreview] = useState(false);
  const hasDarkTheme = (active?.themes?.dark?.length ?? 0) > 0;
  const previewDark = hasDarkTheme && darkPreview;

  // Switching Base Mode to Dark clears any topbar .dark override so the user
  // never faces double-dark confusion.
  const handleUpdateDna = useCallback(
    (slug: string, nextDna: DesignSystemDna, opts?: { saveNow?: boolean }) => {
      if (nextDna.mode === "dark") setDarkPreview(false);
      // A session-only shared system can share its slug with a saved one, so
      // its edits must never reach the store.
      if (sessionSystem?.slug === slug) {
        setSessionSystem({
          ...(buildSystem({ name: sessionSystem.name, slug, css: compileDnaToCss(nextDna) }) as DesignSystem),
          dna: nextDna,
        });
        return;
      }
      updateSystemDna(slug, nextDna, opts);
    },
    [sessionSystem, updateSystemDna],
  );

  // Transient contextual focus highlight for Live Studio Board (clears after 1.1s).
  const [studioFocus, setStudioFocus] = useState<StudioFocusState | null>(null);
  const focusSeqRef = useRef(0);
  const focusTimerRef = useRef<number | null>(null);
  const triggerStudioFocus = useCallback((payload: StudioFocusPayload) => {
    focusSeqRef.current += 1;
    setStudioFocus({ ...payload, seq: focusSeqRef.current });
    if (focusTimerRef.current !== null) window.clearTimeout(focusTimerRef.current);
    focusTimerRef.current = window.setTimeout(() => {
      focusTimerRef.current = null;
      setStudioFocus(null);
    }, 1100);
  }, []);
  useEffect(() => {
    return () => {
      if (focusTimerRef.current !== null) window.clearTimeout(focusTimerRef.current);
    };
  }, []);

  // Previously applied token values — only changed keys touch :root so slider
  // drags never rewrite 240+ unchanged custom properties per frame.
  const appliedValuesRef = useRef<Map<string, string>>(new Map());
  const applyTokenMapToRoot = useCallback((nextMap: Map<string, string>) => {
    const style = document.documentElement.style;
    const prev = appliedValuesRef.current;
    for (const k of prev.keys()) {
      if (!nextMap.has(k)) style.removeProperty(k);
    }
    for (const [k, v] of nextMap) {
      if (prev.get(k) !== v) style.setProperty(k, v);
    }
    appliedValuesRef.current = new Map(nextMap);
    style.colorScheme = isDarkTokenMap(nextMap) ? "dark" : "light";
  }, []);

  // 60fps live Studio preview: compiles raw tokens in <0.2ms on at most one
  // rAF per frame and writes only changed keys to :root with 0 React re-renders.
  const previewRafRef = useRef<number | null>(null);
  const pendingPreviewDnaRef = useRef<DesignSystemDna | null>(null);
  useEffect(() => {
    return () => {
      if (previewRafRef.current !== null) cancelAnimationFrame(previewRafRef.current);
    };
  }, []);

  const previewSystemDna = useCallback(
    (nextDna: DesignSystemDna) => {
      pendingPreviewDnaRef.current = nextDna;
      if (previewRafRef.current !== null) return;
      previewRafRef.current = requestAnimationFrame(() => {
        previewRafRef.current = null;
        const dna = pendingPreviewDnaRef.current;
        if (!dna) return;
        const raw = compileDnaTokens(dna, previewDark ? true : null) as Record<string, string>;
        const nextMap = new Map<string, string>();
        for (const [k, v] of Object.entries(raw)) {
          if (!k.startsWith("--app-")) nextMap.set(k, v);
        }
        applyTokenMapToRoot(nextMap);
      });
    },
    [previewDark, applyTokenMapToRoot],
  );

  useLayoutEffect(() => {
    if (previewRafRef.current !== null) {
      cancelAnimationFrame(previewRafRef.current);
      previewRafRef.current = null;
    }
    const baseTokens = resolveSystemTokens(active);
    const tokenMap = new Map<string, string>();
    for (const t of baseTokens) {
      if (!t.name.startsWith("--app-")) tokenMap.set(t.name, t.value);
    }
    if (previewDark && active?.themes?.dark) {
      for (const t of active.themes.dark) {
        if (!t.name.startsWith("--app-")) tokenMap.set(t.name, t.value);
      }
    }
    applyTokenMapToRoot(tokenMap);
  }, [active, previewDark, applyTokenMapToRoot]);

  useEffect(() => {
    document.title = active ? `${active.name} — ${APP_TITLE}` : APP_TITLE;
  }, [active]);

  // Selecting a component's token badge with the panel closed would look
  // like a dead click — selecting always reveals the panel (legacy). On a
  // narrow viewport `openScope` opens the overlay dialog instead (it shares
  // the shell's 900px threshold), so revealing the props drawer too would
  // stack two overlays for the same scope — skip it there.
  const inspector = useInspector();
  const inspectedId = inspector.selected?.id;
  const inspectorInDialog = inspector.mobileOpen;
  useEffect(() => {
    if (inspectedId && !inspectorInDialog) revealProps();
  }, [inspectedId, inspectorInDialog, revealProps]);
  const overrideCount = countOverrides(inspector);

  // Selecting a token in the Tokens tab must reach its inspector (issue #315):
  // on a phone the props panel is a closed overlay drawer, so the tap copied
  // the token and toasted but showed nothing — a dead click. Mirror the
  // Preview reveal above, but only in drawer mode: desktop revealProps() would
  // open the panel and persist `dsv.app.props`, which selecting a token must
  // not do. Selecting the *same* token again leaves `selected.name` unchanged
  // and so never re-runs this effect — it cannot toggle the drawer shut.
  const selectedTokenName = tokensView.selected?.name;
  useEffect(() => {
    if (narrowPanels && selectedTokenName) revealProps();
  }, [narrowPanels, selectedTokenName, revealProps]);

  // Dynamic Google Fonts, scoped per consumer (issue #40): derive a compact
  // key from only `--font-` / `--raw-font-` declarations so non-font Studio
  // edits never re-parse the full CSS stylesheet.
  const activeFontCss = useMemo(() => {
    const css = active?.css ?? "";
    if (!css) return "";
    const lines = css.match(/--(?:raw-)?font-[^;\n}]+;/g);
    return lines ? lines.join("\n") : css;
  }, [active?.css]);
  useGoogleFonts(activeFontCss, "active");
  const compareCss = useMemo(
    () => compareView.cols.map((s) => s.css).join("\n"),
    [compareView.cols],
  );
  useGoogleFonts(compareCss, "compare");

  // Querystring half of the deep link (tab/system/compare picks) — one
  // replaceState writer, so switches never spam back/forward and never
  // reload. The section-hash half is owned by the active Rail; both halves
  // preserve each other, and copyLinkToView captures their union for free.
  // Compare params are scoped to the compare tab, like legacy's syncUrl;
  // q/f/tv are scoped the same way (Preview/Tokens/Tokens) inside the
  // writer, so the effect passes each tab's live state unconditionally.
  // Held until the first system load lands: writing earlier would drop a
  // deep-linked ?sys= before the store could read it.
  const { picked, mode, componentId } = compareView;
  const { filter: tokensFilter, schemaMode } = tokensView;
  useEffect(() => {
    if (loading) return;
    writeViewUrl({
      tab,
      sys: activeSlug || null,
      cmp: tab === "compare" ? picked : null,
      view: tab === "compare" && mode === "diff" ? mode : null,
      component:
        tab === "compare" && componentId !== DEFAULT_COMPONENT_ID ? componentId : null,
      q: query || null,
      f: tokensFilter || null,
      tv: schemaMode ? "schema" : null,
    });
  }, [loading, tab, activeSlug, picked, mode, componentId, query, tokensFilter, schemaMode]);

  // Hash half restore: client-rendered sections miss the browser's native
  // initial jump, so redo it once layout settles (double rAF, like legacy's
  // gallery) — after the systems load, since Tokens sections need one.
  // Unknown ids are a no-op — scrollspy then self-heals the hash.
  useEffect(() => {
    if (loading) return;
    const id = initialSectionHash();
    if (!id || !scrollToSection(id)) {
      setSectionSyncArmed(true);
      return;
    }
    let inner = 0;
    const raf = requestAnimationFrame(() => {
      inner = requestAnimationFrame(() => {
        scrollToSection(id);
        setSectionSyncArmed(true);
      });
    });
    return () => {
      cancelAnimationFrame(raf);
      cancelAnimationFrame(inner);
    };
  }, [loading]);

  const copyLink = useCallback(() => {
    // The copied URL embeds the active system (`s`), so a recipient without
    // the sender's localStorage still gets the tokens. Past the embed limit
    // the plain link is copied and the toast says where to share instead.
    copyLinkToView(active ? { name: active.name, css: active.css, dna: active.dna } : null).then(
      (result) => {
        if (result.tooLarge)
          pushToast(
            "This system is too large to embed in a link — use Export JSON to share it.",
            "warn",
          );
        else pushToast("Link copied", "ok");
      },
      () => pushToast("Copy failed", "err"),
    );
  }, [active, pushToast]);

  const emptyState = loading ? (
    <p className="app-placeholder app-loading">Loading systems…</p>
  ) : (
    <Welcome onPaste={() => openAdd()} onUpload={() => fileInputRef.current?.click()} />
  );

  // Each tab supplies its rail content (groups) and props content; Shell
  // renders the one rail frame and the one props frame around whichever
  // tab's content is active.
  // The shared-system banner rides above the active tab's content, inside
  // the one `.app-main` scroller (content, never a new scroll container or
  // chrome) — Shell has no banner slot and gains none: this is tab content
  // it renders. Exactly one node: only the active tab mounts it.
  const sharedBanner = sharedOffer ? (
    <SharedSystemBanner
      name={sharedOffer.name}
      tokenCount={sharedOffer.tokens.length}
      dropped={sharedOffer.dropped}
      onOpen={handleSharedOpen}
      onAdd={handleSharedAdd}
      onDismiss={handleSharedDismiss}
    />
  ) : null;
  const dnaFooter = active ? (
    <div className="app-rail-dna-card" aria-label="Active DNA">
      <div className="app-rail-dna-strip" aria-hidden="true">
        {previewDnaSwatches.map((sw) => (
          <span
            key={sw.label}
            className="app-rail-dna-swatch"
            style={{ background: sw.color }}
            title={`${sw.label}: ${sw.color}`}
          />
        ))}
      </div>
      <div className="app-rail-dna-meta">
        <span className="app-rail-dna-traits" title={previewTraitLine}>
          {previewTraitLine}
        </span>
        <span
          className="app-rail-dna-cov"
          title={`${tokensView.cov.present}/${tokensView.cov.expected} tokens`}
        >
          {previewCovPct}%
        </span>
        {!propsOpen && (
          <button
            type="button"
            className="app-rail-dna-cta"
            onClick={() => {
              revealProps();
              setFocusStudioSeq((n) => n + 1);
            }}
          >
            Studio →
          </button>
        )}
      </div>
    </div>
  ) : undefined;

  const tabs: ShellTab[] = [
    {
      id: "tokens",
      label: "Tokens",
      railLabel: "Token groups",
      content: (
        <>
          {tab === "tokens" && sharedBanner}
          {active ? (
            <TokensView
              system={active}
              view={tokensView}
              onAddTokens={openAddTokens}
              active={tab === "tokens"}
            />
          ) : (
            emptyState
          )}
        </>
      ),
      rail: (
        <Rail
          groups={tokensView.railGroups}
          searching={tokensView.searching}
          syncSection={sectionSyncArmed && tab === "tokens"}
          active={tab === "tokens"}
          pinnedTop={
            active ? (
              <div className="app-rail-tier-filter" role="group" aria-label="Filter by token tier">
                {TIER_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    className="app-rail-tier-btn"
                    aria-pressed={tokensView.tierFilter === opt.value}
                    onClick={() => tokensView.setTierFilter(opt.value)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            ) : undefined
          }
          pinnedBottom={
            active && !tokensView.schemaMode && (contrastPairs.length > 0 || tokensView.warnings.length > 0) ? (
              <>
                <span className="app-rail-audit-head">Audit</span>
                {contrastPairs.length > 0 && (
                  <a
                    href={`#${CONTRAST_SECTION_ID}`}
                    className="app-rail-link"
                    title="Jump to WCAG contrast audit"
                  >
                    <Icon name="shield" size={13} className="app-rail-ico" />
                    <span className="app-rail-label">Contrast</span>
                    {contrastRows.length > 0 && (
                      <span
                        className={`app-rail-badge app-rail-badge--${
                          contrastPassCount === contrastRows.length ? "ok" : "warn"
                        }`}
                      >
                        {contrastPassCount}/{contrastRows.length} AA
                      </span>
                    )}
                  </a>
                )}
                {tokensView.warnings.length > 0 && (
                  <button
                    type="button"
                    className="app-rail-link app-rail-audit-btn"
                    title="Jump to lint warnings"
                    onClick={() => {
                      const main = document.querySelector<HTMLElement>(".app-main");
                      const warns = document.querySelector<HTMLDetailsElement>(".tok-warns");
                      if (warns) warns.open = true;
                      main?.scrollTo({ top: 0, behavior: "smooth" });
                    }}
                  >
                    <Icon name="activity" size={13} className="app-rail-ico" />
                    <span className="app-rail-label">Warnings</span>
                    <span className="app-rail-badge app-rail-badge--warn">
                      {tokensView.warnings.length}
                    </span>
                  </button>
                )}
              </>
            ) : undefined
          }
          footer={dnaFooter}
        />
      ),
      propsPanel: active && (
        <TokensProps
          view={tokensView}
          onPatch={handlePatch}
          system={active}
          active={tab === "tokens"}
          onUpdateDna={handleUpdateDna}
          onPreviewDna={previewSystemDna}
          onStudioFocus={triggerStudioFocus}
          previewDarkOverride={previewDark}
          onOpenExport={openExport}
        />
      ),
    },
    {
      id: "preview",
      label: "Preview",
      railLabel: "Sections",
      content: (
        <>
          {tab === "preview" && sharedBanner}
          {active ? (
            <div className="dsv-stage-canvas">
              <StudioBoard focus={studioFocus} revealSeq={revealBoardSeq} />
              <PreviewNotes system={active} error={loadError} onRetry={retry} />
              {shownEntries?.size === 0 && <div className="dsv-err">No sections match “{query.trim()}”.</div>}
              {previewOpened &&
                COMPONENT_ENTRIES.map((entry) => (
                  <GallerySection
                    key={entry.id}
                    {...entry}
                    hidden={shownEntries ? !shownEntries.has(entry.id) : false}
                    onLoaded={onBodyLoaded}
                  />
                ))}
              <PreviewScopeDialog system={active} />
            </div>
          ) : (
            <PreviewNotes
              system={null}
              loading={loading}
              error={loadError}
              onPaste={() => openAdd()}
              onUpload={() => fileInputRef.current?.click()}
              onRetry={retry}
            />
          )}
        </>
      ),
      // Preview rail shows only the section navigation (issue #317): the
      // system list lived above it and pushed every section below the fold,
      // duplicating the always-visible topbar SystemSwitcher.
      rail: (
        <Rail
          groups={railGroups}
          searching={searching}
          syncSection={sectionSyncArmed && tab === "preview"}
          active={tab === "preview"}
          defaultOpenGroups={PREVIEW_DEFAULT_OPEN}
          search={{
            value: query,
            onChange: setQuery,
            placeholder: "Search components...",
            ariaLabel: "Search components",
            name: "q",
          }}
          pinnedTop={
            active ? (
              <button
                type="button"
                className="app-rail-specimen-btn"
                onClick={() => {
                  setRevealBoardSeq((n) => n + 1);
                  document.querySelector<HTMLElement>(".app-main")?.scrollTo({
                    top: 0,
                    behavior: "smooth",
                  });
                }}
              >
                <span className="app-rail-specimen-dot" aria-hidden="true" />
                <span>Live Specimen</span>
              </button>
            ) : undefined
          }
          footer={dnaFooter}
        />
      ),
      propsPanel: (
        <PreviewProps
          system={active}
          active={tab === "preview" && propsOpen}
          onUpdateDna={handleUpdateDna}
          onPreviewDna={previewSystemDna}
          onStudioFocus={triggerStudioFocus}
          previewDarkOverride={previewDark}
          onToast={pushToast}
          focusStudioSeq={focusStudioSeq}
          onOpenExport={openExport}
        />
      ),
    },
    {
      id: "compare",
      label: "Compare",
      railLabel: "Systems",
      content: (
        <>
          {tab === "compare" && sharedBanner}
          <CompareView view={compareView} loading={loading} />
        </>
      ),
      rail: <CompareRail systems={systems} view={compareView} />,
      propsPanel: <CompareProps view={compareView} />,
    },
  ];

  return (
    <>
      <ErrorBoundary>
        <Shell
          leadingNav={
            /* Wrapper exists only so narrow-drawer focus can return here on
               close (the toggle itself is a Radix Toggle with no ref slot). */
            <span className="app-rail-toggle-slot" ref={railToggleRef}>
              <IconToggleButton
                pressed={railOpen}
                onPressedChange={toggleRail}
                icon={<Icon name="panelLeft" size={15} />}
                labelWhenOn="Hide sidebar"
                labelWhenOff="Show sidebar"
              />
            </span>
          }
          brand={<Brand />}
          systemSwitcher={
            systems.length > 0 ? (
              <div className="app-sys-group">
                <SystemSwitcher
                  systems={systems}
                  active={active}
                  activeSlug={activeSlug}
                  onSelect={handleSelectSystem}
                />
                {hasDarkTheme && (
                  <button
                    type="button"
                    className="app-sys-mode-pill"
                    data-state={previewDark ? "on" : "off"}
                    aria-pressed={previewDark}
                    aria-label="Preview system Light / Dark mode"
                    title="Preview system Light / Dark mode"
                    onClick={() => setDarkPreview((v) => !v)}
                  >
                    <Icon name={previewDark ? "moon" : "sun"} size={13} />
                    <span>{previewDark ? "Dark" : "Light"}</span>
                  </button>
                )}
                {/* System actions stay inside the unified system capsule: they
                    act on the active system on every tab. */}
                <SystemMenu
                  system={active}
                  onRename={handleRename}
                  onDuplicate={handleDuplicate}
                  onExportCss={handleExportCss}
                  onExportJson={handleExportJson}
                  onOpenExport={openExport}
                  onDelete={handleDelete}
                />
              </div>
            ) : null
          }
          actions={
            <>
              {tab === "preview" && overrideCount > 0 && (
                <button
                  type="button"
                  className="app-pill"
                  onClick={clearAll}
                  title="Reset every Preview token edit (values and swaps)"
                >
                  {overrideCount} edit{overrideCount === 1 ? "" : "s"}
                  <span className="app-pill-reset">Reset</span>
                </button>
              )}
              <button
                type="button"
                className="app-new-btn"
                onClick={() => openAdd()}
                aria-label="Add a design system"
                title="Add a design system"
              >
                <Icon name="plus" size={14} />
                <span>New</span>
              </button>
              <span className="app-topbar-divider" aria-hidden="true" />
              <IconActionButton onClick={copyLink} icon={<Icon name="link" size={15} />} label="Copy link to this view" />
              <HelpDialog />
              <IconActionButton
                onClick={toggleStudioTheme}
                icon={<Icon name={studioTheme === "dark" ? "sun" : "moon"} size={15} />}
                label="Studio UI chrome theme (Light / Dark)"
              />
              <span className="app-topbar-divider" aria-hidden="true" />
              <IconToggleButton
                pressed={propsOpen}
                onPressedChange={toggleProps}
                icon={<Icon name="panelRight" size={15} />}
                labelWhenOn="Hide properties panel"
                labelWhenOff="Show properties panel"
              />
            </>
          }
          tabs={tabs}
          railOpen={railOpen}
          propsOpen={propsOpen}
          drawerOpen={narrowPanels && (railOpen || propsOpen)}
          tab={tab}
          onTabChange={setTab}
        />
      </ErrorBoundary>
      <ImportSheet
        open={importOpen}
        initialCss={importInitialCss}
        scopeSystem={importScope}
        onOpenChange={setImportOpen}
        onAdd={addSystem}
        onMerge={mergeCss}
        onReplace={replaceSystem}
        systems={systems}
        onToast={pushToast}
        onSaved={setTab}
      />
      <input
        ref={fileInputRef}
        type="file"
        accept=".css,.json,text/css,application/json"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) importFile(file);
        }}
      />
      {dragging && <DropOverlay />}
      <ExportDialog open={exportOpen} onOpenChange={setExportOpen} system={active} onToast={pushToast} />
      <Toasts toasts={toasts} queue={toastQueue} />
    </>
  );
}

export default App;
