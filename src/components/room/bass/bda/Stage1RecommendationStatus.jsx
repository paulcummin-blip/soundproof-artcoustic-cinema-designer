// Stage1RecommendationStatus.jsx
// ADI-03: recommendation verdict for one Stage 1 card. Provisional Artcoustic
// recommendation criteria, model-independent; never presented as RP22 grades.
// ADI-03B: a concise one-line reason built from the card's own qualification
// values. The common criteria text is shown once beneath all cards.

import React from "react";
import { buildVerdictSummary, buildPreferenceText } from "./stage1QualificationDisplay";

const STYLES = {
  recommended: { label: "Recommended", cls: "bg-[#213428] text-white" },
  not_recommended: { label: "Not Recommended", cls: "bg-[#8A2A1B] text-white" },
  unable: { label: "Unable to Assess", cls: "bg-[#B7791F] text-white" },
};

export default function Stage1RecommendationStatus({ recommendation }) {
  if (!recommendation) return null;
  const style = STYLES[recommendation.status] || STYLES.unable;
  const summary = buildVerdictSummary(recommendation);
  const preference = recommendation.preferred ? buildPreferenceText(recommendation) : "";
  return (
    <div className="mt-1.5 min-h-[58px]" data-recommendation-status={recommendation.status}>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${style.cls}`}>{style.label}</span>
        {recommendation.preferred && (
          <span className="rounded-full border border-[#213428] px-2 py-0.5 text-[10px] font-semibold text-[#213428]">
            Preferred practical solution
          </span>
        )}
      </div>
      {summary && <p className="mt-1 text-[10px] leading-snug text-[#4A230F]">{summary}</p>}
      {preference && <p className="mt-0.5 text-[10px] leading-snug text-[#213428]">{preference}</p>}
    </div>
  );
}