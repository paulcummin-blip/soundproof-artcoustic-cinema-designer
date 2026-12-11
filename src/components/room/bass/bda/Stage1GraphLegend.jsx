// Stage1GraphLegend.jsx
// Shared legend for the Stage 1 response graphs and layout plans, shown once in
// the detailed analysis instead of under every card.

import React from "react";
import { STAGE1_LEGEND_ENTRIES } from "./stage1GraphStyle";
import Stage1LegendSwatch from "./Stage1LegendSwatch";

export default function Stage1GraphLegend() {
  return (
    <div className="space-y-1.5 text-[11px] text-[#625143]" data-stage1-graph-legend="true">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
        {STAGE1_LEGEND_ENTRIES.map((entry) => (
          <span key={entry.key} className="flex items-center gap-1.5">
            <Stage1LegendSwatch swatch={entry.swatch} kind={entry.kind} />{entry.label}
          </span>
        ))}
      </div>
      <p>Lines show the average response of each seating group; shaded bands show the seat-to-seat spread.</p>
      <p>Predicted relative room response · not product-specific SPL.</p>
      <p>Layout plans: squares show seats, the blue ring shows the RSP, dark circles show subwoofers.</p>
    </div>
  );
}