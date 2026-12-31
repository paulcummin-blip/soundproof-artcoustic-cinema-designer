// Stage1DetailedAnalysis.jsx
// ---------------------------------------------------------------------------
// The collapsed-by-default "Detailed acoustic analysis" for the acoustician,
// arranged as five compact elements:
//   1. Acoustic suitability by arrangement (aligned values, restrained bars)
//   2. 20-80 Hz screening comparison
//   3. Primary seat response quality, kept distinct from seating consistency
//      (a row of element 1)
//   4. How ADI weighs an additional subwoofer location
//   5. Limiting frequencies, thresholds and methodology, on demand
// Presentation only: every figure is evidence the options already carry, and no
// criterion, threshold, ranking, recommendation or RP22 grade is changed.
// ---------------------------------------------------------------------------

import React from "react";
import Stage1ComparisonTable from "./Stage1ComparisonTable";
import Stage1SuitabilityStrip from "./Stage1SuitabilityStrip";
import Stage1ScreeningComparison from "./Stage1ScreeningComparison";
import Stage1AcousticObservations from "./Stage1AcousticObservations";
import Stage1ImprovementComparison from "./Stage1ImprovementComparison";
import Stage1MethodologyOnDemand from "./Stage1MethodologyOnDemand";
import { buildSuitabilityModel, buildScreeningModel } from "./stage1DetailedAnalysisModel";

export default function Stage1DetailedAnalysis({ options, seatingPositions, searchOnly, roomDims, comparisonTable = false, children }) {
  const list = (options || []).filter(Boolean);
  if (!list.length) return null;
  const suitability = buildSuitabilityModel(list, seatingPositions, roomDims);
  const screening = buildScreeningModel(list);
  return (
    <details className="group border-t border-[#E7E4DF] pt-3" data-stage1-detailed-analysis="true">
      <summary className="flex cursor-pointer list-none items-center gap-2 text-[12px] font-medium text-[#625143] hover:text-[#213428] [&::-webkit-details-marker]:hidden">
        <span className="inline-block text-[10px] transition-transform group-open:rotate-90">▸</span>
        Detailed acoustic analysis{searchOnly ? " · ADI search results" : ""}
      </summary>
      <div className="mt-5 space-y-6">
        <p className="text-[12px] text-muted-foreground">These are placement-stage predictions using the existing Artcoustic seating targets and RP22 P19 reference criterion. Product selection, installation and calibration determine the final assessed performance.</p>
        {comparisonTable && <Stage1ComparisonTable options={list} seatingPositions={seatingPositions} roomDims={roomDims} />}
        {children}
        <Stage1SuitabilityStrip model={suitability} />
        <Stage1AcousticObservations suitability={suitability} screening={screening} />
        <Stage1ScreeningComparison model={screening} />
        <Stage1ImprovementComparison options={list} />
        <Stage1MethodologyOnDemand options={list} suitability={suitability} />
      </div>
    </details>
  );
}