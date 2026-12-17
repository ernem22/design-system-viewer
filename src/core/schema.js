// Canonical v2 token reference — 3-tier Radix contract.
// Tier 1: Primitives (--raw-*)
// Tier 2: Semantic roles
// Tier 3: Radix component contract (references Tier 2 only)

const t = (...names) => names;

/** @type {{ id: string, label: string, tier: 1 | 2 | 3, tokens: string[] }[]} */
export const REFERENCE = [
  // ---- Tier 1: Primitives ----
  {
    id: "raw-neutral",
    label: "Tier 1 / Neutral 1–12",
    tier: 1,
    tokens: t(
      "--raw-neutral-1", "--raw-neutral-2", "--raw-neutral-3", "--raw-neutral-4",
      "--raw-neutral-5", "--raw-neutral-6", "--raw-neutral-7", "--raw-neutral-8",
      "--raw-neutral-9", "--raw-neutral-10", "--raw-neutral-11", "--raw-neutral-12",
    ),
  },
  {
    id: "raw-accent",
    label: "Tier 1 / Accent 1–12",
    tier: 1,
    tokens: t(
      "--raw-accent-1", "--raw-accent-2", "--raw-accent-3", "--raw-accent-4",
      "--raw-accent-5", "--raw-accent-6", "--raw-accent-7", "--raw-accent-8",
      "--raw-accent-9", "--raw-accent-10", "--raw-accent-11", "--raw-accent-12",
    ),
  },
  {
    id: "raw-status",
    label: "Tier 1 / Status Primitives",
    tier: 1,
    tokens: t(
      "--raw-danger-surface", "--raw-danger-border", "--raw-danger-solid", "--raw-danger-hover", "--raw-danger-text",
      "--raw-success-surface", "--raw-success-border", "--raw-success-solid", "--raw-success-text",
      "--raw-warning-surface", "--raw-warning-border", "--raw-warning-solid", "--raw-warning-text",
      "--raw-info-surface", "--raw-info-border", "--raw-info-solid", "--raw-info-text",
    ),
  },
  {
    id: "raw-font",
    label: "Tier 1 / Font Stacks",
    tier: 1,
    tokens: t("--raw-font-serif", "--raw-font-sans", "--raw-font-mono"),
  },
  {
    id: "raw-radius",
    label: "Tier 1 / Radius Scale",
    tier: 1,
    tokens: t(
      "--raw-radius-none", "--raw-radius-xs", "--raw-radius-sm",
      "--raw-radius-md", "--raw-radius-lg", "--raw-radius-full",
    ),
  },
  {
    id: "raw-space",
    label: "Tier 1 / Space Scale",
    tier: 1,
    tokens: t(
      "--raw-space-1", "--raw-space-2", "--raw-space-3", "--raw-space-4", "--raw-space-5",
      "--raw-space-6", "--raw-space-8", "--raw-space-10", "--raw-space-12", "--raw-space-16",
    ),
  },

  // ---- Tier 2: Semantic Roles ----
  {
    id: "semantic-surface",
    label: "Tier 2 / Surfaces",
    tier: 2,
    tokens: t(
      "--bg-canvas", "--bg-subtle", "--bg-surface", "--bg-sunken",
      "--bg-inverse", "--bg-inverse-hover", "--bg-inverse-subtle", "--bg-scrim",
      "--bg-interactive", "--bg-interactive-hover", "--bg-interactive-active", "--bg-disabled",
    ),
  },
  {
    id: "semantic-foreground",
    label: "Tier 2 / Foreground",
    tier: 2,
    tokens: t(
      "--fg-default", "--fg-muted", "--fg-subtle", "--fg-disabled",
      "--fg-inverse", "--fg-inverse-muted", "--fg-inverse-subtle",
      "--fg-link", "--fg-link-hover",
    ),
  },
  {
    id: "semantic-accent",
    label: "Tier 2 / Accent",
    tier: 2,
    tokens: t(
      "--accent-solid", "--accent-solid-hover", "--accent-subtle", "--accent-subtle-hover",
      "--accent-border", "--accent-text", "--accent-on-solid",
    ),
  },
  {
    id: "semantic-status",
    label: "Tier 2 / Status",
    tier: 2,
    tokens: t(
      "--danger-surface", "--danger-border", "--danger-solid", "--danger-hover", "--danger-text", "--danger-on-solid",
      "--success-surface", "--success-border", "--success-solid", "--success-text", "--success-on-solid",
      "--warning-surface", "--warning-border", "--warning-solid", "--warning-text", "--warning-on-solid",
      "--info-surface", "--info-border", "--info-solid", "--info-text", "--info-on-solid",
    ),
  },
  {
    id: "semantic-border",
    label: "Tier 2 / Borders",
    tier: 2,
    tokens: t(
      "--border-subtle", "--border-default", "--border-hover", "--border-strong", "--border-inverse",
      "--border-focus", "--border-width", "--border-width-strong",
    ),
  },
  {
    id: "semantic-elevation",
    label: "Tier 2 / Elevation & Material",
    tier: 2,
    tokens: t(
      "--shadow-control", "--shadow-surface", "--shadow-popover", "--shadow-modal",
      "--backdrop-surface", "--backdrop-overlay", "--focus-ring",
    ),
  },
  {
    id: "semantic-typography",
    label: "Tier 2 / Typography",
    tier: 2,
    tokens: t(
      "--font-heading", "--font-body", "--font-mono",
      "--heading-size", "--heading-weight", "--heading-tracking",
      "--display-size", "--display-weight", "--display-leading", "--display-tracking", "--measure-prose",
      "--label-font", "--label-transform", "--label-tracking",
      "--text-xs", "--text-sm", "--text-base", "--text-lg", "--text-xl", "--text-2xl", "--text-3xl",
      "--leading-tight", "--leading-normal", "--leading-relaxed",
    ),
  },
  {
    id: "semantic-geometry",
    label: "Tier 2 / Geometry & Density",
    tier: 2,
    tokens: t(
      "--radius-control", "--radius-surface", "--radius-overlay", "--radius-badge",
      "--control-h-sm", "--control-h-md", "--control-h-lg",
      "--control-px-sm", "--control-px-md", "--control-px-lg",
      "--space-gap", "--space-card", "--space-dialog", "--space-section",
    ),
  },
  {
    id: "semantic-motion",
    label: "Tier 2 / Motion",
    tier: 2,
    tokens: t(
      "--duration-fast", "--duration-normal", "--duration-overlay",
      "--ease-default", "--ease-overlay",
      "--motion-press-transform", "--motion-hover-transform",
    ),
  },
  {
    id: "semantic-charts",
    label: "Tier 2 / Charts",
    tier: 2,
    tokens: t(
      "--chart-1", "--chart-2", "--chart-3", "--chart-4", "--chart-5", "--chart-6",
      "--chart-grid", "--chart-axis",
    ),
  },
  {
    id: "semantic-z",
    label: "Tier 2 / Z-Index",
    tier: 2,
    tokens: t(
      "--z-sticky", "--z-overlay", "--z-modal", "--z-popover", "--z-toast", "--z-tooltip",
    ),
  },

  // ---- Tier 3: Radix Component Contract ----
  {
    id: "component-button",
    label: "Tier 3 / Button",
    tier: 3,
    tokens: t(
      "--btn-radius", "--btn-font", "--btn-weight",
      "--btn-primary-bg", "--btn-primary-bg-hover", "--btn-primary-fg", "--btn-primary-border", "--btn-primary-shadow",
      "--btn-secondary-bg", "--btn-secondary-bg-hover", "--btn-secondary-fg", "--btn-secondary-border",
      "--btn-outline-bg", "--btn-outline-bg-hover", "--btn-outline-fg", "--btn-outline-border",
      "--btn-ghost-bg", "--btn-ghost-bg-hover", "--btn-ghost-fg",
      "--btn-danger-bg", "--btn-danger-bg-hover", "--btn-danger-fg", "--btn-danger-border",
    ),
  },
  {
    id: "component-card",
    label: "Tier 3 / Card",
    tier: 3,
    tokens: t(
      "--card-bg", "--card-fg", "--card-border", "--card-border-width",
      "--card-shadow", "--card-backdrop", "--card-radius", "--card-padding",
    ),
  },
  {
    id: "component-input",
    label: "Tier 3 / Input",
    tier: 3,
    tokens: t(
      "--input-bg", "--input-bg-hover", "--input-fg", "--input-placeholder",
      "--input-border", "--input-border-hover", "--input-border-focus", "--input-radius",
    ),
  },
  {
    id: "component-controls",
    label: "Tier 3 / Radix Controls",
    tier: 3,
    tokens: t(
      "--control-track-bg", "--control-track-border",
      "--control-checked-bg", "--control-checked-border",
      "--control-indicator-fg", "--control-thumb-bg", "--control-thumb-border",
    ),
  },
  {
    id: "component-nav",
    label: "Tier 3 / Navigation",
    tier: 3,
    tokens: t(
      "--nav-height", "--nav-bg", "--nav-fg", "--nav-border",
      "--nav-item-hover-bg", "--nav-item-active-bg", "--nav-item-active-fg",
    ),
  },
  {
    id: "component-tabs",
    label: "Tier 3 / Tabs & Accordion",
    tier: 3,
    tokens: t(
      "--tabs-list-bg", "--tabs-list-border", "--tabs-trigger-fg",
      "--tabs-trigger-active-bg", "--tabs-trigger-active-fg", "--tabs-indicator",
    ),
  },
  {
    id: "component-dialog",
    label: "Tier 3 / Dialog & Sheet",
    tier: 3,
    tokens: t(
      "--dialog-bg", "--dialog-fg", "--dialog-border", "--dialog-shadow",
      "--dialog-scrim", "--dialog-backdrop", "--dialog-radius", "--dialog-padding",
    ),
  },
  {
    id: "component-popover",
    label: "Tier 3 / Popover & Menu",
    tier: 3,
    tokens: t(
      "--popover-bg", "--popover-fg", "--popover-border", "--popover-shadow",
      "--popover-backdrop", "--popover-radius",
      "--popover-item-highlighted-bg", "--popover-item-highlighted-fg",
    ),
  },
  {
    id: "component-tooltip",
    label: "Tier 3 / Tooltip",
    tier: 3,
    tokens: t("--tooltip-bg", "--tooltip-fg", "--tooltip-radius"),
  },
  {
    id: "component-badge-table",
    label: "Tier 3 / Badge & Table",
    tier: 3,
    tokens: t(
      "--badge-bg", "--badge-fg", "--badge-border",
      "--badge-accent-bg", "--badge-accent-fg", "--badge-radius", "--badge-font",
      "--table-header-bg", "--table-header-fg", "--table-row-hover", "--table-border",
    ),
  },
];

