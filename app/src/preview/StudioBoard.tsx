import { memo, useEffect, useRef, useState } from "react";
import { Icon } from "../lib/icons.tsx";
import "./StudioBoard.css";

export interface StudioFocusState {
  zone: string;
  label: string;
  tokens: string;
  seq: number;
}

export interface StudioBoardProps {
  focus: StudioFocusState | null;
  revealSeq?: number;
}

export const StudioBoard = memo(function StudioBoard({ focus, revealSeq = 0 }: StudioBoardProps) {
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    if (revealSeq > 0) setCollapsed(false);
  }, [revealSeq]);
  const [boardInView, setBoardInView] = useState(true);
  const [motionPlaySeq, setMotionPlaySeq] = useState(0);
  const [motionMoved, setMotionMoved] = useState(false);
  const boardRef = useRef<HTMLElement>(null);
  const motionTimerRef = useRef<number | null>(null);

  // Detect when the Live Board scrolls out of view inside `.app-main`
  useEffect(() => {
    const el = boardRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const root = document.querySelector<HTMLElement>(".app-main");
    const observer = new IntersectionObserver(
      ([entry]) => {
        setBoardInView(entry.isIntersecting);
      },
      { root, threshold: 0.05 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [collapsed]);

  const playMotionDemo = () => {
    if (motionTimerRef.current !== null) {
      window.clearTimeout(motionTimerRef.current);
    }
    setMotionMoved((m) => !m);
    setMotionPlaySeq((s) => s + 1);
    motionTimerRef.current = window.setTimeout(() => {
      motionTimerRef.current = null;
      setMotionMoved(false);
    }, 520);
  };

  useEffect(() => {
    return () => {
      if (motionTimerRef.current !== null) window.clearTimeout(motionTimerRef.current);
    };
  }, []);

  // Auto-play motion capsule once whenever the Motion trait changes
  useEffect(() => {
    if (focus?.zone === "motion") {
      playMotionDemo();
    }
  }, [focus?.zone, focus?.seq]);

  const jumpToBoard = () => {
    if (collapsed) setCollapsed(false);
    document.querySelector<HTMLElement>(".app-main")?.scrollTo({ top: 0, behavior: "smooth" });
  };

  const zonePulse = (zone: string) =>
    focus?.zone === zone ? `stu-zone-active` : "";

  return (
    <>
      {focus && (!boardInView || collapsed) && (
        <div className="stu-board-sticky-wrap">
          <button
            type="button"
            className="stu-board-jump-pill"
            onClick={jumpToBoard}
          >
            <span>Updated {focus.label}</span>
            <span className="stu-board-jump-sep" aria-hidden="true">·</span>
            <span className="stu-board-jump-cta">Jump to Live Board ↑</span>
          </button>
        </div>
      )}

      <section
        ref={boardRef}
        className="stu-board"
        aria-label="Live Studio Specimen"
        data-collapsed={collapsed || undefined}
      >
        <header className="stu-board-head">
          <div className="stu-board-head-left">
            <span className="stu-board-dot" aria-hidden="true" />
            <h2 className="stu-board-title">Live Specimen</h2>
          </div>
          <div className="stu-board-head-right">
            {focus && !collapsed && (
              <span
                key={focus.seq}
                className="stu-board-diff-pill"
                role="status"
                aria-live="polite"
              >
                <strong>{focus.label}</strong>
                <code>{focus.tokens}</code>
              </span>
            )}
            <button
              type="button"
              className="stu-board-toggle"
              aria-expanded={!collapsed}
              onClick={() => setCollapsed((c) => !c)}
            >
              {collapsed ? "Show" : "Hide"}
            </button>
          </div>
        </header>

        {!collapsed && (
          <div className="stu-board-canvas">
            {/* 1. Navigation zone */}
            <div
              key={focus?.zone === "nav" ? `nav-${focus.seq}` : "nav"}
              data-studio-zone="nav"
              className={`stu-zone-nav ${zonePulse("nav")}`}
            >
              <div className="stu-spec-nav">
                <div className="stu-spec-nav-links">
                  <span className="stu-spec-nav-item is-active">Overview</span>
                  <span className="stu-spec-nav-item">Analytics</span>
                  <span className="stu-spec-nav-item">Settings</span>
                </div>
                <div className="stu-spec-nav-right">
                  <span className="stu-spec-nav-search">
                    <Icon name="search" size={12} />
                    <span>Search…</span>
                  </span>
                </div>
              </div>
            </div>

            <div className="stu-board-grid">
              {/* 2. Surface + Typography + Labels zone */}
              <div
                key={focus?.zone === "surface" ? `surface-${focus.seq}` : "surface"}
                data-studio-zone="surface"
                className={`stu-zone-surface-stage ${zonePulse("surface")}`}
              >
                <article className="stu-spec-card">
                  <div
                    key={focus?.zone === "labels" ? `labels-${focus.seq}` : "labels"}
                    data-studio-zone="labels"
                    className={`stu-spec-card-meta ${zonePulse("labels")}`}
                  >
                    <span className="stu-spec-eyebrow">System Release</span>
                    <span className="stu-spec-badge">v2.4</span>
                  </div>
                  <div
                    key={focus?.zone === "typography" ? `typo-${focus.seq}` : "typography"}
                    data-studio-zone="typography"
                    className={`stu-spec-typo ${zonePulse("typography")}`}
                  >
                    <h3 className="stu-spec-heading">
                      {"Live Surface "}
                      <span className="stu-spec-heading-muted">&amp; Type</span>
                    </h3>
                    <blockquote className="stu-spec-proof">
                      “Every surface reads from one set of tokens.”
                      <cite className="stu-spec-proof-cite">Proof · inverse surface</cite>
                    </blockquote>
                    <p className="stu-spec-body">
                      Cards, borders, blur, and type hierarchy update directly from your DNA tokens.
                    </p>
                    <div className="stu-spec-metric">99.4% · 14ms</div>
                  </div>
                </article>
              </div>

              {/* 3. CTA + Density + Corners zone */}
              <div
                key={focus?.zone === "density" ? `density-${focus.seq}` : "density"}
                data-studio-zone="density"
                className={`stu-zone-controls ${zonePulse("density")}`}
              >
                <div
                  key={focus?.zone === "cta" ? `cta-${focus.seq}` : "cta"}
                  data-studio-zone="cta"
                  className={`stu-spec-btn-row ${zonePulse("cta")}`}
                >
                  <button type="button" className="stu-spec-btn stu-spec-btn--primary">
                    Primary
                  </button>
                  <button type="button" className="stu-spec-btn stu-spec-btn--secondary">
                    Secondary
                  </button>
                  <button type="button" className="stu-spec-btn stu-spec-btn--outline">
                    Outline
                  </button>
                  <button type="button" className="stu-spec-btn stu-spec-btn--danger">
                    Danger
                  </button>
                </div>

                <div
                  key={focus?.zone === "corners" ? `corners-${focus.seq}` : "corners"}
                  data-studio-zone="corners"
                  className={`stu-spec-inputs-row ${zonePulse("corners")}`}
                >
                  <input
                    type="text"
                    className="stu-spec-input"
                    defaultValue="token@system.dev"
                    aria-label="Specimen email input"
                  />
                  <span className="stu-spec-check" aria-hidden="true">
                    <Icon name="check" size={12} />
                  </span>
                  <span className="stu-spec-switch" aria-hidden="true">
                    <span className="stu-spec-switch-thumb" />
                  </span>
                  <span className="stu-spec-tabs" aria-hidden="true">
                    <span className="stu-spec-tab is-active">Day</span>
                    <span className="stu-spec-tab">Week</span>
                  </span>
                </div>
              </div>
            </div>

            {/* 4 & 5. Motion + Status bottom bar */}
            <div className="stu-board-bottom">
              <div
                key={focus?.zone === "motion" ? `motion-${focus.seq}` : "motion"}
                data-studio-zone="motion"
                className={`stu-zone-motion ${zonePulse("motion")}`}
              >
                <button
                  type="button"
                  className="stu-spec-motion-btn"
                  onClick={playMotionDemo}
                  data-moved={motionMoved || undefined}
                  data-seq={motionPlaySeq}
                >
                  <span className="stu-spec-motion-track" aria-hidden="true">
                    <span className="stu-spec-motion-puck" />
                  </span>
                  <span>Play motion</span>
                </button>
                <span className="stu-spec-motion-meta">--duration-normal · --ease-default</span>
              </div>

              <div
                key={focus?.zone === "status" ? `status-${focus.seq}` : "status"}
                data-studio-zone="status"
                className={`stu-zone-status ${zonePulse("status")}`}
              >
                <span className="stu-spec-status stu-spec-status--info">
                  <span className="stu-spec-status-dot" aria-hidden="true" />
                  Info
                </span>
                <span className="stu-spec-status stu-spec-status--success">
                  <span className="stu-spec-status-dot" aria-hidden="true" />
                  Success
                </span>
                <span className="stu-spec-status stu-spec-status--warning">
                  <span className="stu-spec-status-dot" aria-hidden="true" />
                  Warning
                </span>
                <span className="stu-spec-status stu-spec-status--danger">
                  <span className="stu-spec-status-dot" aria-hidden="true" />
                  Danger
                </span>
              </div>
            </div>
          </div>
        )}
      </section>
    </>
  );
});
