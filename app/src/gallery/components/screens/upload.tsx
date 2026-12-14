import { useRef, useState } from "react";
import * as Progress from "@radix-ui/react-progress";
import { Button, useCompareIdPrefix } from "../../ui.tsx";
import { Icon } from "../../../lib/icons.tsx";
import "./screens.css";

const FILES: [string, string, number][] = [
  ["report.pdf", "2.4 MB", 100],
  ["data.csv", "812 KB", 100],
  ["presentation.key", "18 MB", 46],
];

export default function UploadBody() {
  const id = useCompareIdPrefix();
  const [files, setFiles] = useState(FILES);
  const inputRef = useRef<HTMLInputElement>(null);
  const inputId = `${id}upload-file`;

  return (
    <div style={{ maxWidth: 520, margin: "0 auto" }}>
      <div className="dsv-card">
        <input
          ref={inputRef}
          id={inputId}
          type="file"
          multiple
          aria-label="Choose files to upload"
          hidden
        />
        <div
          style={{
            border: "var(--border-width-strong) dashed var(--border-strong)",
            borderRadius: "var(--radius-overlay)",
            padding: "2rem",
            textAlign: "center",
            color: "var(--fg-muted)",
          }}
        >
          <span
            className="glyph"
            style={{
              display: "inline-flex",
              width: "3rem",
              height: "3rem",
              borderRadius: "9999px",
              background: "var(--bg-sunken)",
              alignItems: "center",
              justifyContent: "center",
              marginBottom: "0.75rem",
            }}
          >
            <Icon name="plus" size={20} />
          </span>
          <div style={{ fontSize: "var(--text-sm)", marginBottom: "0.75rem" }}>
            Drag files here or choose them below.
          </div>
          <Button type="button" variant="outline" size="sm" onClick={() => inputRef.current?.click()}>
            Browse files
          </Button>
        </div>
        <div className="dsv-stack" style={{ marginTop: "1rem", gap: "0.75rem" }}>
          {files.map(([name, size, pct]) => (
            <div key={name}>
              <div
                className="dsv-inline"
                style={{ justifyContent: "space-between", fontSize: "var(--text-sm)" }}
              >
                <span className="dsv-inline">
                  <Icon name="file" size={14} /> {name}
                </span>
                <span className="dsv-inline" style={{ gap: "0.5rem" }}>
                  <span className="dsv-muted" style={{ fontSize: "var(--text-xs)" }}>
                    {pct === 100 ? size : `${pct}%`}
                  </span>
                  {pct < 100 && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setFiles((prev) => prev.filter(([n]) => n !== name))}
                      aria-label={`Cancel upload of ${name}`}
                    >
                      Cancel
                    </Button>
                  )}
                </span>
              </div>
              <Progress.Root
                className="dsv-progress"
                value={pct}
                aria-label={`Upload progress for ${name}`}
                style={{ width: "100%", marginTop: "0.25rem" }}
              >
                <Progress.Indicator
                  className="dsv-progress-indicator"
                  style={{
                    transform: `scaleX(${pct / 100})`,
                    background: pct === 100 ? "var(--success-solid)" : "var(--accent-solid)",
                  }}
                />
              </Progress.Root>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
