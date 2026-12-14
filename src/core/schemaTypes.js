// High-level TYPE layer over the v2 root schema (REFERENCE in schema.js).

import { REFERENCE } from "./schema.js";

/** @typedef {{ type: string, label: string }} SchemaType */
/** @typedef {{ id: string, label: string, tier?: number, tokens: string[] }} SchemaGroup */
/** @typedef {{ type: string, label: string, tokenCount: number, groups: SchemaGroup[] }} TypedSchemaSection */

/** Product-level types, in display order. */
export const SCHEMA_TYPES = [
  { type: "primitives", label: "Tier 1: Primitives" },
  { type: "color", label: "Color" },
  { type: "typography", label: "Typography" },
  { type: "geometry", label: "Geometry & Density" },
  { type: "effects", label: "Elevation & Material" },
  { type: "motion", label: "Motion" },
  { type: "layering", label: "Layering" },
  { type: "component", label: "Tier 3: Components" },
];

/** Fallback for schema groups added without a deliberately chosen type. */
export const OTHER_TYPE = "other";

/** @type {Record<string, string>} */
const TYPE_OF_GROUP = {
  // — Tier 1 primitives —
  "raw-neutral": "primitives",
  "raw-accent": "primitives",
  "raw-status": "primitives",
  "raw-font": "primitives",
  "raw-radius": "primitives",
  "raw-space": "primitives",
  // — Tier 2 semantic —
  "semantic-surface": "color",
  "semantic-foreground": "color",
  "semantic-accent": "color",
  "semantic-status": "color",
  "semantic-border": "color",
  "semantic-charts": "color",
  "semantic-typography": "typography",
  "semantic-geometry": "geometry",
  "semantic-elevation": "effects",
  "semantic-motion": "motion",
  "semantic-z": "layering",
  // — Tier 3 components —
  "component-button": "component",
  "component-card": "component",
  "component-input": "component",
  "component-controls": "component",
  "component-nav": "component",
  "component-tabs": "component",
  "component-dialog": "component",
  "component-popover": "component",
  "component-tooltip": "component",
  "component-badge-table": "component",
};

/**
 * Product-level type for a schema group id.
 * @param {string} groupId
 */
export function typeOfGroup(groupId) {
  return TYPE_OF_GROUP[groupId] ?? OTHER_TYPE;
}

/**
 * Parse the root schema into type sections.
 * @param {SchemaGroup[]} [ref]
 * @returns {TypedSchemaSection[]}
 */
export function parseSchemaByType(ref = REFERENCE) {
  /** @type {Map<string, SchemaGroup[]>} */
  const byType = new Map();
  for (const g of ref) {
    const type = typeOfGroup(g.id);
    if (!byType.has(type)) byType.set(type, []);
    byType.get(type).push(g);
  }

  /** @type {TypedSchemaSection[]} */
  const sections = [];
  for (const { type, label } of SCHEMA_TYPES) {
    const groups = byType.get(type);
    if (!groups?.length) continue;
    const tokenCount = groups.reduce((n, g) => n + g.tokens.length, 0);
    sections.push({ type, label, tokenCount, groups });
    byType.delete(type);
  }
  const leftovers = byType.get(OTHER_TYPE);
  if (leftovers?.length) {
    const tokenCount = leftovers.reduce((n, g) => n + g.tokens.length, 0);
    sections.push({ type: OTHER_TYPE, label: "Other", tokenCount, groups: leftovers });
  }
  return sections;
}

/**
 * Flat list of all reference token names belonging to `type`.
 * @param {string} type
 * @param {SchemaGroup[]} [ref]
 * @returns {string[]}
 */
export function tokensOfType(type, ref = REFERENCE) {
  const sec = parseSchemaByType(ref).find((s) => s.type === type);
  return sec ? sec.groups.flatMap((g) => g.tokens) : [];
}
