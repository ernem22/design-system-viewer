import { Button } from "../../ui.tsx";
import "./screens.css";

export default function NotFoundBody() {
  return (
    <div style={{ textAlign: "center", padding: "3rem 1.5rem" }}>
      <h3 className="dsv-display" style={{ color: "var(--fg-default)" }}>
        404
      </h3>
      <p className="dsv-lede" style={{ margin: "1rem 0" }}>
        This page wandered off the grid.
      </p>
      <p className="dsv-muted" style={{ fontSize: "var(--text-sm)", margin: "0 0 1.5rem" }}>
        The link may be broken — or the page was moved.
      </p>
      <div className="dsv-inline" style={{ justifyContent: "center" }}>
        <Button>Go home</Button>
        <Button variant="outline">Contact support</Button>
      </div>
    </div>
  );
}
