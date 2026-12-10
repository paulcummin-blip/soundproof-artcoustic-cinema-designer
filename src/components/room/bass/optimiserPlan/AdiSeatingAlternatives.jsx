// AdiSeatingAlternatives.jsx
// ---------------------------------------------------------------------------
// ADI Stage D — calculated seating movements, shown inline beside the ADI
// recommendation. Information only: the selected system is unchanged, seating
// is never moved here, and "Review seating" only opens the existing seating
// controls. Every value is read from the run's saved evidence.
// ---------------------------------------------------------------------------

import React from "react";
import { Armchair } from "lucide-react";
import useMeasurementUnit from "@/components/hooks/useMeasurementUnit";
import { requestReviewPrimarySeating } from "../bda/primarySeatingGuidance";
import {
  seatingMovementText,
  seatingParameterLines,
  seatingBenefitLines,
  seatingRemainingText,
} from "./seatingAlternativeCopy.js";

function Alternative({ alt, unit }) {
  return (
    <div className="border-t border-[#EFEDE8] pt-2 first:border-t-0 first:pt-0" data-seating-alternative="true">
      <div className="text-[12px] font-semibold text-[#1B1A1A]">{seatingMovementText(alt, unit)}</div>
      <div className="mt-0.5 text-[11px] leading-relaxed text-[#1B1A1A]">
        {seatingParameterLines(alt).map((line) => <div key={line}>{line}</div>)}
      </div>
      <div className="mt-0.5 text-[11px] leading-relaxed text-[#3E4349]">
        {seatingBenefitLines(alt).join(" ")}
      </div>
      <div className="mt-0.5 text-[11px] leading-relaxed text-[#625143]">{seatingRemainingText(alt)}</div>
    </div>
  );
}

export default function AdiSeatingAlternatives({ alternatives = [], className = "" }) {
  const { unit } = useMeasurementUnit();
  if (!Array.isArray(alternatives) || alternatives.length === 0) return null;
  return (
    <div className={`rounded-md border border-[#E3D9C6] bg-[#FAF7F0] p-2.5 ${className}`} data-adi-seating-alternatives="true">
      <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[#1B1A1A]">
        <Armchair className="h-3.5 w-3.5 text-[#213428]" />
        Seating alternative
      </div>
      <div className="mt-0.5 text-[11px] leading-relaxed text-[#625143]">
        Your selected system is unchanged. ADI also calculated a seating movement that could improve consistency across the listening area.
      </div>
      <div className="mt-1.5 space-y-2">
        {alternatives.map((alt, index) => <Alternative key={alt.candidateId || index} alt={alt} unit={unit} />)}
      </div>
      <div className="mt-1.5 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={requestReviewPrimarySeating}
          className="rounded-md bg-[#213428] px-3 py-1.5 text-[11px] font-semibold text-white transition-colors hover:bg-[#2A4434]"
        >
          Review seating
        </button>
        <span className="text-[10px] text-[#8B7F76]">{alternatives[0].notAppliedReason}</span>
      </div>
    </div>
  );
}