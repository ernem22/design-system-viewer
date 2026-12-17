import { useEffect, useMemo, useState } from "react";
import * as VisuallyHidden from "@radix-ui/react-visually-hidden";
import { RefBadge } from "./rows.tsx";
import { TokenEditForm } from "./InlineEditor.tsx";
import "./InlineEditor.css";
import { isRef } from "./tokenUtils.ts";
import type { TokensViewModel } from "./useTokensView.ts";
import { CONTRAST_SECTION_ID, useContrastRows } from "./useContrastRows.ts";
import { categorize } from "../../../src/core/taxonomy.js";
import {
  contrastRatio,
  parseColorToSrgb,
  resolveTokenMap,
} from "../../../src/core/compiler.js";
import type { DesignSystem, DesignSystemDna } from "../systems/store.ts";
import { DnaStudio, type StudioFocusPayload } from "../studio/DnaStudio.tsx";
import "./TokensProps.css";

const EMPTY_VALUES = new Map<string, string>();

function scrollMainTo(el: HTMLElement | null): boolean {
  if (!el) return false;
  const scroller = document.querySelector<HTMLElement>(".app-main");
  if (!scroller) return false;
  const margin = Number.parseFloat(getComputedStyle(el).scrollMarginTop) || 0;
  const top =
    el.getBoundingClientRect().top -
    scroller.getBoundingClientRect().top +
    scroller.scrollTop -
    margin;
  scroller.scrollTo({ top });
  return true;
}

const scrollToContrast = (): boolean =>
  scrollMainTo(document.getElementById(CONTRAST_SECTION_ID));

const scrollToWarnings = (): boolean =>
  scrollMainTo(document.querySelector<HTMLElement>(".tok-warns"));

const isFamilyToken = (bare: string): boolean =>
  bare.includes("font-family") ||
  bare.includes("typeface") ||
  bare.includes("font-stack") ||
  /(^|-)font-(sans|serif|mono|body|heading|display|ui)$/.test(bare);

