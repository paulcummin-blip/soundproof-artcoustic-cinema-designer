// Stage1AssessmentSummary.jsx
// One concise, room-specific engineering summary beneath the comparison. It
// leads with the strengths of the design (the Reference Seating Position and
// Primary area), then states any remaining limitation. When RSP and Primary
// seating are met and only Secondary seating needs work, the existing
// room-specific guidance follows quietly; the challenging-room advisory is kept
// for when no arrangement meets the RSP and Primary criteria. Presentation only.

import React from "react";
import Stage1ChallengingRoomAdvisory from "./Stage1ChallengingRoomAdvisory";
import { showChallengingRoomAdvisory } from "./stage1RecommendationVerdict";
import { buildStage1RoomGuidance, buildSecondaryRoomGuidance } from "./stage1RoomGuidance";
import { buildAssessmentSummary } from "./stage1AssessmentSummary";
import { presentationStateOf } from "./stage1PresentationState";

export default function Stage1AssessmentSummary({ options, seatingPositions }) {
  const lines = buildAssessmentSummary(options, seatingPositions);
  const primaryMet = (options || []).some((o) => presentationStateOf(o) === "primary");
  const advisory = showChallengingRoomAdvisory(options) && !primaryMet;
  const secondaryGuidance = buildSecondaryRoomGuidance(options);
  if (!lines.length && !advisory) return null;
  return (
    <div className="space-y-3" data-stage1-assessment="true">
      {lines.length > 0 && (
        <p className="text-[13px] leading-relaxed text-[#3E4349]">{lines.join(" ")}</p>
      )}
      {secondaryGuidance.length > 0 && (
        <p className="text-[12px] leading-relaxed text-[#6B6459]" data-stage1-secondary-guidance="true">
          {secondaryGuidance.join(" ")}
        </p>
      )}
      {advisory && <Stage1ChallengingRoomAdvisory guidance={buildStage1RoomGuidance(options)} />}
    </div>
  );
}