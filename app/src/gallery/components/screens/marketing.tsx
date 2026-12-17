import { Button } from "../../ui.tsx";
import { Icon } from "../../../lib/icons.tsx";
import type { IconName } from "../../../lib/icons.tsx";
import { REFERENCE_TOKEN_COUNT } from "../../../../../src/core/schema.js";
import "./screens.css";

const FEATURES: [IconName, string, string][] = [
  ["file", "Tokens", "Full-schema coverage, linted on paste"],
  ["eye", "Preview", "Radix primitives in your tokens"],
  ["copy", "Compare", "Side by side diff, shareable links"],
];

const LOGOS = ["ACME", "GLOBEX", "INITECH", "UMBRELLA"];

export default function MarketingBody() {
  return (
    <div>
      <div className="dsv-hero-panel" style={{ marginBottom: "var(--space-section)" }}>
        <span className="dsv-hero-orb dsv-hero-orb--a" aria-hidden="true" />
        <span className="dsv-hero-orb dsv-hero-orb--b" aria-hidden="true" />
        <span className="dsv-hero-grid" aria-hidden="true" />
        <span className="dsv-badge dsv-badge--on-dark">
          <span className="dsv-pulse-dot" aria-hidden="true" />
          New · v2.0 — compare mode
        </span>
        <h3 className="dsv-display dsv-display--dlg" style={{ margin: "1rem 0 0.75rem" }}>
          Design systems,
          <br />
          visualized
        </h3>
        <p className="dsv-lede" style={{ margin: "0 auto 1.5rem", maxWidth: "65ch" }}>
          Paste tokens, get a gallery, a live preview and a diff. One shareable link per view.
        </p>
        <div className="dsv-inline" style={{ justifyContent: "center", gap: "0.75rem", flexWrap: "wrap" }}>
          <Button size="lg" className="dsv-hero-cta">
            Start free <Icon name="chevronRight" size={16} />
          </Button>
          <Button size="lg" variant="outline" className="dsv-hero-ghost">
            Live demo
          </Button>
        </div>
        <div className="dsv-hero-stats">
          <span>
            <strong>{REFERENCE_TOKEN_COUNT}</strong> tokens covered
          </span>
          <span className="dsv-hero-stats-sep" aria-hidden="true" />
          <span>
            <strong>4.9/5</strong> designer rating
          </span>
          <span className="dsv-hero-stats-sep" aria-hidden="true" />
          <span>
            <strong>60s</strong> to first preview
          </span>
        </div>
      </div>
      <div className="dsv-hero-img" style={{ marginBottom: "2rem" }}>
        <div className="dsv-illus" role="img" aria-label="Product preview">
          <div className="dsv-illus-bar" aria-hidden="true">
            <span className="dsv-illus-dot" />
            <span className="dsv-illus-dot" />
            <span className="dsv-illus-dot" />
          </div>
          <div className="dsv-illus-cards" aria-hidden="true">
            <div className="dsv-illus-card">
              <span className="dsv-illus-line dsv-illus-line--short" />
              <span className="dsv-illus-line" />
            </div>
            <div className="dsv-illus-card">
              <span className="dsv-illus-line dsv-illus-line--short" />
              <span className="dsv-illus-line" />
            </div>
          </div>
        </div>
        <span className="dsv-hero-img-cap">
          <span className="dsv-badge dsv-badge--on-dark">Live preview</span>
          <span>Tokens → gallery in one paste</span>
        </span>
      </div>
      <h4 className="dsv-heading-two-tone">
        Every token in context. <span>Checked before it ships.</span>
      </h4>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
          gap: "1rem",
          marginBottom: "2rem",
        }}
      >
        {FEATURES.map(([ic, h, b]) => (
          <div key={h} className="dsv-card dsv-card--lift dsv-feature-card">
            <span className="dsv-feature-ico">
              <Icon name={ic} size={18} />
            </span>
            <div style={{ fontWeight: "600", marginTop: "0.75rem" }}>
              {h}
            </div>
            <div className="dsv-muted" style={{ fontSize: "var(--text-sm)", marginTop: "0.25rem" }}>
              {b}
            </div>
          </div>
        ))}
      </div>
      <div
        className="dsv-inline"
        style={{
          justifyContent: "center",
          gap: "1.5rem",
          flexWrap: "wrap",
          marginBottom: "2rem",
        }}
        role="list"
        aria-label="Trusted by"
      >
        {LOGOS.map((w) => (
          <span
            key={w}
            role="listitem"
            className="dsv-muted"
            style={{
              fontSize: "var(--text-xs)",
              fontWeight: "700",
              letterSpacing: "var(--label-tracking)",
            }}
          >
            {w}
          </span>
        ))}
      </div>
      <blockquote className="dsv-quote dsv-quote--inverse" style={{ marginBottom: "2rem" }}>
        “We finally see every token in context.”
        <cite>
          <span className="dsv-inline" style={{ gap: "0.5rem", marginTop: "0.5rem" }}>
            <span className="dsv-avatar dsv-avatar--sm">
              <span className="dsv-avatar-fallback" style={{ fontSize: "var(--text-xs)" }}>
                PL
              </span>
            </span>
            <span>Platform team lead · Acme</span>
          </span>
        </cite>
      </blockquote>
      <div
        className="dsv-banner dsv-banner--on-dark"
        style={{ justifyContent: "center", flexWrap: "wrap", gap: "0.75rem" }}
      >
        <span>Ready when you are</span>
        <Button size="sm" className="dsv-btn--on-dark-solid" style={{ marginLeft: "0.75rem" }}>
          Get started
        </Button>
        <Button size="sm" variant="ghost" className="dsv-btn--on-dark-ghost">
          Talk to sales
        </Button>
      </div>
    </div>
  );
}
