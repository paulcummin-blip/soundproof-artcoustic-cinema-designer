// Stage1ChallengingRoomAdvisory.jsx
// ADI-02: a single, short advisory shown beneath the Stage 1 cards only when the
// calculated evidence shows no arrangement qualifies. Advisory only: no
// performance from these technologies is predicted or credited anywhere in the
// simulation or the RP22 assessment. The room-specific detail from the best
// available arrangement's own recorded evidence sits in the Detailed acoustic
// analysis.

import React from "react";

export default function Stage1ChallengingRoomAdvisory() {
  return (
    <p className="rounded-md border border-[#E3D9C6] bg-[#FAF7F0] px-3 py-2 text-[12px] leading-relaxed text-[#625143]" data-stage1-challenging-advisory="true">
      Bass consistency across the listening area is particularly challenging in this room. Artcoustic recommends considering advanced bass optimisation such as Dirac Live ART or Trinnov WaveForming. No performance from these technologies is included in this simulation or the RP22 assessment.
    </p>
  );
}