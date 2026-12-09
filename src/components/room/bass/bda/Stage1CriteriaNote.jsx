// Stage1CriteriaNote.jsx
// ADI-03B: the common qualification criteria and the Stage 1 explanatory note,
// shown once beneath all three recommendation cards.

import React from "react";
import {
  PROVISIONAL_P20_LIMIT_DB,
  QUALIFICATION_BAND_START_HZ,
  QUALIFICATION_BAND_END_HZ,
} from "@/components/room/bass/stage1/stage1AcousticQualification";
import { p19LimitWholeDb } from "./stage1QualificationDisplay";

export default function Stage1CriteriaNote() {
  return (
    <div className="space-y-1.5 text-[11px] leading-relaxed text-[#8B8378]" data-stage1-guidance-note="true">
      <p data-stage1-criteria="true">
        <span className="font-semibold text-[#625143]">Artcoustic provisional qualification, {QUALIFICATION_BAND_START_HZ}–{QUALIFICATION_BAND_END_HZ} Hz, model-independent.</span>{" "}
        The RSP must stay within RP22 P19 Level 1 of the target (±{p19LimitWholeDb()} dB). Every Primary and Secondary seat must stay within ±{PROVISIONAL_P20_LIMIT_DB} dB of the RSP after a shared correction; this seat limit is an Artcoustic provisional criterion, not an RP22 grade.
        Deviations are shown to the nearest whole dB, but qualification uses the unrounded values: a result shown at a limit is marked when it is just above it.
        Arrangements are ranked on this acoustic evidence alone: the worse of RSP and Primary deviation, then Primary, then Secondary. Subwoofer quantity does not affect the ranking, and Best Available means the acoustic criteria are not met.
        The shaded band on each graph is the seat-to-seat spread, which is different from an individual seat's deviation from the RSP.
      </p>
      <p>
        Stage 1 identifies the most promising subwoofer arrangements based on predicted acoustic performance. Final performance will depend on the selected subwoofers and their installed positions. The full bass calculation provides a more detailed, product-specific assessment.
      </p>
    </div>
  );
}