// Stage1ChallengingRoomAdvisory.jsx
// ADI-02: a single, short advisory shown beneath the Stage 1 comparison only when
// the calculated evidence shows no arrangement qualifies. Advisory only: no
// performance from these technologies is predicted or credited anywhere in the
// simulation or the RP22 assessment (stated in the sentence itself). The
// room-specific detail from the best available arrangement's own recorded
// evidence sits in the Detailed acoustic analysis.

import React from "react";

export default function Stage1ChallengingRoomAdvisory() {
  return (
    <p className="text-[13px] leading-relaxed text-[#3E4349]" data-stage1-challenging-advisory="true">
      Artcoustic recommends considering advanced bass optimisation such as Dirac Live ART or Trinnov WaveForming, which is not included in this simulation or the RP22 assessment.
    </p>
  );
}