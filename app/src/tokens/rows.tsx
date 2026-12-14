import { memo, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import type { Token } from "../systems/store.ts";
import { contrastRatio } from "../../../src/core/contrast.js";
import { isRef } from "./tokenUtils.ts";
import "./rows.css";

export function RefBadge({ value }: { value: string }) {
  if (!isRef(value)) return null;
  return (
    <span className="tok-ref" title="references another token" role="img" aria-label="references another token">
      →ref
    </span>
  );
}

export interface RowCallbacks {
  selectedName: string | null;
  onPick: (token: Token) => void;
}

export interface RendererProps extends RowCallbacks {
  tokens: Token[];
  /** Accessible name for this group's listbox (the group heading label). */
  label?: string;
}

const varOf = (name: string) => `var(${name})`;

/**
 * Keyboard activator for pickable rows and swatches: Enter or Space picks
 * the token. Events from interactive children keep their native behaviour.
 */
function pickKeyDown(e: React.KeyboardEvent, onPick: () => void): void {
  if (e.key !== "Enter" && e.key !== " ") return;
  const target = e.target as HTMLElement | null;
  if (target && target.closest("button, input, select, textarea, a")) return;
  e.preventDefault();
  onPick();
}

/**
 * The one token row. Name, value and demo sit in fixed grid columns so they
 * line up between every group; the optional `demo` is the only thing that
 * varies by kind — flat groups (no visual preview) pass nothing and keep
 * the same columns, instead of a second table renderer. Click (or a
 * double-click) selects the token for the right-rail inspector; the gallery
 * never edits in place.
 */
export const TokenRow = memo(function TokenRow({
  token,
  demo,
  selectedName,
  onPick,
}: { token: Token; demo?: React.ReactNode } & Pick<
  RowCallbacks,
  "selectedName" | "onPick"
>) {
  return (
    <div
      className="tok-row"
      data-token={token.name}
      role="option"
      aria-selected={token.name === selectedName}
      tabIndex={0}
      title="click to inspect in the sidebar"
      onClick={() => onPick(token)}
      onDoubleClick={() => onPick(token)}
      onKeyDown={(e) => pickKeyDown(e, () => onPick(token))}
    >
      <b className="tok-row-name">{token.name}</b>
      <span className="tok-row-value">
        {token.value}
        <RefBadge value={token.value} />
      </span>
      <div className="tok-row-demo">{demo}</div>
    </div>
  );
});

/** Row list for the one row component; `render` supplies the kind's demo. */
const TokenRows = memo(function TokenRows(props: RendererProps & { render?: (t: Token) => React.ReactNode }) {
  const { tokens, render, selectedName, onPick, label } = props;
  return (
    // Rows stay Tab-reachable (issue #221): deliberate — no roving focus here.
    <div className="tok-rows" role="listbox" aria-label={label ?? "Tokens"}>
      {tokens.map((t) => (
        <TokenRow
          key={t.name}
          token={t}
          demo={render?.(t)}
          selectedName={selectedName}
          onPick={onPick}
        />
      ))}
    </div>
  );
});

/** Swatch grid for color kinds (old colorGrid). Click selects for the
    inspector; it never copies or edits in place. */
export const ColorGrid = memo(function ColorGrid(props: RendererProps) {
  const { tokens, selectedName, onPick, label } = props;
  return (
    <div className="tok-swatches" role="listbox" aria-label={label ?? "Tokens"}>
      {tokens.map((t) => (
        <div
          key={t.name}
          className="tok-swatch"
          data-token={t.name}
          role="option"
          aria-selected={t.name === selectedName}
          tabIndex={0}
          title="click to inspect in the sidebar"
          onClick={() => onPick(t)}
          onDoubleClick={() => onPick(t)}
          onKeyDown={(e) => pickKeyDown(e, () => onPick(t))}
        >
          <div className="tok-chip" style={{ "--val": varOf(t.name) } as CSSProperties} />
          <div className="tok-swatch-name">
            {t.name}
            <RefBadge value={t.value} />
          </div>
          <div className="tok-swatch-value">{t.value}</div>
        </div>
      ))}
    </div>
  );
});

export const BarRow = memo(function BarRow(props: RendererProps) {
  return <TokenRows {...props} render={(t) => <div className="tok-bar" style={{ width: varOf(t.name) }} />} />;
});

/** One numeric step of a color scale: `--raw-accent-9` is step 9 of the
    `--raw-accent` ramp. */
export interface ScaleStep {
  token: Token;
  step: number;
}

const STEP_SUFFIX = /^(.*)-(\d+)$/;

/**
 * A color group counts as a scale when 3+ of its tokens end in a numeric step
 * and share the same prefix (issue #308). Returns those steps ordered by step
 * number ascending, or null when the group is not a scale. When several
 * prefixes qualify, the largest wins; tokens outside it render as swatches.
 */
function scaleSteps(tokens: Token[]): ScaleStep[] | null {
  const byPrefix = new Map<string, ScaleStep[]>();
  for (const token of tokens) {
    const m = token.name.match(STEP_SUFFIX);
    if (!m) continue;
    const [, prefix, raw] = m;
    const list = byPrefix.get(prefix) ?? [];
    list.push({ token, step: Number(raw) });
    byPrefix.set(prefix, list);
  }
  let best: ScaleStep[] | null = null;
  for (const list of byPrefix.values()) {
    if (list.length >= 3 && (!best || list.length > best.length)) best = list;
  }
  if (!best) return null;
  return [...best].sort((a, b) => a.step - b.step);
}

/** Empty-scale sentinel: useMemo returns this stable reference instead of a
    fresh `[]` so downstream memo/effect deps never churn. */
const NO_RAMP: ScaleStep[] = [];

/**
 * Color-group dispatch (issue #308): scales render as one continuous ramp,
 * every other color group keeps the swatch grid.
 */
export const ColorGroup = memo(function ColorGroup(props: RendererProps) {
  const steps = useMemo(() => scaleSteps(props.tokens), [props.tokens]);
  if (!steps) return <ColorGrid {...props} />;
  return <ColorRamp {...props} />;
});

/** One-decimal ratio text, pinned to en-US like ContrastSection's formatter
    so the rendered ratio is stable on every machine. */
const rampRatioFormat = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

/**
 * Continuous ramp for a color scale (issue #308): one gapless strip of
 * equal-width cells in step order, each showing its step, its value and its
 * WCAG ratio against --color-bg. Ratios resolve through a hidden probe plus
 * getComputedStyle — never by re-parsing raw strings — so var() references
 * resolve exactly as the browser renders them (the ContrastSection pattern).
 * Picking matches the swatch: click selects for the inspector. Tokens outside
 * the scale (if any) keep the swatch grid below the strip.
 */
export const ColorRamp = memo(function ColorRamp(props: RendererProps) {
  const { tokens, selectedName, onPick, label } = props;
  const ramp = useMemo(() => scaleSteps(tokens) ?? NO_RAMP, [tokens]);
  const inRamp = useMemo(() => new Set(ramp.map((s) => s.token.name)), [ramp]);
  const rest = useMemo(() => tokens.filter((t) => !inRamp.has(t.name)), [tokens, inRamp]);

  const stripRef = useRef<HTMLDivElement>(null);
  const appliedRef = useRef<string[]>([]);
  const [ratios, setRatios] = useState<Record<string, number | null>>({});

  useEffect(() => {
    const node = stripRef.current;
    if (!node || ramp.length === 0) return;
    // Carry this group's values onto the strip so var() resolves in isolation
    // (stale props from a previous group would silently skew ratios).
    const names = new Set(tokens.map((t) => t.name));
    for (const n of appliedRef.current) if (!names.has(n)) node.style.removeProperty(n);
    for (const t of tokens) node.style.setProperty(t.name, t.value);
    appliedRef.current = [...names];

    const probe = document.createElement("span");
    probe.setAttribute("aria-hidden", "true");
    probe.style.cssText =
      "position:fixed;left:-9999px;top:0;width:1px;height:1px;overflow:hidden";
    node.appendChild(probe);
    const cs = getComputedStyle(probe);
    const next: Record<string, number | null> = {};
    for (const { token } of ramp) {
      probe.style.color = `var(${token.name})`;
      probe.style.backgroundColor = "var(--bg-canvas)";
      next[token.name] = contrastRatio(cs.color, cs.backgroundColor) as number | null;
    }
    probe.remove();
    setRatios(next);
  }, [tokens, ramp]);

  return (
    <div className="tok-scale">
      <div className="tok-ramp-scroll">
        <div ref={stripRef} className="tok-ramp" role="listbox" aria-label={label ?? "Tokens"}>
          {ramp.map(({ token, step }) => {
            const ratio = ratios[token.name];
            const text = ratio == null ? "—" : rampRatioFormat.format(ratio);
            const pass = ratio != null && ratio >= 4.5;
            return (
              <div
                key={token.name}
                className="tok-ramp-cell"
                data-token={token.name}
                role="option"
                aria-selected={token.name === selectedName}
                tabIndex={0}
                title="click to inspect in the sidebar"
                onClick={() => onPick(token)}
                onDoubleClick={() => onPick(token)}
                onKeyDown={(e) => pickKeyDown(e, () => onPick(token))}
              >
                <div
                  className="tok-ramp-chip"
                  style={{ "--val": varOf(token.name) } as CSSProperties}
                  aria-hidden="true"
                />
                <div className="tok-ramp-meta">
                  <div className="tok-ramp-step">{step}</div>
                  <div className="tok-ramp-value" title={token.value}>
                    {token.value}
                  </div>
                  <div
                    className="tok-ramp-ratio"
                    data-pass={pass ? "true" : "false"}
                    title={`contrast against --color-bg: ${text}`}
                  >
                    {text}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
      {rest.length > 0 && (
        <ColorGrid tokens={rest} label={label} selectedName={selectedName} onPick={onPick} />
      )}
    </div>
  );
});

export const RadiusRow = memo(function RadiusRow(props: RendererProps) {
  return <TokenRows {...props} render={(t) => <div className="tok-radiusbox" style={{ borderRadius: varOf(t.name) }} />} />;
});

export const ShadowRow = memo(function ShadowRow(props: RendererProps) {
  const { tokens, selectedName, onPick, label } = props;
  // One toggle for the whole group (issue #310): every row's stage shares
  // this state, so xs/md/2xl can be compared on the same ground. The inverse
  // option drops every stage onto --color-surface-inverse (a dark ground in
  // the light theme), which is what actually makes a light shadow readable.
  const [stage, setStage] = useState<"page" | "inverse">("page");
  return (
    <div className="tok-shadowgroup">
      <div className="tok-shadowtoggle" role="group" aria-label="Shadow stage background">
        <span className="tok-shadowcaption">Shadow ground</span>
        <button type="button" aria-pressed={stage === "page"} onClick={() => setStage("page")}>
          Page
        </button>
        <button type="button" aria-pressed={stage === "inverse"} onClick={() => setStage("inverse")}>
          Inverse
        </button>
      </div>
      <TokenRows
        tokens={tokens}
        label={label}
        selectedName={selectedName}
        onPick={onPick}
        render={(t) => (
          <div className="tok-shadowstage" data-stage={stage}>
            <div className="tok-shadowcard" style={{ boxShadow: varOf(t.name) }} />
          </div>
        )}
      />
    </div>
  );
});

export const MotionRow = memo(function MotionRow(props: RendererProps) {
  return (
    <TokenRows {...props} render={(t) => <div className="tok-motionbox" style={{ transitionDuration: varOf(t.name) }} />} />
  );
});

export const EasingRow = memo(function EasingRow(props: RendererProps) {
  return (
    <TokenRows
      {...props}
      render={(t) => (
        <div
          className="tok-motionbox"
          style={{ transitionTimingFunction: varOf(t.name), transitionDuration: "420ms" }}
        />
      )}
    />
  );
});

export const OpacityRow = memo(function OpacityRow(props: RendererProps) {
  return (
    <TokenRows
      {...props}
      render={(t) => (
        // Checkerboard ground (issue #310) so partial transparency reads
        // against something other than a flat fill; the square itself keeps
        // the accent ground so the existing opacity contract holds.
        <div className="tok-opacitystage">
          <div className="tok-shadowbox" style={{ opacity: varOf(t.name), background: "var(--accent-solid)" }} />
        </div>
      )}
    />
  );
});

/** Full specimen sentence; large sizes fall back to SHORT_SPECIMEN (issue #309). */
const FULL_SPECIMEN = "Aa Bb Cc — sample text 0123";
const SHORT_SPECIMEN = "Ag";

/**
 * One font-size row (issue #309): the value cell stacks the raw value (kept
 * whole as `title`, since the column truncates clamp()/vw values) over the
 * resolved px size, and the demo cell holds the measured specimen. Click
 * selects for the inspector — the same contract as TokenRow, which cannot
 * carry this row because only its demo slot varies and here the value cell
 * varies too.
 */
const TypeTokenRow = memo(function TypeTokenRow({
  token,
  selectedName,
  onPick,
}: {
  token: Token;
  selectedName: string | null;
  onPick: (token: Token) => void;
}) {
  const specimenRef = useRef<HTMLDivElement>(null);
  // Hidden sizer that always holds the full sentence at the token's size, so
  // the overflow decision never reads the visible (possibly already short)
  // text back — measuring the short "Ag" is what flipped the fallback back
  // and looped renders on large sizes.
  const fullRef = useRef<HTMLDivElement>(null);
  // Short glyph pair while the sentence overflows; null resolved size while
  // getComputedStyle reports nothing (never in a real browser).
  const [short, setShort] = useState(false);
  const [resolved, setResolved] = useState<string | null>(null);

  // Pick the specimen by measuring the full sentence, not the current text:
  // the sentence stays while it fits, "Ag" takes over once the full width
  // exceeds the column. The fallback is one way stable — "Ag" fitting can
  // never flip it back, only a genuinely fitting sentence (or a new token).
  // The resolved px size reads getComputedStyle(specimen).fontSize so
  // clamp()/vw values show the number a designer needs. Both recompute on
  // window resize, throttled with rAF.
  useEffect(() => {
    const specimen = specimenRef.current;
    const full = fullRef.current;
    if (!specimen || !full) return;
    let raf = 0;
    const measure = () => {
      setShort(full.scrollWidth > specimen.clientWidth);
      const px = Number.parseFloat(getComputedStyle(specimen).fontSize);
      setResolved(Number.isFinite(px) ? `≈ ${Math.round(px)}px` : null);
    };
    const onResize = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(measure);
    };
    measure();
    window.addEventListener("resize", onResize);
    // Re-measure when the demo cell itself changes width — opening/closing the
    // props rail reflows the content column, and a tab mounted while hidden
    // (clientWidth 0) must resolve once it becomes visible.
    const observer =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => onResize())
        : null;
    observer?.observe(specimen);
    return () => {
      window.removeEventListener("resize", onResize);
      observer?.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [token.name, token.value]);

  return (
    <div
      className="tok-row"
      data-token={token.name}
      role="option"
      aria-selected={token.name === selectedName}
      tabIndex={0}
      title="click to inspect in the sidebar"
      onClick={() => onPick(token)}
      onDoubleClick={() => onPick(token)}
      onKeyDown={(e) => pickKeyDown(e, () => onPick(token))}
    >
      <b className="tok-row-name">{token.name}</b>
      <span className="tok-row-value tok-typevalue" title={token.value}>
        <span className="tok-typevalue-raw">
          {token.value}
          <RefBadge value={token.value} />
        </span>
        {resolved != null && <span className="tok-typeresolved">{resolved}</span>}
      </span>
      <div className="tok-row-demo">
        <div
          ref={specimenRef}
          className="tok-typespec-fit"
          style={{ fontSize: varOf(token.name) }}
        >
          {short ? SHORT_SPECIMEN : FULL_SPECIMEN}
        </div>
        <div
          ref={fullRef}
          aria-hidden="true"
          className="tok-typespec-fit"
          style={{
            fontSize: varOf(token.name),
            position: "absolute",
            visibility: "hidden",
            pointerEvents: "none",
            maxWidth: "none",
          }}
        >
          {FULL_SPECIMEN}
        </div>
      </div>
    </div>
  );
});

export const TypeRow = memo(function TypeRow(props: RendererProps) {
  const { tokens, selectedName, onPick, label } = props;
  return (
    <div className="tok-rows" role="listbox" aria-label={label ?? "Tokens"}>
      {tokens.map((t) => (
        <TypeTokenRow key={t.name} token={t} selectedName={selectedName} onPick={onPick} />
      ))}
    </div>
  );
});

export const FontFamilyRow = memo(function FontFamilyRow(props: RendererProps) {
  return (
    <TokenRows
      {...props}
      render={(t) => (
        <div className="tok-typespec" style={{ fontFamily: varOf(t.name) }}>
          Aa Bb — Design systems
        </div>
      )}
    />
  );
});

/** Mixed geometry group (v2 `semantic-geometry`): radius tokens render 40×40
    corner specimens; spacing and control-geometry tokens render ruler bars. */
export const GeometryRow = memo(function GeometryRow(props: RendererProps) {
  return (
    <TokenRows
      {...props}
      render={(t) =>
        t.name.startsWith("--radius-") ? (
          <div className="tok-radiusbox" style={{ borderRadius: varOf(t.name) }} />
        ) : (
          <div className="tok-bar" style={{ width: varOf(t.name) }} />
        )
      }
    />
  );
});

/** Mixed typography group (v2 `semantic-typography`): each role renders a live
    specimen applying its own CSS property (`font-family`, `font-size`,
    `font-weight`, `letter-spacing`, `line-height`, `text-transform`). */
export const TypographyMixedRow = memo(function TypographyMixedRow(props: RendererProps) {
  return (
    <TokenRows
      {...props}
      render={(t) => {
        if (t.name.startsWith("--font-") || t.name === "--label-font") {
          return (
            <div className="tok-typespec" style={{ fontFamily: varOf(t.name) }}>
              Aa Bb — Design systems
            </div>
          );
        }
        if (t.name.startsWith("--text-")) {
          return (
            <div className="tok-typespec" style={{ fontSize: varOf(t.name) }}>
              Aa Bb — Design systems
            </div>
          );
        }
        if (t.name.endsWith("-weight")) {
          return (
            <div className="tok-typespec" style={{ fontWeight: varOf(t.name) } as CSSProperties}>
              Aa Bb — weight {t.value}
            </div>
          );
        }
        if (t.name.endsWith("-tracking")) {
          return (
            <div className="tok-typespec" style={{ letterSpacing: varOf(t.name) }}>
              Aa Bb — tracking {t.value}
            </div>
          );
        }
        if (t.name.startsWith("--leading-")) {
          return (
            <div className="tok-typespec tok-lineheight" style={{ lineHeight: varOf(t.name) }}>
              Line one<br />
              Line two — {t.value}
            </div>
          );
        }
        if (t.name === "--label-transform") {
          return (
            <div className="tok-typespec" style={{ textTransform: varOf(t.name) } as CSSProperties}>
              Section label
            </div>
          );
        }
        return <span className="tok-num">{t.value}</span>;
      }}
    />
  );
});

/** Mixed motion group (v2 `semantic-motion`). */
export const MotionMixedRow = memo(function MotionMixedRow(props: RendererProps) {
  return (
    <TokenRows
      {...props}
      render={(t) => {
        if (t.name.startsWith("--duration-")) {
          return <div className="tok-motionbox" style={{ transitionDuration: varOf(t.name) }} />;
        }
        if (t.name.startsWith("--ease-")) {
          return (
            <div
              className="tok-motionbox"
              style={{ transitionTimingFunction: varOf(t.name), transitionDuration: "420ms" }}
            />
          );
        }
        return <span className="tok-num">{t.value}</span>;
      }}
    />
  );
});

export const FontWeightRow = memo(function FontWeightRow(props: RendererProps) {
  return (
    <TokenRows
      {...props}
      render={(t) => (
        <div className="tok-typespec" style={{ fontWeight: `var(${t.name})` } as CSSProperties}>
          Aa Bb Cc — weight {t.value}
        </div>
      )}
    />
  );
});

export const LineHeightRow = memo(function LineHeightRow(props: RendererProps) {
  return (
    <TokenRows
      {...props}
      render={(t) => (
        <div className="tok-typespec tok-lineheight" style={{ lineHeight: varOf(t.name) }}>
          Line one<br />
          Line two — {t.value}
        </div>
      )}
    />
  );
});

export const LetterSpacingRow = memo(function LetterSpacingRow(props: RendererProps) {
  return (
    <TokenRows
      {...props}
      render={(t) => (
        <div className="tok-typespec" style={{ letterSpacing: varOf(t.name) }}>
          AV Va — letter spacing {t.value}
        </div>
      )}
    />
  );
});

export const NumberRow = memo(function NumberRow(props: RendererProps) {
  return <TokenRows {...props} render={(t) => <span className="tok-num">{t.value}</span>} />;
});

/** Breakpoint values render like NumberRow (old breakpointRow was byte-for-
   byte identical to numberRow) but stay a separate component so the id→
   renderer dispatch table matches the port plan 1:1. */
export const BreakpointRow = memo(function BreakpointRow(props: RendererProps) {
  return <TokenRows {...props} render={(t) => <span className="tok-num">{t.value}</span>} />;
});

/** Flat groups: kinds with no visual demo render through TokenRow with an
    empty demo slot, so name/value/action keep the same columns as every
    other group (old rawTable was a second row design). */
export const RawRows = memo(function RawRows(props: RendererProps) {
  return <TokenRows {...props} />;
});
