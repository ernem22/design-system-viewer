// Ordered v2 token categories. First matching rule wins; unmatched tokens fall
// into "other". `test` runs against the token name without the leading `--`.

/** @typedef {{ id: string, label: string, kind: "color"|"type"|"length"|"shadow"|"motion"|"number"|"component"|"raw", test: (name: string) => boolean }} Category */

const starts = (...prefixes) => (name) => prefixes.some((p) => name.startsWith(p));

/** @type {Category[]} */
export const CATEGORIES = [
  // ---- Tier 1: Primitives (--raw-*) ----
  { id: "raw-neutral", label: "Tier 1 / Neutral 1–12", kind: "color", test: starts("raw-neutral-") },
  { id: "raw-accent", label: "Tier 1 / Accent 1–12", kind: "color", test: starts("raw-accent-") },
  {
    id: "raw-status",
    label: "Tier 1 / Status Primitives",
    kind: "color",
    test: starts("raw-danger-", "raw-success-", "raw-warning-", "raw-info-"),
  },
  { id: "raw-font", label: "Tier 1 / Font Stacks", kind: "type", test: starts("raw-font-") },
  { id: "raw-radius", label: "Tier 1 / Radius Scale", kind: "length", test: starts("raw-radius-") },
  { id: "raw-space", label: "Tier 1 / Space Scale", kind: "length", test: starts("raw-space-") },

  // ---- Tier 3: Radix Component Contract ----
  { id: "component-button", label: "Tier 3 / Button", kind: "component", test: starts("btn-") },
  { id: "component-card", label: "Tier 3 / Card", kind: "component", test: starts("card-") },
  { id: "component-input", label: "Tier 3 / Input", kind: "component", test: starts("input-") },
  {
    id: "component-controls",
    label: "Tier 3 / Radix Controls",
    kind: "component",
    test: starts("control-track-", "control-checked-", "control-indicator-", "control-thumb-"),
  },
  { id: "component-nav", label: "Tier 3 / Navigation", kind: "component", test: starts("nav-") },
  { id: "component-tabs", label: "Tier 3 / Tabs & Accordion", kind: "component", test: starts("tabs-") },
  { id: "component-dialog", label: "Tier 3 / Dialog & Sheet", kind: "component", test: starts("dialog-") },
  { id: "component-popover", label: "Tier 3 / Popover & Menu", kind: "component", test: starts("popover-") },
  { id: "component-tooltip", label: "Tier 3 / Tooltip", kind: "component", test: starts("tooltip-") },
  {
    id: "component-badge-table",
    label: "Tier 3 / Badge & Table",
    kind: "component",
    test: starts("badge-", "table-"),
  },

  // ---- Tier 2: Semantic Roles ----
  { id: "semantic-surface", label: "Tier 2 / Surfaces", kind: "color", test: starts("bg-") },
  { id: "semantic-foreground", label: "Tier 2 / Foreground", kind: "color", test: starts("fg-") },
  { id: "semantic-accent", label: "Tier 2 / Accent", kind: "color", test: starts("accent-") },
  {
    id: "semantic-status",
    label: "Tier 2 / Status",
    kind: "color",
    test: starts("danger-", "success-", "warning-", "info-"),
  },
  { id: "semantic-border", label: "Tier 2 / Borders", kind: "color", test: starts("border-") },
  {
    id: "semantic-elevation",
    label: "Tier 2 / Elevation & Material",
    kind: "shadow",
    test: starts("shadow-", "backdrop-", "focus-ring"),
  },
  {
    id: "semantic-typography",
    label: "Tier 2 / Typography",
    kind: "type",
    test: starts("font-", "heading-", "display-", "label-", "text-", "leading-", "measure-"),
  },
  {
    id: "semantic-geometry",
    label: "Tier 2 / Geometry & Density",
    kind: "length",
    test: starts("radius-", "control-h-", "control-px-", "space-"),
  },
  {
    id: "semantic-motion",
    label: "Tier 2 / Motion",
    kind: "motion",
    test: starts("duration-", "ease-", "motion-"),
  },
  { id: "semantic-charts", label: "Tier 2 / Charts", kind: "color", test: starts("chart-") },
  { id: "semantic-z", label: "Tier 2 / Z-Index", kind: "number", test: starts("z-") },
];

/**
 * Bucket a flat list of `{name, value}` tokens into ordered, non-empty groups.
 * @param {{name: string, value: string}[]} tokens
 */
export function categorize(tokens) {
  /** @type {Map<string, {id:string, label:string, kind:string, tokens:{name:string,value:string}[]}>} */
  const buckets = new Map();
  const add = (id, label, kind, tok) => {
    if (!buckets.has(id)) buckets.set(id, { id, label, kind, tokens: [] });
    buckets.get(id).tokens.push(tok);
  };

  for (const tok of tokens) {
    const bare = tok.name.replace(/^--/, "").toLowerCase();
    const match = CATEGORIES.find((c) => c.test(bare));
    if (match) add(match.id, match.label, match.kind, tok);
    else add("other", "Other", "raw", tok);
  }

  const order = [...CATEGORIES.map((c) => c.id), "other"];
  return order.map((id) => buckets.get(id)).filter(Boolean);
}
