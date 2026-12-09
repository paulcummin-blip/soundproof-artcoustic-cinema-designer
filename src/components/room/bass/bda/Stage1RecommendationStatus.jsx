// Stage1RecommendationStatus.jsx
// ADI-03: recommendation status for one Stage 1 card: a single quiet label.
// Provisional Artcoustic recommendation criteria, model-independent; never
// presented as RP22 grades. The reasons and ranking text live in the shared
// detailed analysis, and the comparison table shows the figures.
// Tiers: Recommended (every arrangement that qualifies; none is ranked above
// another), Best Available (highest acoustic rank when the criteria are NOT
// met), Less Suitable and Unable to Assess. Subwoofer quantity never influences
// a tier.

import React from "react";

const TIER_STYLES = {
  recommended: { label: "Recommended", cls: "text-[#3F6B52]" },
  best_available: { label: "Best Available", cls: "text-[#9A6A1F]" },
  less_suitable: { label: "Less Suitable", cls: "text-[#6B6459]" },
  unable: { label: "Unable to Assess", cls: "text-[#9A6A1F]" },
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
  return (
    <div className="mt-1 min-h-[20px] text-[12px] font-medium" data-recommendation-status={recommendation.status} data-recommendation-tier={tier}>
      <span className={style.cls}>{style.label}</span>
    </div>
  );
}