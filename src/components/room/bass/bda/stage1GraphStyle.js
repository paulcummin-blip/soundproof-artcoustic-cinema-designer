// stage1GraphStyle.js
// Single source of the Stage 1 response-graph spread styling. The graph (cards
// and the enlarged hover/tap preview) and every legend read these values, so
// the legend always matches what is drawn. Presentation only.

export const STAGE1_SPREAD_STYLE = {
  // Muted Artcoustic green: reads as sage once drawn at 40%.
  primary: { color: "#3F6B52", fillOpacity: 0.4, strokeOpacity: 0.55, strokeWidth: 0.6 },
  // Warm taupe from the Artcoustic palette, lighter and further back.
  secondary: { color: "#998C79", fillOpacity: 0.25, strokeOpacity: 0.55, strokeWidth: 0.6 },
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