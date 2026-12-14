import { useCallback, useEffect, useRef, useState } from "react";
import * as Select from "@radix-ui/react-select";
import * as Slider from "@radix-ui/react-slider";
import {
  angularDistance,
  buildAiPrompt,
  contrastRatio,
  extractSeedDnaFromSystem,
  hexToOklch,
  parseHex,
  pickOnSolid,
} from "../../../src/core/compiler.js";
import { Icon } from "../lib/icons.tsx";
import type { PushToast } from "../lib/toasts.ts";
import type { DesignSystem, DesignSystemDna } from "../systems/store.ts";
import { systemToCss } from "../tokens/export.ts";
import "./DnaStudio.css";

export interface StudioFocusPayload {
  zone: string;
  label: string;
  tokens: string;
}

export interface DnaStudioProps {
  system: DesignSystem | null;
  onUpdateDna: (slug: string, nextDna: DesignSystemDna, opts?: { saveNow?: boolean }) => void;
  onPreviewDna?: (nextDna: DesignSystemDna) => void;
  onStudioFocus?: (focus: StudioFocusPayload) => void;
  previewDarkOverride?: boolean;
  onToast: PushToast;
}

const SURFACES = [
  { id: "flat-tonal", label: "Flat", cls: "stu-mat-box--flat" },
  { id: "hairline", label: "Hairline", cls: "stu-mat-box--hairline" },
  { id: "soft-elevated", label: "Soft", cls: "stu-mat-box--soft" },
  { id: "hard-offset", label: "Hard", cls: "stu-mat-box--hard" },
  { id: "glass", label: "Glass", cls: "stu-mat-box--glass" },
] as const;

const CTA_OPTIONS = [
  { id: "accent", label: "Accent" },
  { id: "ink", label: "Ink" },
  { id: "tinted", label: "Tinted" },
] as const;

const NAV_OPTIONS = [
  { id: "canvas", label: "Canvas" },
  { id: "surface", label: "Surface" },
  { id: "inverse", label: "Inverse" },
  { id: "tinted", label: "Tinted" },
] as const;

const CORNER_OPTIONS = [
  { id: "sharp", label: "Sharp" },
  { id: "subtle", label: "Subtle" },
  { id: "rounded", label: "Rounded" },
  { id: "pill", label: "Pill" },
] as const;

const DENSITY_OPTIONS = [
  { id: "compact", label: "Compact" },
  { id: "comfortable", label: "Comfort" },
  { id: "spacious", label: "Spacious" },
] as const;

const MOTION_OPTIONS = [
  { id: "none", label: "None" },
  { id: "crisp", label: "Crisp" },
  { id: "fluid", label: "Fluid" },
  { id: "spring", label: "Spring" },
] as const;

const LABEL_OPTIONS = [
  { id: "plain", label: "Plain" },
  { id: "mono-caps", label: "Mono" },
  { id: "editorial", label: "Editorial" },
] as const;

const HUE_CHIPS = [
  { label: "Paper 45°", hue: 45 },
  { label: "Sage 95°", hue: 95 },
  { label: "Zinc 220°", hue: 220 },
  { label: "Slate 255°", hue: 255 },
  { label: "Neutral 0°", hue: 0 },
] as const;

