// Stage1AssessmentSummary.jsx
// One concise, room-specific engineering summary beneath the comparison. When
// no arrangement qualifies, the existing constructive guidance follows it
// unchanged. Presentation only.

import React from "react";
import Stage1ChallengingRoomAdvisory from "./Stage1ChallengingRoomAdvisory";
import { showChallengingRoomAdvisory } from "./stage1RecommendationVerdict";
import { buildStage1RoomGuidance } from "./stage1RoomGuidance";
import { buildAssessmentSummary } from "./stage1AssessmentSummary";

export default function Stage1AssessmentSummary({ options, seatingPositions }) {
  const lines = buildAssessmentSummary(options, seatingPositions);
  const advisory = showChallengingRoomAdvisory(options);
  if (!lines.length && !advisory) return null;
  return (
    <div className="space-y-3" data-stage1-assessment="true">
      {lines.length > 0 && (
        <p className="text-[13px] leading-relaxed text-[#3E4349]">{lines.join(" ")}</p>
      )}
      {advisory && <Stage1ChallengingRoomAdvisory guidance={buildStage1RoomGuidance(options)} />}
    </div>
  );
}