// Stage1SearchStatus.jsx
// Compact, understated status shown while ADI is still discovering subwoofer
// placements. The figure is the real number of distinct arrangements whose
// evaluation has completed; there is no percentage, estimate or animation.

import React from "react";

const PHASE_LABELS = {
  evaluating: "Evaluating subwoofer locations…",
  exploring: "Exploring additional locations…",
  refining: "Refining promising arrangements…",
  finalising: "Finalising recommendations…",
};

export default function Stage1SearchStatus({ progress }) {
  const label = PHASE_LABELS[progress?.phase];
  if (!label) return null;
  const count = Number(progress.evaluatedCount) || 0;
  return (
    <p
      className="mt-1.5 text-[12px] text-[#625143]"
      role="status"
      aria-live="off"
      data-stage1-search-progress={progress.phase}
    >
      {label}
      {count > 0 && (
        <span className="ml-2 text-[#8A7B6A]">
          <span className="font-semibold tabular-nums text-[#1B1A1A]">{count.toLocaleString("en-GB")}</span>
          {count === 1 ? " arrangement evaluated" : " arrangements evaluated"}
        </span>
      )}
    </p>
  );
}