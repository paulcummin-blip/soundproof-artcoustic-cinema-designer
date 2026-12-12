// Stage1SeatLegend.jsx
// One discreet legend shared by every Stage 1 layout card. Shown only when at
// least one seat carries an assessment. The explanation and technical criteria
// live in the "i" tooltip beside "Choose Subwoofer Layout".

import React from "react";
import { SeatMarkIcon } from "./Stage1SeatMarks";

export default function Stage1SeatLegend() {
  return (
    <div
      className="flex flex-wrap items-center justify-center gap-x-6 gap-y-1 border-t border-[#EFEDE8] pt-3 text-[11px] text-[#625143]"
      data-stage1-seat-legend="true"
    >
      <span><SeatMarkIcon kind="meets" /> Good consistency</span>
      <span><SeatMarkIcon kind="below" /> Needs improvement</span>
    </div>
  );
}