const HEADING_FONTS = [
  { label: "Newsreader (Serif)", value: "'Newsreader', Georgia, serif" },
  { label: "Plus Jakarta Sans", value: "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif" },
  { label: "Inter", value: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif" },
  { label: "IBM Plex Sans", value: "'IBM Plex Sans', -apple-system, BlinkMacSystemFont, sans-serif" },
  { label: "IBM Plex Mono", value: "'IBM Plex Mono', ui-monospace, monospace" },
  { label: "JetBrains Mono", value: "'JetBrains Mono', ui-monospace, monospace" },
];

const BODY_FONTS = [
  { label: "IBM Plex Sans", value: "'IBM Plex Sans', -apple-system, BlinkMacSystemFont, sans-serif" },
  { label: "Inter", value: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif" },
  { label: "Plus Jakarta Sans", value: "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif" },
  { label: "Newsreader (Serif)", value: "'Newsreader', Georgia, serif" },
];

const MONO_FONTS = [
  { label: "IBM Plex Mono", value: "'IBM Plex Mono', ui-monospace, monospace" },
  { label: "JetBrains Mono", value: "'JetBrains Mono', ui-monospace, monospace" },
];

const TRAIT_FOCUS: Record<string, StudioFocusPayload> = {
  surface: {
    zone: "surface",
    label: "Surface Material",
    tokens: "--card-shadow · --card-border · --card-backdrop",
  },
  ctaStrategy: {
    zone: "cta",
    label: "CTA Strategy",
    tokens: "--btn-primary-bg · --btn-secondary-bg",
  },
  navStyle: {
    zone: "nav",
    label: "Nav Style",
    tokens: "--nav-bg · --nav-item-active-bg",
  },
  corners: {
    zone: "corners",
    label: "Corners",
    tokens: "--radius-control · --radius-surface",
  },
  density: {
    zone: "density",
    label: "Density",
    tokens: "--control-h-md · --space-card",
  },
  motion: {
    zone: "motion",
    label: "Motion",
    tokens: "--duration-normal · --ease-default",
  },
  labelStyle: {
    zone: "labels",
    label: "Labels",
    tokens: "--label-font · --label-transform",
  },
};

const COLOR_DEBOUNCE_MS = 180;

function normalizeDnaFast(system: DesignSystem | null): DesignSystemDna | null {
  if (!system?.dna) return null;
  // extractSeedDnaFromSystem takes the O(1) object-merge fast path when system.dna exists.
  return extractSeedDnaFromSystem(system) as DesignSystemDna;
}

function SegmentedRow<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: readonly { id: T; label: string }[];
  onChange: (next: T) => void;
}) {
  return (
    <div className="stu-field">
      <span className="stu-field-label">{label}</span>
      <div className="stu-seg" role="group" aria-label={label}>
        {options.map((opt) => (
          <button
            key={opt.id}
            type="button"
            className="stu-seg-btn"
            aria-pressed={value === opt.id}
            onClick={() => onChange(opt.id)}
          >
            {opt.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function FontSelectField({
  label,
  ariaLabel,
  value,
  options,
  onChange,
}: {
  label: string;
  ariaLabel: string;
  value: string;
  options: { label: string; value: string }[];
  onChange: (next: string) => void;
}) {
  return (
    <div className="stu-field">
      <span className="stu-field-label">{label}</span>
      <Select.Root value={value} onValueChange={onChange}>
        <Select.Trigger className="stu-select-trigger" aria-label={ariaLabel}>
          <span className="stu-select-value">
            <Select.Value />
          </span>
          <Select.Icon className="stu-select-chev">
            <Icon name="chevronDown" size={13} />
          </Select.Icon>
        </Select.Trigger>
        <Select.Portal>
          <Select.Content
            className="app-select-content stu-select-content"
            position="popper"
            sideOffset={4}
            align="start"
          >
            <Select.Viewport>
              {options.map((f) => (
                <Select.Item key={f.value} value={f.value} className="app-select-item">
                  <Select.ItemIndicator className="app-select-item-indicator">
                    <Icon name="check" size={13} />
                  </Select.ItemIndicator>
                  <Select.ItemText>{f.label}</Select.ItemText>
                </Select.Item>
              ))}
            </Select.Viewport>
          </Select.Content>
        </Select.Portal>
      </Select.Root>
    </div>
  );
}

function normalizeHexOrFallback(value: unknown, fallback: string): string {
  return typeof value === "string" && parseHex(value) ? value : fallback;
}

function copyText(text: string, label: string, onToast: PushToast) {
  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(text).then(
      () => onToast(`${label} copied`, "ok"),
      () => onToast("Clipboard unavailable", "warn"),
    );
  } else {
    onToast("Clipboard unavailable", "warn");
  }
}

export function DnaStudio({
  system,
  onUpdateDna,
  onPreviewDna,
  onStudioFocus,
  previewDarkOverride = false,
  onToast,
}: DnaStudioProps) {
  const slug = system?.slug ?? null;
  const updatedAt = system?.updatedAt ?? null;
  const hasDna = Boolean(system?.dna);

  const [draftDna, setDraftDna] = useState<DesignSystemDna | null>(() =>
    normalizeDnaFast(system),
  );
  const draftRef = useRef<DesignSystemDna | null>(draftDna);
  draftRef.current = draftDna;

  // Baseline snapshot per system slug for one-click Reset.
  const snapshotsRef = useRef<Map<string, DesignSystemDna>>(new Map());
  const colorCommitTimerRef = useRef<number | null>(null);

  const cancelColorCommitTimer = useCallback(() => {
    if (colorCommitTimerRef.current !== null) {
      window.clearTimeout(colorCommitTimerRef.current);
      colorCommitTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => cancelColorCommitTimer();
  }, [cancelColorCommitTimer]);

  // Synchronize local draft only when system slug, updatedAt, or DNA presence changes.
  useEffect(() => {
    cancelColorCommitTimer();
    const next = normalizeDnaFast(system);
    draftRef.current = next;
    setDraftDna(next);
    if (slug && next && !snapshotsRef.current.has(slug)) {
      snapshotsRef.current.set(slug, next);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug, updatedAt, hasDna]);

  if (!system) {
    return (
      <div className="stu-init-card">
        <h3>DNA Studio</h3>
        <p>Select or import a design system to edit its live DNA.</p>
      </div>
    );
  }

  if (!draftDna) {
    return (
      <div className="stu-init-card">
        <h3>Initialize DNA Studio</h3>
        <p>
          This system was imported as raw CSS. Extract a starting DNA seed from its current palette,
          surfaces, and fonts to edit it live at 60fps.
        </p>
        <button
          type="button"
          className="stu-init-btn"
          onClick={() => {
            const seed = extractSeedDnaFromSystem(system) as DesignSystemDna;
            snapshotsRef.current.set(system.slug, seed);
            draftRef.current = seed;
            setDraftDna(seed);
            onUpdateDna(system.slug, seed, { saveNow: true });
            onToast("DNA Studio initialized", "ok");
          }}
        >
          Initialize DNA Studio
        </button>
      </div>
    );
  }

  const traits = draftDna.traits ?? {};
  const seeds = (draftDna.seeds ?? {}) as {
    neutral?: { hue?: number; chroma?: number };
    accent?: string;
    info?: string;
    success?: string;
    warning?: string;
    danger?: string;
  };
  const typography = draftDna.typography ?? {};

  const neutralHue = typeof seeds.neutral?.hue === "number" ? Math.round(seeds.neutral.hue) : 220;
  const neutralChroma = typeof seeds.neutral?.chroma === "number" ? seeds.neutral.chroma : 0.008;
  const accentHex = normalizeHexOrFallback(seeds.accent, "#2563EB");
  const dangerHex = normalizeHexOrFallback(seeds.danger, "#C62828");
  const infoHex = normalizeHexOrFallback(seeds.info, "#1D56B8");
  const successHex = normalizeHexOrFallback(seeds.success, "#1B7A43");
  const warningHex = normalizeHexOrFallback(seeds.warning, "#B56800");

  const onSolid = pickOnSolid(accentHex);
  const accentRatio = contrastRatio(onSolid, accentHex) ?? 0;
  const accentGrade = accentRatio >= 7 ? "AAA" : accentRatio >= 4.5 ? "AA" : "Low";
  const accentDangerDist = angularDistance(hexToOklch(accentHex).H, hexToOklch(dangerHex).H);

  const initialSnapshot = snapshotsRef.current.get(system.slug) ?? null;
  const canReset =
    initialSnapshot !== null && JSON.stringify(draftDna) !== JSON.stringify(initialSnapshot);

  // Functional updater helper that avoids stale closures and routes either to
  // 60fps preview (zero React tree re-render) or full commit.
  const applyDraft = (
    updater: (prev: DesignSystemDna) => DesignSystemDna,
    mode: "preview" | "commit" | "debounced-commit",
    focus?: StudioFocusPayload,
  ) => {
    const base = draftRef.current ?? draftDna;
    const next = updater(base);
    draftRef.current = next;
    setDraftDna((prev) => updater(prev ?? base));
    if (focus) onStudioFocus?.(focus);

    if (mode === "preview") {
      onPreviewDna?.(next);
    } else if (mode === "debounced-commit") {
      onPreviewDna?.(next);
      cancelColorCommitTimer();
      colorCommitTimerRef.current = window.setTimeout(() => {
        colorCommitTimerRef.current = null;
        if (draftRef.current) {
          onUpdateDna(system.slug, draftRef.current, { saveNow: true });
        }
      }, COLOR_DEBOUNCE_MS);
    } else {
      cancelColorCommitTimer();
      onUpdateDna(system.slug, next, { saveNow: true });
    }
  };

  const setTrait = (key: string, val: string) => {
    applyDraft(
      (prev) => ({
        ...prev,
        traits: { ...(prev.traits ?? {}), [key]: val },
      }),
      "commit",
      TRAIT_FOCUS[key],
    );
  };

  const setNeutral = (patch: { hue?: number; chroma?: number }, commitNow: boolean) => {
    applyDraft(
      (prev) => {
        const prevSeeds = (prev.seeds ?? {}) as { neutral?: { hue?: number; chroma?: number } };
        const curHue = typeof prevSeeds.neutral?.hue === "number" ? prevSeeds.neutral.hue : 220;
        const curChroma =
          typeof prevSeeds.neutral?.chroma === "number" ? prevSeeds.neutral.chroma : 0.008;
        return {
          ...prev,
          seeds: {
            ...prevSeeds,
            neutral: {
              hue: patch.hue ?? curHue,
              chroma: patch.chroma ?? curChroma,
            },
          },
        };
      },
      commitNow ? "commit" : "preview",
      {
        zone: "surface",
        label: patch.hue !== undefined ? "Neutral Hue" : "Neutral Chroma",
        tokens: "--bg-canvas · --bg-surface · --border-default",
      },
    );
  };

  const setSeedColor = (
    key: "accent" | "info" | "success" | "warning" | "danger",
    val: string,
    mode: "preview" | "commit" | "debounced-commit",
  ) => {
    const focus: StudioFocusPayload =
      key === "accent"
        ? {
            zone: "cta",
            label: "Accent Seed",
            tokens: "--accent-solid · --btn-primary-bg · --control-checked-bg",
          }
        : {
            zone: "status",
            label: `${key[0].toUpperCase()}${key.slice(1)} Seed`,
            tokens: `--${key}-surface · --${key}-border · --${key}-solid`,
          };
    applyDraft(
      (prev) => ({
        ...prev,
        seeds: {
          ...(prev.seeds ?? {}),
          [key]: val,
        },
      }),
      mode,
      focus,
    );
  };

  const setFont = (role: "heading" | "body" | "mono", val: string) => {
    applyDraft(
      (prev) => ({
        ...prev,
        typography: {
          ...(prev.typography ?? {}),
          [role]: val,
        },
      }),
      "commit",
      {
        zone: "typography",
        label: "Typography",
        tokens: "--font-heading · --font-body · --font-mono",
      },
    );
  };

  const handleReset = () => {
    if (!initialSnapshot) return;
    applyDraft(() => initialSnapshot, "commit", {
      zone: "surface",
      label: "Reset DNA",
      tokens: "--bg-canvas · --accent-solid · --card-shadow",
    });
    onToast("DNA reset to initial snapshot", "ok");
  };

  const ensureFontOption = (
    list: { label: string; value: string }[],
    current: string | undefined,
  ) => {
    if (!current || list.some((f) => f.value === current)) return list;
    const short = current.split(",")[0]?.replace(/['"]/g, "").trim() || "Custom";
    return [{ label: `${short} (current)`, value: current }, ...list];
  };

  const headingOpts = ensureFontOption(HEADING_FONTS, typography.heading);
  const bodyOpts = ensureFontOption(BODY_FONTS, typography.body);
  const monoOpts = ensureFontOption(MONO_FONTS, typography.mono);

  return (
    <div className="stu-root">
      <div className="stu-scroll">
        <section className="stu-section" aria-label="Mode">
          <div className="stu-section-head">
            <h3 className="stu-section-title">Base Mode</h3>
            <button
              type="button"
              className="stu-reset-btn"
              disabled={!canReset}
              onClick={handleReset}
              title="Reset DNA to initial snapshot"
            >
              Reset
            </button>
          </div>
          <div className="stu-seg" role="group" aria-label="Base mode">
            <button
              type="button"
              className="stu-seg-btn"
              aria-pressed={(draftDna.mode ?? "light") === "light"}
              onClick={() =>
                applyDraft((prev) => ({ ...prev, mode: "light" }), "commit", {
                  zone: "surface",
                  label: "Base Mode",
                  tokens: "--bg-canvas · --bg-surface · --fg-default",
                })
              }
            >
              Light
            </button>
            <button
              type="button"
              className="stu-seg-btn"
              aria-pressed={draftDna.mode === "dark"}
              onClick={() =>
                applyDraft((prev) => ({ ...prev, mode: "dark" }), "commit", {
                  zone: "surface",
                  label: "Base Mode",
                  tokens: "--bg-canvas · --bg-surface · --fg-default",
                })
              }
            >
              Dark
            </button>
          </div>
          {(draftDna.mode ?? "light") === "light" && previewDarkOverride && (
            <p className="stu-mode-note" role="status">
              Topbar is previewing .dark override
            </p>
          )}
        </section>

        <section className="stu-section" aria-label="Surface Material">
          <div className="stu-section-head">
            <h3 className="stu-section-title">Surface Material</h3>
          </div>
          <div className="stu-materials" role="group" aria-label="Surface material">
            {SURFACES.map((s) => (
              <button
                key={s.id}
                type="button"
                className="stu-mat-card"
                aria-pressed={traits.surface === s.id}
                onClick={() => setTrait("surface", s.id)}
              >
                <span className={`stu-mat-box ${s.cls}`} aria-hidden="true" />
                <span>{s.label}</span>
              </button>
            ))}
          </div>
        </section>

        <section className="stu-section" aria-label="Structure and Hierarchy">
          <div className="stu-section-head">
            <h3 className="stu-section-title">Structure &amp; Hierarchy</h3>
          </div>
          <SegmentedRow
            label="CTA"
            value={traits.ctaStrategy ?? "accent"}
            options={CTA_OPTIONS}
            onChange={(v) => setTrait("ctaStrategy", v)}
          />
          <SegmentedRow
            label="Nav"
            value={traits.navStyle ?? "surface"}
            options={NAV_OPTIONS}
            onChange={(v) => setTrait("navStyle", v)}
          />
          <SegmentedRow
            label="Corners"
            value={traits.corners ?? "subtle"}
            options={CORNER_OPTIONS}
            onChange={(v) => setTrait("corners", v)}
          />
          <SegmentedRow
            label="Density"
            value={traits.density ?? "comfortable"}
            options={DENSITY_OPTIONS}
            onChange={(v) => setTrait("density", v)}
          />
          <SegmentedRow
            label="Motion"
            value={traits.motion ?? "crisp"}
            options={MOTION_OPTIONS}
            onChange={(v) => setTrait("motion", v)}
          />
          <SegmentedRow
            label="Labels"
            value={traits.labelStyle ?? "plain"}
            options={LABEL_OPTIONS}
            onChange={(v) => setTrait("labelStyle", v)}
          />
        </section>

        <section className="stu-section" aria-label="Color Seeds">
          <div className="stu-section-head">
            <h3 className="stu-section-title">Color Seeds (OKLCH)</h3>
          </div>

          <div className="stu-field">
            <div className="stu-field-label">
              <span>Neutral Hue</span>
              <span className="stu-field-val">{neutralHue}°</span>
            </div>
            <Slider.Root
              className="stu-slider-root"
              min={0}
              max={360}
              step={1}
              value={[neutralHue]}
              aria-label="Neutral Hue"
              onValueChange={([h]) => setNeutral({ hue: h }, false)}
              onValueCommit={([h]) => setNeutral({ hue: h }, true)}
            >
              <Slider.Track className="stu-slider-track stu-slider-track--hue">
                <Slider.Range className="stu-slider-range" style={{ background: "transparent" }} />
              </Slider.Track>
              <Slider.Thumb className="stu-slider-thumb" />
            </Slider.Root>
            <div className="stu-chips">
              {HUE_CHIPS.map((c) => (
                <button
                  key={c.hue}
                  type="button"
                  className="stu-chip"
                  aria-pressed={Math.abs(neutralHue - c.hue) <= 3}
                  onClick={() => setNeutral({ hue: c.hue }, true)}
                >
                  {c.label}
                </button>
              ))}
            </div>
          </div>

          <div className="stu-field">
            <div className="stu-field-label">
              <span>Neutral Chroma</span>
              <span className="stu-field-val">{neutralChroma.toFixed(3)}</span>
            </div>
            <Slider.Root
              className="stu-slider-root"
              min={0}
              max={0.025}
              step={0.001}
              value={[neutralChroma]}
              aria-label="Neutral Chroma"
              onValueChange={([c]) => setNeutral({ chroma: Number(c.toFixed(3)) }, false)}
              onValueCommit={([c]) => setNeutral({ chroma: Number(c.toFixed(3)) }, true)}
            >
              <Slider.Track className="stu-slider-track">
                <Slider.Range className="stu-slider-range" />
              </Slider.Track>
              <Slider.Thumb className="stu-slider-thumb" />
            </Slider.Root>
          </div>

          <div className="stu-field">
            <span className="stu-field-label">Accent</span>
            <div className="stu-color-row">
              <input
                type="color"
                className="stu-color-swatch"
                aria-label="Accent color picker"
                value={accentHex}
                onChange={(e) =>
                  setSeedColor("accent", e.target.value.toUpperCase(), "debounced-commit")
                }
                onBlur={(e) => setSeedColor("accent", e.target.value.toUpperCase(), "commit")}
              />
              <input
                type="text"
                className="stu-hex-input"
                aria-label="Accent hex"
                value={typeof seeds.accent === "string" ? seeds.accent : accentHex}
                spellCheck={false}
                onChange={(e) => {
                  const val = e.target.value.trim();
                  if (parseHex(val)) setSeedColor("accent", val, "commit");
                }}
              />
              <span
                className={`stu-contrast-badge ${
                  accentRatio >= 4.5 ? "stu-contrast-badge--ok" : "stu-contrast-badge--warn"
                }`}
                title={`on-solid (${onSolid}) contrast ratio`}
              >
                {accentRatio.toFixed(1)}:1 {accentGrade}
              </span>
            </div>
          </div>

          <details className="stu-details">
            <summary>Status Seeds</summary>
            <div className="stu-status-grid">
              {(
                [
                  ["info", "Info", infoHex],
                  ["success", "Success", successHex],
                  ["warning", "Warning", warningHex],
                  ["danger", "Danger", dangerHex],
                ] as const
              ).map(([key, label, hex]) => (
                <div key={key} className="stu-status-row">
                  <span className="stu-status-label">{label}</span>
                  <input
                    type="color"
                    className="stu-color-swatch"
                    aria-label={`${label} color picker`}
                    value={hex}
                    onChange={(e) =>
                      setSeedColor(key, e.target.value.toUpperCase(), "debounced-commit")
                    }
                    onBlur={(e) => setSeedColor(key, e.target.value.toUpperCase(), "commit")}
                  />
                  <input
                    type="text"
                    className="stu-hex-input"
                    aria-label={`${label} hex`}
                    value={hex}
                    spellCheck={false}
                    onChange={(e) => {
                      const val = e.target.value.trim();
                      if (parseHex(val)) setSeedColor(key, val, "commit");
                    }}
                  />
                </div>
              ))}
            </div>
            {accentDangerDist < 22 && (
              <p className="stu-warn-note" role="status">
                Accent &amp; Danger hues are {Math.round(accentDangerDist)}° apart (&lt; 22°). Separate
                them so CTAs do not collide with destructive actions.
              </p>
            )}
          </details>
        </section>

        <section className="stu-section" aria-label="Typography">
          <div className="stu-section-head">
            <h3 className="stu-section-title">Typography</h3>
          </div>
          <FontSelectField
            label="Heading"
            ariaLabel="Heading font"
            value={typography.heading ?? headingOpts[0].value}
            options={headingOpts}
            onChange={(v) => setFont("heading", v)}
          />
          <FontSelectField
            label="Body"
            ariaLabel="Body font"
            value={typography.body ?? bodyOpts[0].value}
            options={bodyOpts}
            onChange={(v) => setFont("body", v)}
          />
          <FontSelectField
            label="Mono"
            ariaLabel="Mono font"
            value={typography.mono ?? monoOpts[0].value}
            options={monoOpts}
            onChange={(v) => setFont("mono", v)}
          />
        </section>
      </div>

      <footer className="stu-footer">
        <button
          type="button"
          className="stu-foot-btn"
          onClick={() => copyText(systemToCss(system), "CSS", onToast)}
        >
          Copy CSS
        </button>
        <button
          type="button"
          className="stu-foot-btn"
          onClick={() => copyText(JSON.stringify(draftDna, null, 2), "DNA JSON", onToast)}
        >
          Copy DNA
        </button>
        <button
          type="button"
          className="stu-foot-btn"
          onClick={() => copyText(buildAiPrompt(), "AI Prompt", onToast)}
        >
          AI Prompt
        </button>
      </footer>
    </div>
  );
}
