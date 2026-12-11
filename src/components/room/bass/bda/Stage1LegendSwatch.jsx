// Stage1LegendSwatch.jsx
// One legend swatch for the Stage 1 response graph. The graph's own legend and
// the shared detailed-analysis legend both render it, so a swatch always has the
// colour, weight and opacity of what is drawn.

import React from "react";
import { STAGE1_CURVE_STYLE, curveSwatchStyle, spreadSwatchStyle } from "./stage1GraphStyle";

export default function Stage1LegendSwatch({ swatch, kind }) {
  if (swatch === "spread") {
    return <span className="inline-block h-[6px] w-4" style={spreadSwatchStyle(kind)} />;
  }
  if (swatch === "curve") {
    return <span className="inline-block w-4 rounded-full" style={curveSwatchStyle(kind)} />;
  }
  if (swatch === "seat") {
    const { strokeOpacity } = STAGE1_CURVE_STYLE.seat;
    return <span className="inline-block h-[1.5px] w-4" style={{ backgroundColor: STAGE1_CURVE_STYLE.primary.color, opacity: strokeOpacity }} />;
  }
  return <span className="inline-block w-4" style={{ borderTop: `1px dashed ${STAGE1_CURVE_STYLE.rsp.color}` }} />;
}