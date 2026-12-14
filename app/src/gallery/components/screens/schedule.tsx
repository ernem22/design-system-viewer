import { Button } from "../../ui.tsx";
import { Icon } from "../../../lib/icons.tsx";
import "./screens.css";

// June 2026 starts on a Monday, so the specimen week runs 1–5.
const WEEK_START = new Date(2026, 5, 1);

const weekdayStamp = new Intl.DateTimeFormat("en-US", { weekday: "short" });

const DAYS = Array.from({ length: 5 }, (_, i) => {
  const date = new Date(WEEK_START);
  date.setDate(WEEK_START.getDate() + i);
  return { key: weekdayStamp.format(date), date: date.getDate() };
});

const TODAY = 2; // Wednesday of the shown specimen week.

// Real month date through Intl — keeps the shown "June 2026" stamp.
const monthStamp = new Intl.DateTimeFormat("en-US", {
  month: "long",
  year: "numeric",
}).format(new Date(2026, 5, 1));

const EVENTS: Record<string, [string, string, string][]> = {
  Tue: [
    ["9:30", "Standup", "success"],
    ["14:00", "Design review", "info"],
  ],
  Wed: [["11:00", "1:1 Ada", "warning"]],
  Thu: [
    ["10:00", "Sprint planning", "info"],
    ["16:00", "Demo", "success"],
  ],
};

export default function ScheduleBody() {
  return (
    <div>
      <div
        className="dsv-screen-subnav dsv-inline"
        style={{ padding: "0.5rem 0.75rem", marginBottom: "1rem", borderRadius: "var(--radius-surface)" }}
      >
        <strong style={{ fontSize: "var(--text-sm)" }}>{monthStamp}</strong>
        <span className="dsv-muted" style={{ fontSize: "var(--text-xs)" }}>
          Week 24
        </span>
        <span style={{ flex: 1 }} />
        <Button size="sm" variant="ghost">
          Today
        </Button>
        <Button size="sm">
          <Icon name="plus" size={14} /> Event
        </Button>
      </div>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(120px, 1fr))",
          gap: "0.75rem",
        }}
      >
        {DAYS.map((d, i) => (
          <div
            key={d.key}
            className="dsv-card"
            style={{
              padding: "0.75rem",
              minWidth: 0,
              borderColor: i === TODAY ? "var(--accent-solid)" : undefined,
            }}
            aria-current={i === TODAY ? "date" : undefined}
          >
            <div
              className="dsv-inline"
              style={{ justifyContent: "space-between", marginBottom: "0.5rem" }}
            >
              <span className="dsv-muted" style={{ fontSize: "var(--text-xs)" }}>
                <strong style={{ color: "var(--fg-default)", fontWeight: "600" }}>
                  {d.key}
                </strong>{" "}
                {d.date}
              </span>
              {i === TODAY && (
                <span className="dsv-badge dsv-badge--info" style={{ fontSize: "var(--text-xs)" }}>
                  Today
                </span>
              )}
            </div>
            {(EVENTS[d.key] || []).map(([t, label, tone]) => (
              <div key={label} className={`dsv-badge dsv-badge--${tone}`} style={{ display: "flex", marginBottom: "0.25rem" }}>
                {t} · {label}
              </div>
            ))}
            {!(EVENTS[d.key] || []).length && (
              <span className="dsv-muted" style={{ fontSize: "var(--text-xs)" }}>
                —
              </span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
