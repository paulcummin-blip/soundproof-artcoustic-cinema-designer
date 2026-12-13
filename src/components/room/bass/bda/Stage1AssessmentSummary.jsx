// Stage1AssessmentSummary.jsx
// One concise conclusion (one or two sentences) beneath the comparison: what ADI
// recommends, or the best available result. The figures live in the comparison
// table and the room-specific notes in the Detailed acoustic analysis, so nothing
// is stated twice. The advanced bass optimisation advisory is kept for when no
// arrangement meets the RSP and Primary criteria. Presentation only.

import React from "react";
import Stage1ChallengingRoomAdvisory from "./Stage1ChallengingRoomAdvisory";
import { showChallengingRoomAdvisory } from "./stage1RecommendationVerdict";
import { buildAssessmentSummary, conciseAssessmentLines } from "./stage1AssessmentSummary";
import { presentationStateOf } from "./stage1PresentationState";

export default function Stage1AssessmentSummary({ options, seatingPositions }) {
  const primaryMet = (options || []).some((o) => presentationStateOf(o) === "primary");
  const advisory = showChallengingRoomAdvisory(options) && !primaryMet;
  const lines = conciseAssessmentLines(buildAssessmentSummary(options, seatingPositions), advisory);
  if (!lines.length && !advisory) return null;
  return (
    <div className="space-y-1.5 pt-1" data-stage1-assessment="true">
      {lines.length > 0 && (
        <p className="text-[13px] leading-relaxed text-[#3E4349]">{lines.join(" ")}</p>
      )}
      {advisory && <Stage1ChallengingRoomAdvisory />}
    </div>
  );
}