// Stage1AssessmentSummary.jsx
// One concise conclusion (one or two sentences) beneath the comparison: what ADI
// recommends, or the best available result. The figures live in the comparison
// table and the room-specific notes in the Detailed acoustic analysis, so nothing
// is stated twice. The advanced bass optimisation advisory is kept for when no
// arrangement meets the RSP and Primary criteria. Presentation only.

import React from "react";
import Stage1ChallengingRoomAdvisory from "./Stage1ChallengingRoomAdvisory";
import { showChallengingRoomAdvisory } from "./stage1RecommendationVerdict";
import { buildAssessmentSummary, conciseAssessmentLines, preferredComparisonQuantity, seatingTradeOffAdvice } from "./stage1AssessmentSummary";
import { buildComparisonModel } from "./stage1ComparisonModel";
import { presentationStateOf } from "./stage1PresentationState";

export default function Stage1AssessmentSummary({ options, seatingPositions }) {
  const primaryMet = (options || []).some((o) => presentationStateOf(o) === "primary");
  const advisory = showChallengingRoomAdvisory(options) && !primaryMet;
  const lines = conciseAssessmentLines(buildAssessmentSummary(options, seatingPositions), advisory);
  const model = buildComparisonModel(options, seatingPositions);
  const quantity = preferredComparisonQuantity(model);
  const specific = seatingTradeOffAdvice(model);
  const lead = quantity != null && lines[0]?.match(/^ADI recommends (\d+ subwoofers?)([.,])/);
  const title = lead ? `I recommend ${lead[1]}` : null;
  const rest = lead && lead[2] === "," ? lines[0].slice(lead[0].length).trim().replace(/^which /, "They ") : "";
  const correctedRest = quantity === 1 ? rest.replace(/^They /, "It ") : rest;
  // Retain any primary-seat qualification caveat and the existing advisory.
  const explanation = title ? [correctedRest, specific || lines.slice(1).join(" ")].filter(Boolean).join(" ") : lines.join(" ");
  if (!lines.length && !advisory) return null;
  return (
    <div className="space-y-1.5 pt-1" data-stage1-assessment="true">
      {lines.length > 0 && (title ? (
        <div className="rounded-lg border border-[#D8E3DA] bg-[#F2F6F2] px-5 py-4" data-adi-preferred-quantity={quantity}>
          <div className="text-[11px] font-semibold tracking-wide text-[#3F6B52]">ADI recommendation</div>
          <h4 className="mt-1 text-[18px] font-semibold leading-tight text-[#213428]">{title}</h4>
          {explanation && <p className="mt-2 text-[13px] leading-relaxed text-[#3E4349]">{explanation}</p>}
        </div>
      ) : (
        <p className="text-[13px] leading-relaxed text-[#3E4349]">{explanation}</p>
      ))}
      {advisory && <Stage1ChallengingRoomAdvisory />}
    </div>
  );
}