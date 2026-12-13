// Stage1SelectionSummary.jsx
// The compact summary of the completed subwoofer-layout selection: quantity, a
// small plan of the selected locations (the existing Stage 1 plan component,
// passed in as `diagram`), a concise acoustic assessment, how many arrangements
// ADI evaluated, and a control to reopen the full comparison. Presentation only.

import React from "react";
import { ChevronDown } from "lucide-react";
import { SELECTION_STATE } from "./stage1SelectionPresentation";

const TITLES = { 1: "1 Subwoofer", 2: "2 Subwoofers", 3: "3 Subwoofers", 4: "4 Subwoofers" };
const TONE = {
  recommended: "text-[#3F6B52]",
  primary: "text-[#3F6B52]",
  optimise: "text-[#8C6D2F]",
  unable: "text-[#8C6D2F]",
};

// A div button rather than <button>: the comparison sits inside a read-only
// fieldset for shared projects, and reviewing it must stay possible there.
export function ToggleControl({ onToggle, children, className = "", ...rest }) {
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onToggle}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onToggle(); }
      }}
      className={`cursor-pointer select-none ${className}`}
      {...rest}
    >
      {children}
    </div>
  );
}

export default function Stage1SelectionSummary({ summary, diagram, onExpand }) {
  const { state, snapshot } = summary;
  const valid = state === SELECTION_STATE.VALID;
  const count = snapshot.candidateCount;
  return (
    <div
      className="flex flex-wrap items-center gap-4 rounded-lg border border-[#213428] bg-white p-3 shadow-[0_0_0_1px_#213428]"
      data-stage1-selection-summary={state}
    >
      <div className="w-24 shrink-0 [&_svg]:h-28">{diagram}</div>
      <div className="min-w-[200px] flex-1">
        <div className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[#625143]">Selected layout</div>
        <div className="text-[15px] font-semibold text-[#1B1A1A]" style={{ fontFamily: "Didact Gothic, sans-serif" }}>
          {TITLES[snapshot.quantity] || `${snapshot.quantity} Subwoofers`}
        </div>
        {snapshot.familyLabel && <div className="truncate text-[11px] text-[#8A7B6A]">{snapshot.familyLabel}</div>}
        {valid ? (
          <div className={`mt-1 text-[12px] font-medium ${TONE[snapshot.assessmentState] || "text-[#625143]"}`} data-selection-assessment="true">
            {snapshot.assessmentLabel}
          </div>
        ) : (
          <div className="mt-1 text-[12px] font-medium text-[#8C6D2F]" data-selection-reassess="true">
            {state === SELECTION_STATE.REASSESSING
              ? "Reassessment required. ADI is updating the assessment."
              : "Reassessment required. The room or seating has changed since this layout was assessed."}
          </div>
        )}
        {count && (
          <div className="mt-0.5 text-[11px] text-[#625143]" data-selection-evaluated="true">
            ADI evaluated {count} potential arrangements
          </div>
        )}
      </div>
      <ToggleControl
        onToggle={onExpand}
        aria-expanded={false}
        data-stage1-compare-layouts="true"
        className="inline-flex items-center gap-1.5 rounded-md border border-[#D9D5CE] px-3 py-2 text-[12px] font-medium text-[#1B1A1A] transition-colors hover:bg-[#F3F1EC]"
      >
        Compare layouts
        <ChevronDown className="h-3.5 w-3.5" />
      </ToggleControl>
    </div>
  );
}