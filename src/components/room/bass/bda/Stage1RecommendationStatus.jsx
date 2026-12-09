// Stage1RecommendationStatus.jsx
// ADI-03: recommendation verdict for one Stage 1 card. Provisional Artcoustic
// recommendation criteria, model-independent; never presented as RP22 grades.
// ADI-03B: a concise one-line reason built from the card's own qualification
// values. The common criteria text is shown once beneath all cards.
// Tiers follow the acoustic ranking alone: Best Performing (highest rank among
// those that qualify), Recommended (qualifies), Best Available (highest rank
// when the acoustic criteria are NOT met), Less Suitable and Unable to Assess.
// Subwoofer quantity never influences a tier.

import React from "react";
import { buildVerdictSummary, buildRankingText } from "./stage1QualificationDisplay";

const TIER_STYLES = {
  best_performing: { label: "Best Performing", cls: "bg-[#213428] text-white" },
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
  const ranking = buildRankingText(recommendation);
  return (
    <div className="mt-1.5 min-h-[58px]" data-recommendation-status={recommendation.status} data-recommendation-tier={tier}>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${style.cls}`}>{style.label}</span>
      </div>
      {summary && <p className="mt-1 text-[10px] leading-snug text-[#4A230F]">{summary}</p>}
      {ranking && <p className="mt-0.5 text-[10px] leading-snug text-[#213428]" data-stage1-ranking-text="true">{ranking}</p>}
    </div>
  );
}