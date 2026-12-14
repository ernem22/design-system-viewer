import { Demo } from "../ui.tsx";
import { Icon } from "../../lib/icons.tsx";
import { VarVal } from "./varVal.tsx";
import "./foundation.css";

const ELEVATIONS: [string, string][] = [
  ["control", "--shadow-control"],
  ["surface", "--shadow-surface"],
  ["popover", "--shadow-popover"],
  ["modal", "--shadow-modal"],
];

const MATERIALS: [string, string][] = [
  ["surface", "--backdrop-surface"],
  ["overlay", "--backdrop-overlay"],
  ["focus-ring", "--focus-ring"],
];

const MOTIONS: [string, string][] = [
  ["hover", "--duration-fast + --ease-default"],
  ["press", "--motion-press-transform"],
  ["reveal", "--duration-normal + --ease-default"],
  ["layout", "--duration-overlay + --ease-overlay"],
];

const SPACING_TOKENS: [string, string][] = [
  ["gap", "--space-gap"],
  ["card", "--space-card"],
  ["dialog", "--space-dialog"],
  ["section", "--space-section"],
];

const MEASURES: [string, string | null, string][] = [
  ["xs", null, "Extra-small measure — xs. Lorem ipsum dolor sit amet, consectetur."],
  ["sm", null, "Small measure — sm. Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor."],
  ["lg", null, "Large measure — lg (default). Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua."],
];

const DENSITY: [string, string][] = [
  ["sm", "0.375rem var(--control-px-sm)"],
  ["md", "0.5rem var(--control-px-md)"],
  ["lg", "0.625rem var(--control-px-lg)"],
];

const MODAL_WIDTHS: [string, string][] = [
  ["sm", "22rem"],
  ["md", "28.75rem"],
  ["lg", "36rem"],
  ["xl", "48rem"],
];

const CONTROL_SIZES: [string, string][] = [
  ["sm", "var(--control-h-sm)"],
  ["md", "var(--control-h-md)"],
  ["lg", "var(--control-h-lg)"],
];

const ICON_SIZES: [string, string, number][] = [
  ["xs", "12px", 12],
  ["sm", "16px", 16],
  ["md", "20px", 20],
  ["lg", "24px", 24],
  ["xl", "32px", 32],
];

const OFFSETS: [string, string, string][] = [
  ["sm", "--space-gap", "dsv-offset-sm"],
  ["md", "--space-card", "dsv-offset-md"],
  ["lg", "--space-dialog", "dsv-offset-lg"],
];

const ASPECTS: [number, string, string][] = [
  [120, "16 / 9", "wide"],
  [96, "4 / 3", "standard"],
  [72, "1 / 1", "square"],
  [56, "3 / 4", "portrait"],
];

