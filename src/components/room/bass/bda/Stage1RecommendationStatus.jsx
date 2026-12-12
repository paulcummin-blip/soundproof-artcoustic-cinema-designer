// Stage1RecommendationStatus.jsx
// ADI-03: recommendation status for one Stage 1 card: a single quiet label.
// The label is one of four descriptive states derived from the existing
// evidence (stage1PresentationState): Good performance, Good performance at
// primary seating, Could be improved, Not yet assessed. They are acoustic design
// advice, not a certificate: not RP22 grades, and they change no qualification. Provisional
// Artcoustic criteria, model-independent. The reasons and ranking text live in
// the shared detailed analysis, and the comparison table shows the figures.
// Subwoofer quantity never influences a state.

import React from "react";
import { presentationStateOfRecommendation, presentationDetailOfRecommendation, PRESENTATION_LABEL } from "./stage1PresentationState";

const STATE_CLASS = {
  recommended: "text-[#3F6B52]",
  primary: "text-[#3F6B52]",
  optimise: "text-[#8C6D2F]",
  unable: "text-[#8C6D2F]",
};

function tierOf(recommendation) {
  if (recommendation.tier) return recommendation.tier;
  if (recommendation.status === "recommended") return "recommended";
  if (recommendation.status === "not_recommended") return "less_suitable";
  return "unable";
}

export default function Stage1RecommendationStatus({ recommendation }) {
  if (!recommendation) return null;
  const state = presentationStateOfRecommendation(recommendation);
  const detail = state === "primary" ? "" : presentationDetailOfRecommendation(recommendation);
  return (
    <div
      className="mt-1 min-h-[20px] text-[12px] font-medium"
      data-recommendation-status={recommendation.status}
      data-recommendation-tier={tierOf(recommendation)}
      data-recommendation-state={state}
    >
      <span className={STATE_CLASS[state]}>{PRESENTATION_LABEL[state]}</span>
      {detail && <div className="text-[10px] font-normal leading-snug text-[#8A7B6A]" data-recommendation-detail="true">{detail}</div>}
    </div>
  );
}