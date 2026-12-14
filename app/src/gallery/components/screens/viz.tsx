import "./screens.css";

const BARS = [42, 68, 55, 88, 60, 96, 74, 80];

const CHANNELS = ["Organic", "Paid", "Referral", "Social", "Email", "Direct", "Partner", "Other"];

export default function VizBody() {
  return (
    <div className="dsv-stack">
      <div className="dsv-inline" style={{ justifyContent: "space-between" }}>
        <h3 style={{ margin: 0, fontSize: "var(--text-lg)" }}>Channel mix</h3>
        <span className="dsv-muted" style={{ fontSize: "var(--text-xs)" }}>
          Q2 · all channels
        </span>
      </div>
      <div className="dsv-card">
        <div
          className="dsv-inline"
          style={{
            alignItems: "flex-end",
            gap: "0.5rem",
            height: 150,
            borderBottom: "var(--border-width-strong) solid var(--chart-axis)",
          }}
          role="img"
          aria-label={`Channel mix: ${CHANNELS.map((c, i) => `${c} ${BARS[i]}%`).join(", ")}`}
        >
          {BARS.map((h, i) => (
            <div
              key={i}
              title={`${h}%`}
              aria-hidden="true"
              style={{
                flex: 1,
                height: `${h}%`,
                background: `var(--chart-${(i % 6) + 1})`,
                borderRadius: "var(--radius-control) var(--radius-control) 0 0",
              }}
            />
          ))}
        </div>
        <div className="dsv-inline" style={{ gap: "0.75rem", marginTop: "0.75rem", flexWrap: "wrap" }}>
          {CHANNELS.map((l, i) => (
            <span key={l} className="dsv-inline" style={{ fontSize: "var(--text-xs)" }}>
              <span
                style={{
                  width: "0.625rem",
                  height: "0.625rem",
                  borderRadius: "var(--radius-control)",
                  background: `var(--chart-${(i % 6) + 1})`,
                }}
              />
              {l}
              <span className="dsv-muted" style={{ fontVariantNumeric: "tabular-nums" }}>
                {BARS[i]}%
              </span>
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
