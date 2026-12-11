// Stage1ChallengingRoomAdvisory.jsx
// ADI-02: single advisory shown beneath the Stage 1 cards only when the
// calculated evidence shows no arrangement qualifies. Advisory only: no
// performance from these technologies is predicted or credited anywhere in the
// simulation or the RP22 assessment. Optional room-specific lines come from the
// best available arrangement's own recorded evidence.

import React from "react";

export default function Stage1ChallengingRoomAdvisory({ guidance = [] }) {
  return (
    <div className="rounded-md border border-[#E3D9C6] bg-[#FAF7F0] px-3 py-2 text-[11px] leading-relaxed text-[#625143]" data-stage1-challenging-advisory="true">
      <p>
        Bass consistency across the listening area is particularly challenging in this project. ADI has identified the best available subwoofer arrangement. Artcoustic recommends considering advanced bass optimisation technologies such as Dirac Live ART or Trinnov WaveForming to further improve performance.
      </p>
      {guidance.length > 0 && (
        <p className="mt-1" data-stage1-room-guidance="true">{guidance.join(" ")}</p>
      )}
      <p className="mt-1 text-[10px] text-[#8B8378]">
        WaveForming relies on appropriate subwoofer quantities and placement. No additional performance from these technologies is included in this simulation or the RP22 assessment.
      </p>
    </div>
  );
}