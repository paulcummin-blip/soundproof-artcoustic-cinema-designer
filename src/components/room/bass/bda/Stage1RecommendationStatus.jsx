// Stage1RecommendationStatus.jsx
// ADI-03: recommendation verdict for one Stage 1 card. Provisional Artcoustic
// recommendation criteria, model-independent; never presented as RP22 grades.
// ADI-03B: a concise one-line reason built from the card's own qualification
// values. The common criteria text is shown once beneath all cards.
// ADI-02: tiers distinguish Preferred, Recommended, Best Available (acoustic
// criteria NOT met), Less Suitable and Unable to Assess.

import React from "react";
import { buildVerdictSummary, buildPreferenceText } from "./stage1QualificationDisplay";

const TIER_STYLES = {
  preferred: { label: "Preferred", cls: "bg-[#213428] text-white" },
  recommended: { label: "Recommended", cls: "bg-[#3F6B4F] text-white" },
  best_available: { label: "Best Available", cls: "bg-[#8A5A14] text-white" },
  less_suitable: { label: "Less Suitable", cls: "bg-[#6B6459] text-white" },
  unable: { label: "Unable to Assess", cls: "bg-[#B7791F] text-white" },
};

function tierOf(recommendation) {
  if (recommendation.tier) return recommendation.tier;
  if (recommendation.status === "recommended") return "recommended";
  if (recommendation.status === "not_recommended") return "less_suitable";
  return "unable";
}

export default function Stage1RecommendationStatus({ recommendation }) {
  if (!recommendation) return null;
  const tier = tierOf(recommendation);
  const style = TIER_STYLES[tier] || TIER_STYLES.unable;
  const summary = buildVerdictSummary(recommendation);
  const preference = recommendation.preferred || tier === "best_available" ? buildPreferenceText(recommendation) : "";
  return (
    <div className="mt-1.5 min-h-[58px]" data-recommendation-status={recommendation.status} data-recommendation-tier={tier}>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${style.cls}`}>{style.label}</span>
        {tier === "preferred" && (
          <span className="text-[10px] font-semibold text-[#213428]">Preferred practical solution</span>
        )}
      </div>
      {summary && <p className="mt-1 text-[10px] leading-snug text-[#4A230F]">{summary}</p>}
      {preference && <p className="mt-0.5 text-[10px] leading-snug text-[#213428]">{preference}</p>}
    </div>
  );
}