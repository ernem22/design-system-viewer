import "./screens.css";

export default function ReportBody() {
  return (
    <div
      style={{
        maxWidth: 560,
        margin: "0 auto",
        fontFamily: "var(--font-heading)",
        lineHeight: "var(--leading-relaxed)",
      }}
    >
      <div className="dsv-muted" style={{ fontSize: "var(--text-xs)", fontFamily: "var(--font-body)" }}>
        Q2 · Design systems report
      </div>
      <h3
        className="dsv-display dsv-display--serif"
        style={{ margin: "0.75rem 0", fontSize: "var(--text-3xl)" }}
      >
        Coverage is up, drift is down
      </h3>
      <p className="dsv-prose" style={{ fontSize: "var(--text-base)" }}>
        Token adoption rose from 61% to 84% this quarter. The preview now exercises every scale —
        color, type, spacing, radius, shadow and motion — so drift surfaces before it ships.
      </p>
      <blockquote className="dsv-quote">
        “One link per view changed how we review.”<cite>— design ops</cite>
      </blockquote>
      <p className="dsv-prose">Next: print styles for invoices.</p>
    </div>
  );
}
