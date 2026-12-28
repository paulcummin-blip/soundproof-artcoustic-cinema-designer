// Stage1SeatLegend.jsx
// One discreet legend shared by every Stage 1 layout card. Shown only when at
// least one seat carries an assessment. The explanation and technical criteria
// live in the "i" tooltip beside "Choose Subwoofer Layout".

import React from "react";


export default function Stage1SeatLegend() {
  return (
    <div
      className="flex flex-wrap items-center justify-center gap-x-6 gap-y-1 border-t border-[#EFEDE8] pt-3 text-[11px] text-[#625143]"
      data-stage1-seat-legend="true"
    >
      <span className="flex items-center gap-1.5"><span className="h-3.5 w-3 rounded-full border-[1.5px] border-[#1B1A1A]" />Primary</span>
      <span className="flex items-center gap-1.5"><span className="h-3.5 w-3 rounded-full border border-[#89847E]" />Secondary</span>
      <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-[#213428]" />RSP</span>
    </div>
  );
}