export default function FoundationBody() {
  return (
    <>
      <Demo title="Elevation">
        <div className="dsv-gradient-row">
          {ELEVATIONS.map(([label, token]) => (
            <span key={label} className="dsv-stack" style={{ gap: "0.25rem", alignItems: "center" }}>
              <span
                className="dsv-card"
                style={{
                  minWidth: "6rem",
                  textAlign: "center",
                  boxShadow: `var(${token})`,
                }}
              >
                {label}
              </span>
              <code className="dsv-code-inline">{token}</code>
            </span>
          ))}
        </div>
      </Demo>

      <Demo title="Material & Focus">
        <div className="dsv-glow-row">
          {MATERIALS.map(([label, token]) => (
            <span key={label} className="dsv-stack" style={{ gap: "0.25rem", alignItems: "center" }}>
              <span className="dsv-card">{label}</span>
              <VarVal name={token} />
            </span>
          ))}
        </div>
      </Demo>

      <Demo title="Semantic motion (hover to play)">
        <div className="dsv-motion-row">
          {MOTIONS.map(([label, token]) => (
            <span key={label} className="dsv-stack" style={{ gap: "0.25rem", alignItems: "center" }}>
              <span className={`dsv-motion-box dsv-motion-box--${label}`}>{label}</span>
              <code className="dsv-code-inline">{token}</code>
            </span>
          ))}
        </div>
      </Demo>

      <Demo title="Section rhythm">
        <div className="dsv-stack" style={{ gap: "0.75rem", width: "100%" }}>
          <div className="dsv-rhythm-slab" style={{ paddingBottom: "var(--space-gap)" }}>
            --space-gap
          </div>
          <div className="dsv-rhythm-slab" style={{ paddingBottom: "var(--space-card)" }}>
            --space-card
          </div>
          <div className="dsv-rhythm-slab" style={{ paddingBottom: "var(--space-dialog)" }}>
            --space-dialog
          </div>
          <div className="dsv-rhythm-slab" style={{ paddingBottom: "var(--space-section)" }}>
            --space-section
          </div>
        </div>
      </Demo>

      <Demo title="Overlay tokens">
        <div className="dsv-stack" style={{ gap: "0.5rem", alignItems: "flex-start" }}>
          <div className="dsv-overlay-tile">
            <span>scrim · backdrop · radius</span>
          </div>
          <div className="dsv-inline" style={{ gap: "0.25rem", flexWrap: "wrap" }}>
            {["--dialog-scrim", "--dialog-backdrop", "--dialog-radius", "--popover-backdrop"].map((t) => (
              <VarVal key={t} name={t} />
            ))}
          </div>
        </div>
      </Demo>

      <Demo title="Accessibility — touch target minimum">
        <div className="dsv-stack" style={{ gap: "0.5rem" }}>
          <div className="dsv-touch-demo">
            <button
              className="dsv-btn dsv-btn--outline dsv-btn--sm dsv-touch-demo-btn"
              aria-label="sm control, small button stretched to touch minimum"
            >
              sm control
            </button>
          </div>
          <div className="dsv-inline" style={{ gap: "0.25rem", flexWrap: "wrap" }}>
            <VarVal name="--touch-target-min" />
            <span className="dsv-muted" style={{ fontSize: "var(--text-xs)" }}>
              hit area ≥ token · icon-only controls keep visual size
            </span>
          </div>
        </div>
      </Demo>

      <Demo title="Iconography">
        <div className="dsv-stroke-row">
          <span className="dsv-stroke-sample dsv-stroke-sample--thin">
            <Icon name="star" size={20} />
            thin
          </span>
          <span className="dsv-stroke-sample dsv-stroke-sample--base">
            <Icon name="star" size={20} />
            base
          </span>
          <span className="dsv-stroke-sample dsv-stroke-sample--medium">
            <Icon name="star" size={20} />
            medium
          </span>
          <span className="dsv-stroke-sample dsv-stroke-sample--bold">
            <Icon name="star" size={20} />
            bold
          </span>
        </div>
      </Demo>

      <Demo title="Responsive grid + containers">
        <div style={{ width: "100%" }}>
          <div className="dsv-grid-sm" style={{ marginBottom: "0.5rem" }}>
            {Array.from({ length: 4 }, (_, i) => (
              <div
                key={i}
                style={{
                  height: "1rem",
                  background: "var(--accent-subtle)",
                  borderRadius: "var(--radius-control)",
                }}
              />
            ))}
          </div>
          <div className="dsv-grid-md" style={{ marginBottom: "0.5rem" }}>
            {Array.from({ length: 8 }, (_, i) => (
              <div
                key={i}
                style={{
                  height: "1rem",
                  background: "var(--accent-subtle-hover)",
                  borderRadius: "var(--radius-control)",
                }}
              />
            ))}
          </div>
          <div className="dsv-stack" style={{ gap: "0.25rem" }}>
            <div
              className="dsv-container-xs"
              style={{
                background: "var(--bg-subtle)",
                borderRadius: "var(--radius-control)",
                fontSize: "var(--text-xs)",
                padding: "0.25rem 0.5rem",
              }}
            >
              container xs
            </div>
            <div
              className="dsv-container-xl"
              style={{
                background: "var(--bg-subtle)",
                borderRadius: "var(--radius-control)",
                fontSize: "var(--text-xs)",
                padding: "0.25rem 0.5rem",
              }}
            >
              container xl
            </div>
            <div
              className="dsv-container-2xl"
              style={{
                background: "var(--bg-subtle)",
                borderRadius: "var(--radius-control)",
                fontSize: "var(--text-xs)",
                padding: "0.25rem 0.5rem",
              }}
            >
              container 2xl
            </div>
          </div>
        </div>
      </Demo>

      <Demo title="Text measure">
        <div className="dsv-stack" style={{ gap: "0.5rem" }}>
          {MEASURES.map(([label, token, text]) => (
            <div key={label} className="dsv-stack" style={{ gap: "0.25rem" }}>
              <p className="dsv-prose" style={{ margin: 0, maxWidth: token ? `var(${token})` : undefined }}>
                {text}
              </p>
              <span>
                {token ? (
                  <VarVal name={token} />
                ) : (
                  <span className="dsv-muted" style={{ fontSize: "var(--text-xs)" }}>
                    default (no cap)
                  </span>
                )}
              </span>
            </div>
          ))}
        </div>
      </Demo>

      <Demo title="Inverse surface + secondary accent">
        <div className="dsv-inline" style={{ alignItems: "stretch", flexWrap: "wrap" }}>
          <div
            style={{
              background: "var(--bg-inverse)",
              color: "var(--fg-inverse)",
              borderRadius: "var(--radius-overlay)",
              padding: "1rem",
              minWidth: 200,
            }}
          >
            <div style={{ fontWeight: "600", fontSize: "var(--text-sm)" }}>
              Inverse panel
            </div>
            <div style={{ fontSize: "var(--text-xs)", opacity: 0.8 }}>
              surface-inverse · text-inverse
            </div>
          </div>
          <div
            style={{
              background: "var(--info-surface)",
              border: "var(--border-width) solid var(--info-solid)",
              borderRadius: "var(--radius-overlay)",
              padding: "1rem",
              minWidth: 200,
            }}
          >
            <div
              style={{
                fontWeight: "600",
                fontSize: "var(--text-sm)",
                color: "var(--info-solid)",
              }}
            >
              Secondary accent
            </div>
            <div className="dsv-muted" style={{ fontSize: "var(--text-xs)" }}>
              accent-secondary · secondary-subtle
            </div>
          </div>
        </div>
      </Demo>

      <Demo title="Spacing scale">
        <div className="dsv-stack" style={{ gap: "0.25rem", width: "100%" }}>
          {SPACING_TOKENS.map(([label, token]) => (
            <div key={label} className="dsv-inline" style={{ gap: "0.5rem" }}>
              <code className="dsv-code-inline" style={{ minWidth: 112 }}>
                {token}
              </code>
              <div
                style={{
                  width: `var(${token})`,
                  maxWidth: "100%",
                  height: "0.5rem",
                  minWidth: 2,
                  background: "var(--accent-solid)",
                  borderRadius: "var(--radius-control)",
                }}
              />
            </div>
          ))}
        </div>
      </Demo>

      <Demo title="Shape — radius ends + medium border">
        <div className="dsv-inline" style={{ gap: "0.75rem", flexWrap: "wrap" }}>
          <div
            style={{
              width: 96,
              height: 64,
              background: "var(--accent-subtle)",
              borderRadius: "var(--radius-control)",
              border: "var(--border-width-strong) solid var(--accent-border)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: "var(--text-xs)",
              fontFamily: "var(--font-mono)",
            }}
          >
            xs
          </div>
          <div
            style={{
              width: 96,
              height: 64,
              background: "var(--accent-subtle)",
              borderRadius: "var(--radius-overlay)",
              border: "var(--border-width-strong) solid var(--accent-border)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: "var(--text-xs)",
              fontFamily: "var(--font-mono)",
            }}
          >
            3xl
          </div>
        </div>
      </Demo>

      <Demo title="Control density">
        <div className="dsv-stack" style={{ gap: "0.5rem", width: "100%" }}>
          {DENSITY.map(([s, pad]) => (
            <div
              key={s}
              className="dsv-inline"
              style={{
                gap: "0.375rem",
                background: "var(--bg-surface)",
                border: "var(--border-width) solid var(--border-default)",
                borderRadius: "var(--radius-control)",
                padding: pad,
              }}
            >
              <Icon name="search" size={14} />
              <span style={{ fontSize: "var(--text-sm)" }}>Density {s}</span>
            </div>
          ))}
        </div>
      </Demo>

      <Demo title="Modal widths + input heights">
        <div className="dsv-stack" style={{ gap: "0.5rem", width: "100%" }}>
          {MODAL_WIDTHS.map(([s, w]) => (
            <div
              key={s}
              style={{
                maxWidth: w,
                width: "100%",
                background: "var(--bg-surface)",
                border: "var(--border-width) solid var(--border-subtle)",
                borderRadius: "var(--radius-surface)",
                padding: "0.5rem 0.75rem",
                fontSize: "var(--text-xs)",
                fontFamily: "var(--font-mono)",
              }}
            >
              modal-{s}
            </div>
          ))}
          <div className="dsv-inline" style={{ gap: "0.5rem", alignItems: "flex-end" }}>
            <input
              className="dsv-input"
              style={{ height: "var(--control-h-sm)", width: 120 }}
              placeholder="sm"
              aria-label="small input"
            />
            <input className="dsv-input" style={{ width: 120 }} placeholder="md" aria-label="medium input" />
            <input
              className="dsv-input"
              style={{ height: "var(--control-h-lg)", width: 120 }}
              placeholder="lg"
              aria-label="large input"
            />
          </div>
        </div>
      </Demo>

      <Demo title="Responsive tokens">
        <div className="dsv-stack" style={{ gap: "0.75rem", width: "100%" }}>
          <div
            style={{
              background: "var(--bg-surface)",
              border: "var(--border-width) solid var(--border-subtle)",
              borderRadius: "var(--radius-surface)",
              padding: "1rem",
            }}
          >
            <div className="dsv-muted" style={{ fontSize: "var(--text-xs)", marginBottom: "var(--space-gap)" }}>
              mobile — page-padding · content-gap · grid-gap
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "var(--space-gap)" }}>
              <div style={{ height: "2rem", background: "var(--accent-subtle)", borderRadius: "var(--radius-control)" }} />
              <div style={{ height: "2rem", background: "var(--accent-subtle-hover)", borderRadius: "var(--radius-control)" }} />
            </div>
          </div>
          <div
            style={{
              background: "var(--bg-surface)",
              border: "var(--border-width) solid var(--border-subtle)",
              borderRadius: "var(--radius-surface)",
              padding: "2rem",
            }}
          >
            <div className="dsv-muted" style={{ fontSize: "var(--text-xs)", marginBottom: "var(--space-gap)" }}>
              desktop — page-padding · content-gap · grid-gap
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "var(--space-gap)" }}>
              <div style={{ height: "2rem", background: "var(--accent-subtle)", borderRadius: "var(--radius-control)" }} />
              <div style={{ height: "2rem", background: "var(--accent-subtle-hover)", borderRadius: "var(--radius-control)" }} />
              <div style={{ height: "2rem", background: "var(--accent-subtle)", borderRadius: "var(--radius-control)" }} />
            </div>
          </div>
          <div
            className="dsv-muted"
            style={{ fontSize: "var(--text-xs)", display: "flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}
          >
            <span>section rhythm —</span>
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                padding: "var(--space-gap) 0.5rem",
                borderRadius: "var(--radius-control)",
                background: "var(--accent-subtle)",
                color: "var(--accent-text)",
              }}
            >
              mobile pad
            </span>
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                padding: "var(--space-card) 0.5rem",
                borderRadius: "var(--radius-control)",
                background: "var(--accent-subtle-hover)",
                color: "var(--accent-text)",
              }}
            >
              desktop pad
            </span>
          </div>
        </div>
      </Demo>

      <Demo title="Control + icon sizes">
        <div className="dsv-stack" style={{ gap: "1rem", width: "100%" }}>
          <div className="dsv-inline" style={{ gap: "0.5rem", alignItems: "flex-end", flexWrap: "wrap" }}>
            {CONTROL_SIZES.map(([s, h]) => (
              <span key={s} className="dsv-stack" style={{ gap: "0.25rem", alignItems: "center" }}>
                <span
                  style={{
                    width: h,
                    height: h,
                    background: "var(--bg-sunken)",
                    borderRadius: "var(--radius-control)",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: "var(--text-xs)",
                    fontFamily: "var(--font-mono)",
                  }}
                >
                  {s}
                </span>
                <VarVal name={`--size-control-${s}`} />
              </span>
            ))}
          </div>
          <div className="dsv-inline" style={{ gap: "0.75rem", alignItems: "flex-end", flexWrap: "wrap" }}>
            {ICON_SIZES.map(([s, token, px]) => (
              <span key={s} className="dsv-stack" style={{ gap: "0.25rem", alignItems: "center" }}>
                <span className="dsv-stroke-sample dsv-stroke-sample--base" style={{ color: "var(--fg-default)" }}>
                  <Icon name="bell" size={px} />
                  icon-{s}
                </span>
                <VarVal name={token} />
              </span>
            ))}
          </div>
        </div>
      </Demo>

      <Demo title="Composition — widths, offsets, aspects">
        <div className="dsv-stack" style={{ gap: "0.5rem", width: "100%" }}>
          <div
            style={{
              maxWidth: "72rem",
              background: "var(--bg-subtle)",
              borderRadius: "var(--radius-control)",
              fontSize: "var(--text-xs)",
              padding: "0.25rem 0.5rem",
            }}
          >
            composition-max-width
          </div>
          <div
            style={{
              maxWidth: "84rem",
              background: "var(--bg-subtle)",
              borderRadius: "var(--radius-control)",
              fontSize: "var(--text-xs)",
              padding: "0.25rem 0.5rem",
            }}
          >
            composition-max-width-wide
          </div>
          <div className="dsv-inline" style={{ gap: "0.5rem", flexWrap: "wrap" }}>
            {OFFSETS.map(([label, token, cls]) => (
              <span key={label} className="dsv-stack" style={{ gap: "0.25rem" }}>
                <span
                  className={cls}
                  style={{
                    background: "var(--accent-subtle)",
                    borderRadius: "var(--radius-control)",
                    fontSize: "var(--text-xs)",
                    padding: "0.25rem 0.5rem",
                    alignSelf: "flex-start",
                  }}
                >
                  offset-{label}
                </span>
                <VarVal name={token} />
              </span>
            ))}
          </div>
          <div className="dsv-inline" style={{ gap: "0.75rem", flexWrap: "wrap", alignItems: "flex-end" }}>
            {ASPECTS.map(([w, ar, label]) => (
              <span key={label} className="dsv-stack" style={{ gap: "0.25rem", alignItems: "center" }}>
                <span
                  style={{
                    width: w,
                    aspectRatio: ar,
                    background: "var(--accent-subtle-hover)",
                    borderRadius: "var(--radius-control)",
                  }}
                />
                <span className="dsv-muted" style={{ fontSize: "var(--text-xs)", fontFamily: "var(--font-mono)" }}>
                  {label}
                </span>
              </span>
            ))}
          </div>
        </div>
      </Demo>
    </>
  );
}