export const REFERENCE_TOKEN_COUNT = REFERENCE.reduce((n, g) => n + g.tokens.length, 0);

const ALL_REFERENCE_NAMES = new Set(REFERENCE.flatMap((g) => g.tokens));

/**
 * Emit a fill-in-the-blanks `:root { … }` skeleton, grouped with comment
 * headers. Pass a subset of names to scaffold only those; omit for the full v2 set.
 * @param {string[]} [names]
 */
export function templateCss(names) {
  const want = names ? new Set(names) : null;
  const blocks = [];
  for (const g of REFERENCE) {
    const tokens = want ? g.tokens.filter((n) => want.has(n)) : g.tokens;
    if (!tokens.length) continue;
    blocks.push(`/* ${g.label} */\n` + tokens.map((n) => `${n}: ;`).join("\n"));
  }
  return blocks.join("\n\n") + "\n";
}

/**
 * Compare a system's token names against the v2 reference set.
 * @param {string[]} tokenNames
 */
export function coverage(tokenNames) {
  const have = new Set(tokenNames);
  const groups = REFERENCE.map((g) => {
    const present = g.tokens.filter((name) => have.has(name));
    const missing = g.tokens.filter((name) => !have.has(name));
    return { id: g.id, label: g.label, tier: g.tier, expected: g.tokens.length, present, missing };
  });
  const extra = [...have].filter((name) => !ALL_REFERENCE_NAMES.has(name)).sort();
  const presentCount = groups.reduce((n, g) => n + g.present.length, 0);
  const pct = REFERENCE_TOKEN_COUNT ? Math.round((presentCount / REFERENCE_TOKEN_COUNT) * 100) : 0;
  return {
    groups,
    extra,
    expected: REFERENCE_TOKEN_COUNT,
    present: presentCount,
    missing: REFERENCE_TOKEN_COUNT - presentCount,
    extraCount: extra.length,
    pct,
  };
}

export const computeCoverage = coverage;