const firstFamily = (value: string): string =>
  value
    .split(",")[0]
    ?.trim()
    .replace(/^["']+|["']+$/g, "")
    .trim() ?? "";

const isColorLike = (value: string): boolean =>
  /^(#|rgb|hsl|oklch|color\(|color-mix)/i.test(value.trim());

const COMPONENT_PREFIXES = [
  "--btn-",
  "--card-",
  "--input-",
  "--control-",
  "--nav-",
  "--tabs-",
  "--dialog-",
  "--popover-",
  "--tooltip-",
  "--badge-",
  "--table-",
];

function tokenTier(name: string): { label: string; kind: "raw" | "semantic" | "component" } {
  if (name.startsWith("--raw-")) return { label: "Tier 1 Raw", kind: "raw" };
  if (COMPONENT_PREFIXES.some((p) => name.startsWith(p))) {
    return { label: "Tier 3 Component", kind: "component" };
  }
  return { label: "Tier 2 Semantic", kind: "semantic" };
}

function TokenHeroPreview({
  name,
  resolved,
  resolvedMap,
}: {
  name: string;
  resolved: string;
  resolvedMap: Map<string, string>;
}) {
  const bare = name.replace(/^--/, "");
  const trimmed = resolved.trim();
  if (!trimmed) return null;

  if (isColorLike(trimmed)) {
    const parseable = parseColorToSrgb(trimmed) !== null;
    const canvasHex = resolvedMap.get("--bg-canvas") ?? "#FFFFFF";
    const surfaceHex = resolvedMap.get("--bg-surface") ?? "#111214";
    const vsCanvas = parseable ? (contrastRatio(trimmed, canvasHex) as number | null) : null;
    const vsSurface = parseable ? (contrastRatio(trimmed, surfaceHex) as number | null) : null;
    const vsWhite = parseable ? (contrastRatio(trimmed, "#FFFFFF") as number | null) : null;
    const vsBlack = parseable ? (contrastRatio(trimmed, "#111214") as number | null) : null;

    const badges: { label: string; ratio: number }[] = [];
    if (vsCanvas != null) badges.push({ label: "vs Canvas", ratio: vsCanvas });
    if (vsSurface != null && surfaceHex !== canvasHex) {
      badges.push({ label: "vs Surface", ratio: vsSurface });
    }
    if (badges.length === 0) {
      if (vsWhite != null) badges.push({ label: "vs White", ratio: vsWhite });
      if (vsBlack != null) badges.push({ label: "vs Black", ratio: vsBlack });
    }

    return (
      <div className="tok-hero-preview">
        <div className="tok-hero-swatch">
          <div className="tok-hero-swatch-fill" style={{ background: trimmed }} />
          <span className="tok-hero-swatch-val">{trimmed}</span>
        </div>
        {badges.length > 0 && (
          <div className="tok-hero-badges">
            {badges.map((b) => (
              <span
                key={b.label}
                className={`tok-hero-badge${b.ratio >= 4.5 ? " is-pass" : ""}`}
              >
                {b.label} <b>{b.ratio.toFixed(1)}:1</b> {b.ratio >= 7 ? "AAA" : b.ratio >= 4.5 ? "AA" : "Low"}
              </span>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (bare.includes("radius")) {
    return (
      <div className="tok-hero-preview tok-hero-center">
        <div className="tok-hero-radius-box" style={{ borderRadius: trimmed }} />
      </div>
    );
  }

  if (bare.includes("shadow")) {
    return (
      <div className="tok-hero-preview tok-hero-center">
        <div className="tok-hero-shadow-card" style={{ boxShadow: trimmed }} />
      </div>
    );
  }

  if (bare.includes("font") || bare.startsWith("text-") || bare.includes("heading") || bare.includes("label")) {
    const isSize = bare.startsWith("text-");
    const isFont = bare.includes("font");
    return (
      <div className="tok-hero-preview tok-hero-center">
        <span
          className="tok-hero-type"
          style={{
            ...(isFont ? { fontFamily: trimmed } : {}),
            ...(isSize ? { fontSize: trimmed } : {}),
          }}
        >
          Aa Bb 0123
        </span>
      </div>
    );
  }

  if (
    bare.includes("space") ||
    bare.includes("control-h") ||
    bare.includes("control-px") ||
    bare.includes("height") ||
    /^-?\d+(\.\d+)?(px|rem|em)$/.test(trimmed)
  ) {
    return (
      <div className="tok-hero-preview tok-hero-length">
        <div className="tok-hero-bar-track">
          <div className="tok-hero-bar" style={{ width: trimmed }} />
        </div>
        <span className="tok-hero-bar-label">{trimmed}</span>
      </div>
    );
  }

  return null;
}

export function TokensProps({
  view,
  onPatch,
  system,
  active = true,
  onUpdateDna,
  onPreviewDna,
  onStudioFocus,
  previewDarkOverride = false,
  onOpenExport,
}: {
  view: TokensViewModel;
  onPatch: (name: string, value: string) => void;
  system?: DesignSystem | null;
  active?: boolean;
  onUpdateDna?: (slug: string, nextDna: DesignSystemDna, opts?: { saveNow?: boolean }) => void;
  onPreviewDna?: (nextDna: DesignSystemDna) => void;
  onStudioFocus?: (focus: StudioFocusPayload) => void;
  previewDarkOverride?: boolean;
  onOpenExport?: () => void;
}) {
  const { cov, selected, selectedMissing, warnings, tokens, valueMap, copyToken, pushToast } =
    view;
  const [panelMode, setPanelMode] = useState<"inspector" | "studio">("inspector");
  const [editing, setEditing] = useState(false);
  const selectedName = selected?.name ?? null;
  useEffect(() => {
    setEditing(false);
    if (selectedName) setPanelMode("inspector");
  }, [selectedName]);

  const saveToken = (name: string, value: string) => {
    try {
      onPatch(name, value);
      pushToast(`${name} updated`, "ok");
    } catch (e) {
      pushToast(`Save failed: ${e instanceof Error ? e.message : String(e)}`, "err");
    }
  };

  const complete = cov.expected > 0 && cov.missing === 0;
  const pct = complete
    ? 100
    : cov.expected > 0
      ? Math.min(99, Math.floor((cov.present / cov.expected) * 100))
      : 0;
  const tone = pct >= 80 ? "ok" : pct >= 50 ? "warn" : "bad";

  const values = valueMap ?? EMPTY_VALUES;
  const resolvedMap = useMemo(
    () => resolveTokenMap(values) as Map<string, string>,
    [values],
  );
  const { rows: contrastRows, pairs: contrastPairs } = useContrastRows(values, active);
  const contrastPass = useMemo(
    () => contrastRows.filter((r) => r.tone === "yes").length,
    [contrastRows],
  );
  const families = useMemo(() => {
    const seen: string[] = [];
    for (const [name, value] of values) {
      if (!isFamilyToken(name.replace(/^--/, ""))) continue;
      if (isRef(value)) continue;
      const first = firstFamily(value);
      if (first && !seen.includes(first)) seen.push(first);
    }
    return seen;
  }, [values]);
  const kindsText = useMemo(() => {
    const counts = { color: 0, type: 0, length: 0, shadow: 0, motion: 0, component: 0, other: 0 };
    for (const group of categorize(tokens ?? []) as { kind: string; tokens: unknown[] }[]) {
      if (group.kind === "color") counts.color += group.tokens.length;
      else if (group.kind === "type") counts.type += group.tokens.length;
      else if (group.kind === "length") counts.length += group.tokens.length;
      else if (group.kind === "shadow") counts.shadow += group.tokens.length;
      else if (group.kind === "motion") counts.motion += group.tokens.length;
      else if (group.kind === "component") counts.component += group.tokens.length;
      else counts.other += group.tokens.length;
    }
    return (
      `${counts.color} color · ${counts.type} type · ` +
      `${counts.length} size & spacing · ${counts.shadow} shadow · ` +
      `${counts.motion} motion · ${counts.component} components · ${counts.other} other`
    );
  }, [tokens]);

  const healthRows = (
    <div className="tok-health">
      <div className="tok-metric-strip">
        <div className="tok-metric-card">
          <span className="tok-metric-label">Coverage</span>
          <strong className={`tok-metric-val tok-metric-${tone}`}>{pct}%</strong>
        </div>

        <div className="tok-health-row tok-metric-card">
          <button
            type="button"
            className="tok-metric-btn"
            onClick={scrollToContrast}
            title={`${contrastPass} of ${contrastPairs.length} pairs pass AA`}
          >
            <span className="tok-metric-label">AA</span>
            <strong className="tok-metric-val">
              {contrastPass}/{contrastPairs.length}
            </strong>
            <VisuallyHidden.Root>
              Contrast {contrastPass} of {contrastPairs.length} pairs pass AA
            </VisuallyHidden.Root>
          </button>
        </div>

        <div className="tok-health-row tok-metric-card">
          {warnings.length > 0 ? (
            <button
              type="button"
              className="tok-metric-btn"
              onClick={scrollToWarnings}
              title={`${warnings.length} value ${warnings.length === 1 ? "warning" : "warnings"}`}
            >
              <span className="tok-metric-label">Warnings</span>
              <strong className="tok-metric-val tok-metric-warn">{warnings.length}</strong>
              <VisuallyHidden.Root>Value warnings</VisuallyHidden.Root>
            </button>
          ) : (
            <div className="tok-metric-static">
              <span className="tok-metric-label">Warnings</span>
              <strong className="tok-metric-val">0</strong>
              <VisuallyHidden.Root>Value warnings None</VisuallyHidden.Root>
            </div>
          )}
        </div>
      </div>

      <div className="tok-health-details">
        <div className="tok-health-row">
          <span className="tok-health-label">Fonts</span>
          <span className="tok-health-value">
            {families.length > 0 ? families.join(" · ") : "—"}
          </span>
        </div>
        <div className="tok-health-row">
          <span className="tok-health-label">Tokens by kind</span>
          <span className="tok-health-value">{kindsText}</span>
        </div>
      </div>
    </div>
  );

  const selectedResolved = selected ? (resolvedMap.get(selected.name) ?? selected.value) : "";
  const selectedTier = selected ? tokenTier(selected.name) : null;

  const inspectorContent = (
    <div className="tok-props">
      <div className="tok-props-block">
        <h3>Coverage</h3>
        <div className="tok-cov">
          <span className={`tok-cov-ring tok-cov-${tone}${pct >= 100 ? " tok-cov-3dig" : ""}`} role="img" aria-label={`${pct}% of schema tokens present`}>
            <svg viewBox="0 0 36 36" aria-hidden="true">
              <circle className="tok-rr-track" cx="18" cy="18" r="15.5" pathLength={100} />
              <circle
                className="tok-rr-val"
                cx="18"
                cy="18"
                r="15.5"
                pathLength={100}
                strokeDasharray={`${pct} 100`}
                transform="rotate(-90 18 18)"
              />
            </svg>
            <b>
              {pct}
              <i>%</i>
            </b>
          </span>
          <span className="tok-cov-text">
            <b>
              {cov.present}/{cov.expected}
            </b>{" "}
            tokens · <b className={cov.missing ? "tok-miss" : "tok-zero"}>{cov.missing}</b> missing ·{" "}
            <b className={cov.extraCount ? "tok-extra" : "tok-zero"}>{cov.extraCount}</b> extra
          </span>
        </div>
      </div>

      {!selected && (
        <div className="tok-props-block">
          <h3>Health</h3>
          {healthRows}
        </div>
      )}

      <div className="tok-props-block">
        <h3>Token</h3>
        {selected ? (
          <div className="tok-inspector">
            {!selectedMissing && (
              <TokenHeroPreview
                name={selected.name}
                resolved={selectedResolved}
                resolvedMap={resolvedMap}
              />
            )}

            {selectedMissing ? (
              <>
                <code className="tok-inspector-name">{selected.name}</code>
                <p className="tok-inspector-meta">Not set — this schema token has no value yet.</p>
                <TokenEditForm
                  key={`add:${selected.name}`}
                  token={selected}
                  mode="add"
                  onSave={saveToken}
                />
              </>
            ) : editing ? (
              <>
                <code className="tok-inspector-name">{selected.name}</code>
                <TokenEditForm
                  key={`edit:${selected.name}`}
                  token={selected}
                  autoFocus
                  onSave={saveToken}
                  onCancel={() => setEditing(false)}
                />
                <div className="tok-inspector-actions">
                  <button className="tok-btn" onClick={() => copyToken(selected)}>
                    Copy declaration
                  </button>
                </div>
              </>
            ) : (
              <>
                <dl className="tok-spec-grid">
                  <dt>Name</dt>
                  <dd>
                    <code className="tok-inspector-name">{selected.name}</code>
                  </dd>
                  <dt>Authored</dt>
                  <dd>
                    <code className="tok-inspector-value">{selected.value}</code>
                    {isRef(selected.value) && <RefBadge value={selected.value} />}
                  </dd>
                  {selectedResolved && selectedResolved !== selected.value && (
                    <>
                      <dt>Resolved</dt>
                      <dd>
                        <code className="tok-inspector-value">{selectedResolved}</code>
                      </dd>
                    </>
                  )}
                  {selectedTier && (
                    <>
                      <dt>Tier</dt>
                      <dd>
                        <span className={`tok-tier-badge tok-tier-badge--${selectedTier.kind}`}>
                          {selectedTier.label}
                        </span>
                      </dd>
                    </>
                  )}
                </dl>
                <div className="tok-inspector-actions tok-inspector-actions--split">
                  <button className="tok-btn" onClick={() => copyToken(selected)}>
                    Copy declaration
                  </button>
                  <button className="tok-btn tok-btn-primary" onClick={() => setEditing(true)}>
                    Edit
                  </button>
                </div>
              </>
            )}
          </div>
        ) : (
          <p className="tok-props-empty">Click a token in the gallery or schema to inspect it here.</p>
        )}
      </div>

      {selected && (
        <details className="tok-health-fold">
          <summary>Health</summary>
          {healthRows}
        </details>
      )}

      {warnings.length > 0 && (
        <div className="tok-props-block">
          <h3>Value warnings · {warnings.length}</h3>
          <ul className="tok-warn-list">
            {warnings.slice(0, 8).map((w) => (
              <li key={w.name} title={w.msg}>
                <code>{w.name}</code>
              </li>
            ))}
          </ul>
          {warnings.length > 8 && <p className="tok-props-empty">+{warnings.length - 8} more in the gallery</p>}
        </div>
      )}
    </div>
  );

  if (!onUpdateDna) return inspectorContent;

  return (
    <div className="stu-shell">
      <div className="stu-panel-bar" role="group" aria-label="Properties panel mode">
        <button
          type="button"
          className="stu-panel-tab"
          aria-pressed={panelMode === "inspector"}
          onClick={() => setPanelMode("inspector")}
        >
          Inspector
        </button>
        <button
          type="button"
          className="stu-panel-tab"
          aria-pressed={panelMode === "studio"}
          onClick={() => setPanelMode("studio")}
        >
          Studio
        </button>
      </div>
      <div className="stu-panel-body">
        {panelMode === "studio" ? (
          <DnaStudio
            system={system ?? null}
            onUpdateDna={onUpdateDna}
            onPreviewDna={onPreviewDna}
            onStudioFocus={onStudioFocus}
            previewDarkOverride={previewDarkOverride}
            onToast={pushToast}
            onOpenExport={onOpenExport}
          />
        ) : (
          inspectorContent
        )}
      </div>
    </div>
  );
}
