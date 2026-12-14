import { useState } from "react";
import * as Switch from "@radix-ui/react-switch";
import { Button } from "../../ui.tsx";
import { Icon } from "../../../lib/icons.tsx";
import "./screens.css";

// [name, yearly price, monthly price, features] — matches preview's
// `yearly ? 12 : 15` inline pricing.
// Whole-lira plan prices through Intl ("12", "15", …) — the ₺ prefix stays
// literal so the shown "₺12"/mo shape is unchanged.
const intPrice = new Intl.NumberFormat("tr-TR", { useGrouping: false });
const PLANS: [string, number, number, string[]][] = [
  ["Starter", 0, 0, ["1 project", "Community support", "1 GB storage"]],
  ["Pro", 12, 15, ["Unlimited projects", "Priority support", "50 GB storage", "Analytics"]],
  ["Team", 32, 39, ["Everything in Pro", "SSO", "Role management", "Audit log"]],
];
export default function PricingBody() {
  const [yearly, setYearly] = useState(true);
  return (
    <div>
      <div style={{ textAlign: "center", marginBottom: "1.5rem" }}>
        <h3 style={{ margin: "0 0 0.75rem", fontSize: "var(--text-2xl)" }}>
          Simple pricing
        </h3>
        <label className="dsv-control-label" style={{ justifyContent: "center" }}>
          Monthly
          <Switch.Root
            className="dsv-switch"
            aria-label="Yearly billing"
            checked={yearly}
            onCheckedChange={setYearly}
          >
            <Switch.Thumb className="dsv-switch-thumb" />
          </Switch.Root>
          Yearly <span className="dsv-badge dsv-badge--success">2 months free</span>
        </label>
      </div>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
          gap: "1rem",
        }}
      >
        {PLANS.map(([name, yearlyPrice, monthlyPrice, feats], i) => (
          <div
            key={name}
            className={`dsv-card ${i === 1 ? "dsv-card--raised" : ""}`}
            style={i === 1 ? { borderColor: "var(--accent-border)" } : undefined}
          >
            {i === 1 && (
              <span className="dsv-badge" style={{ marginBottom: "0.5rem" }}>
                Most popular
              </span>
            )}
            <div style={{ fontWeight: "600" }}>{name}</div>
            <div style={{ margin: "0.5rem 0" }}>
              <span style={{ fontSize: "var(--text-3xl)", fontWeight: "700" }}>
                ₺{intPrice.format(yearly ? yearlyPrice : monthlyPrice)}
              </span>
              <span className="dsv-muted" style={{ fontSize: "var(--text-sm)" }}>
                /mo
              </span>
            </div>
            <Button
              variant={i === 1 ? "solid" : "outline"}
              aria-label={`Choose ${name}`}
              style={{ width: "100%", marginBottom: "0.75rem" }}
            >
              Choose
            </Button>
            <ul
              style={{
                listStyle: "none",
                margin: 0,
                padding: 0,
                display: "flex",
                flexDirection: "column",
                gap: "0.5rem",
                fontSize: "var(--text-sm)",
              }}
            >
              {feats.map((f) => (
                <li key={f} className="dsv-inline">
                  <Icon name="check" size={14} /> {f}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}
