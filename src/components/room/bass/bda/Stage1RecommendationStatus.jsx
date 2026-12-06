// Stage1RecommendationStatus.jsx
// ADI-03: recommendation verdict for one Stage 1 card. Provisional Artcoustic
// recommendation criteria, model-independent; never presented as RP22 grades.

import React from "react";

const STYLES = {
  recommended: { label: "Recommended", cls: "bg-[#213428] text-white" },
  not_recommended: { label: "Not Recommended", cls: "bg-[#8A2A1B] text-white" },
  unable: { label: "Unable to Assess", cls: "bg-[#B7791F] text-white" },
};

export default function Stage1RecommendationStatus({ recommendation }) {
  if (!recommendation) return null;
  const style = STYLES[recommendation.status] || STYLES.unable;
  const band = recommendation.band;
  return (
    <div className="mt-1.5" data-recommendation-status={recommendation.status}>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${style.cls}`}>{style.label}</span>
        {recommendation.preferred && (
          <span className="rounded-full border border-[#213428] px-2 py-0.5 text-[10px] font-semibold text-[#213428]">
            Preferred practical solution
          </span>
        )}
      </div>
      {recommendation.reasons?.length > 0 && (
        <ul className="mt-1 space-y-0.5 text-[10px] leading-snug text-[#4A230F]">
          {recommendation.reasons.map((reason, i) => <li key={i}>{reason}</li>)}
        </ul>
      )}
      <p className="mt-1 text-[9px] leading-snug text-[#8A7B6A]">
        Provisional Artcoustic qualification{band ? `, ${band.startHz}–${band.endHz} Hz` : ""}, model-independent. Not an RP22 grade.
        P14, P18, P19 and P20 are confirmed for your chosen subwoofer.
      </p>
    </div>
  );
}