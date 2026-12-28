// stage1GraphStyle.js
// Single source of the Stage 1 response-graph styling. The graph (cards and the
// enlarged hover/tap preview) and every legend read these values, so a legend
// always matches what is drawn. Presentation only.

// Seating-group responses: Primary is the dominant Artcoustic green line,
// Secondary a more restrained taupe line.
export const STAGE1_CURVE_STYLE = {
  primary: { color: "#2E5E47", strokeWidth: 2.25 },
  secondary: { color: "#9C8F7B", strokeWidth: 1.25 },
  // Optional layers (enlarged preview only), off by default.
  seat: { strokeWidth: 0.8, strokeOpacity: 0.6 },
  rsp: { color: "#1B1A1A", strokeWidth: 1, strokeDasharray: "3,2" },
};

// Legend entries, in drawing order. The graph and the shared legend both read
// these, so they can never disagree. `optional` layers are off by default and
// are offered only in the enlarged preview.
export const STAGE1_LEGEND_ENTRIES = [
  { key: "primary", label: "Primary average", swatch: "curve", kind: "primary" },
  { key: "primarySpread", label: "Primary spread", swatch: "spread", kind: "primary" },
  { key: "secondary", label: "Secondary average", swatch: "curve", kind: "secondary" },
  { key: "secondarySpread", label: "Secondary spread", swatch: "spread", kind: "secondary" },
];
export const STAGE1_OPTIONAL_LEGEND_ENTRIES = [
  { key: "seats", label: "Each seat", swatch: "seat", kind: "primary", optional: true },
  { key: "rsp", label: "RSP (reference)", swatch: "rsp", kind: "rsp", optional: true },
];

export const STAGE1_SPREAD_STYLE = {
  // Artcoustic green: distinct from the quieter Secondary band, without changing its envelope.
  primary: { color: "#3F6B52", fillOpacity: 0.42, strokeOpacity: 0.7, strokeWidth: 0.55 },
  // Warm taupe from the Artcoustic palette, lighter and further back.
  secondary: { color: "#998C79", fillOpacity: 0.16, strokeOpacity: 0.4, strokeWidth: 0.5 },
};

function rgba(hex, alpha) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

// Inline style for a legend swatch with the same fill, outline and opacity as the graph.
export function spreadSwatchStyle(kind) {
  const s = STAGE1_SPREAD_STYLE[kind];
  return { backgroundColor: rgba(s.color, s.fillOpacity), border: `1px solid ${rgba(s.color, s.strokeOpacity)}` };
}

// Inline style for a legend line swatch: the group's response colour and weight.
export function curveSwatchStyle(kind) {
  const s = STAGE1_CURVE_STYLE[kind];
  return { backgroundColor: s.color, height: Math.max(1.5, s.strokeWidth) };
}