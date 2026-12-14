import * as Progress from "@radix-ui/react-progress";
import { Button } from "../../ui.tsx";
import { Icon } from "../../../lib/icons.tsx";
import "./screens.css";

const FILES: [string, string, string, number][] = [
  ["report.pdf", "2.4 MB", "Ada", 100],
  ["data.csv", "812 KB", "Grace", 100],
  ["video.mp4", "1.2 GB", "Alan", 46],
];

export default function FilesBody() {
  return (
    <div style={{ maxWidth: 640, margin: "0 auto" }}>
      <div className="dsv-inline" style={{ justifyContent: "space-between", marginBottom: "1rem" }}>
        <div>
          <strong style={{ fontSize: "var(--text-sm)" }}>Storage</strong>
          <div className="dsv-muted" style={{ fontSize: "var(--text-xs)" }}>
            6.1 of 10 GB used
          </div>
        </div>
        <Button size="sm">
          <Icon name="plus" size={14} /> Upload
        </Button>
      </div>
      <Progress.Root
        className="dsv-progress"
        value={61}
        aria-label="Storage usage"
        style={{ width: "100%", marginBottom: "1.25rem" }}
      >
        <Progress.Indicator className="dsv-progress-indicator" style={{ width: "61%" }} />
      </Progress.Root>
      <div
        className="dsv-muted"
        style={{ fontSize: "var(--text-xs)", fontWeight: "500", marginBottom: "0.5rem" }}
      >
        Recent uploads
      </div>
      <div className="dsv-card" style={{ padding: 0, overflow: "clip" }}>
        {FILES.map(([name, size, who, pct]) => (
          <div key={name} className="dsv-file-row">
            <Icon name="file" size={16} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div
                style={{
                  fontSize: "var(--text-sm)",
                  fontWeight: "500",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {name}
              </div>
              <div className="dsv-muted" style={{ fontSize: "var(--text-xs)" }}>
                {size} · {who}
              </div>
            </div>
            {pct === 100 ? (
              <span className="dsv-badge dsv-badge--success">Synced</span>
            ) : (
              <span className="dsv-inline" style={{ gap: "0.5rem", flex: "none" }}>
                <span className="dsv-spinner dsv-spinner--sm" />
                <span
                  className="dsv-muted"
                  style={{ fontSize: "var(--text-xs)", fontVariantNumeric: "tabular-nums" }}
                >
                  {pct}%
                </span>
              </span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
