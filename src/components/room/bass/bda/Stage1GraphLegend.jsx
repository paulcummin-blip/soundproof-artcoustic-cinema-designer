// Stage1GraphLegend.jsx
// Shared legend for the Stage 1 response graphs and layout plans, shown once in
// the detailed analysis instead of under every card.

import React from "react";
import { spreadSwatchStyle } from "./stage1GraphStyle";

export default function Stage1GraphLegend() {
  return (
    <div className="space-y-1.5 text-[11px] text-[#625143]" data-stage1-graph-legend="true">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-[1.5px] w-4 bg-[#213428]" />RSP
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block w-4 border-t border-dashed border-[#625143]" />Primary avg
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-[6px] w-4" style={spreadSwatchStyle("primary")} />Primary spread
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-[6px] w-4" style={spreadSwatchStyle("secondary")} />Secondary spread
        </span>
      </div>
      <p>Predicted relative room response · not product-specific SPL.</p>
      <p>Layout plans: squares show seats, the blue ring shows the RSP, dark circles show subwoofers.</p>
    </div>
  );
}