// CalculatedImprovementOptions.jsx
// ---------------------------------------------------------------------------
// Safe, measurably better results the run calculated but did not recommend for
// application (no RP22 level change, or under the physical-change bar). They are
// engineering information: there is no Apply control here and nothing has been
// changed. Recommendation and the explicit Apply flow are unaffected.
// ---------------------------------------------------------------------------

import React from "react";
import { deviationText, levelText } from "./optimiserWholeNumberDb.js";
import { buildCalculatedImprovementPursuit } from "./calculatedImprovementPursuit.js";
import { formatP19P20DeltaText } from "@/components/utils/rp22/resolveRp22DesignValue";

function line(label, before, after, gainDb) {
  const b = deviationText(before?.db);
  const a = deviationText(after?.db);
  if (!b || !a) return null;
  const gain = formatP19P20DeltaText(gainDb);
  const lvl = before?.level != null && after?.level != null
    ? ` · ${levelText(before.level)} → ${levelText(after.level)}` : "";
  return `${label} ${b} → ${a}${lvl}${gain && gainDb > 0 ? ` (improves by ${gain})` : ""}`;
}

function Option({ option }) {
  const p20 = line("P20", { db: option.before?.p20Db, level: option.before?.p20Level },
    { db: option.after?.p20Db, level: option.after?.p20Level }, option.improvement?.p20Db);
  const p19 = line("P19", { db: option.before?.p19Db, level: option.before?.p19Level },
    { db: option.after?.p19Db, level: option.after?.p19Level }, option.improvement?.p19Db);
  const changes = [option.change, ...(option.tuningChanges || [])].filter(Boolean);
  return (
    <div className="border-t border-[#EFEDE8] pt-1 first:border-t-0 first:pt-0" data-calculated-improvement="true">
      <div className="flex flex-wrap items-baseline gap-1.5">
        <span className="font-semibold text-[#1B1A1A]">{option.kindLabel}</span>
        <span className="rounded-full border border-[#C1B6AD] bg-[#F1F0EE] px-2 py-0.5 text-[10px] text-[#4A230F]">
          Calculated improvement
        </span>
      </div>
      {changes.length > 0 && <div className="text-[#625143]">{changes.join(" · ")}</div>}
      {p20 && <div className="text-[#1B1A1A]">{p20}</div>}
      {p19 && <div className="text-[#1B1A1A]">{p19}</div>}
      <div className="text-[#625143]">
        {option.qualification?.met
          ? "Every seat would be within the provisional seat limit."
          : `${option.qualification?.seatsBeyondLimit?.length || 0} seat(s) would still be beyond the provisional seat limit.`}
      </div>
      <div className="text-[#8B7F76]">{option.notRecommendedReason}</div>
      <div className="mt-0.5 text-[#3E4349]" data-calculated-improvement-pursuit="true">
        <span className="font-semibold">To pursue it manually:</span>
        <ul className="ml-4 list-disc text-[#625143]">
          {buildCalculatedImprovementPursuit(option).map((step) => <li key={step}>{step}</li>)}
        </ul>
      </div>
    </div>
  );
}

export default function CalculatedImprovementOptions({ options = [], className = "" }) {
  if (!Array.isArray(options) || options.length === 0) return null;
  return (
    <div className={`rounded-md border border-[#E3D9C6] bg-[#FAF7F0] p-2.5 ${className}`} data-calculated-improvements="true">
      <div className="text-[10px] font-semibold tracking-wide text-[#3E4349]">CALCULATED IMPROVEMENT OPTIONS</div>
      <div className="mt-0.5 text-[10px] text-[#8B7F76] leading-relaxed">{options[0].notAppliedReason}</div>
      <div className="mt-1 space-y-1 text-[11px] leading-relaxed">
        {options.map((option, index) => <Option key={option.candidateId || index} option={option} />)}
      </div>
    </div>
  );
}