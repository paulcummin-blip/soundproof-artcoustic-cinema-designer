// seatingAlternatives.js
// ---------------------------------------------------------------------------
// ADI Stage D — a seating movement the run calculated, kept as a separate,
// information-only option beside the recommendation.
//
// This is presentation policy, not a new search. The seating candidates are the
// ones the existing seating-offset search already confirmed with the canonical
// engine; the caller has already enforced validity, output (P14), hard-safety
// and protected Primary-seat safety. This module only:
//   - re-checks the candidate is genuinely better and gives nothing away
//     (the same assessCalculatedImprovement authority every option uses);
//   - states the movement, its direction and the before/after RP22 evidence
//     (P14, P18, P19, P20, the affected seats and their limiting frequencies).
//
// It never moves seating, never changes a threshold or grade, and never ranks by
// cost. The 6 dB seat limit is the existing provisional Artcoustic criterion.
//
// Pure: no React, no stores, no calculation.
// ---------------------------------------------------------------------------

import { assessCalculatedImprovement } from "./calculatedImprovementOptions.js";

export const SEATING_ALTERNATIVE_NOT_APPLIED =
  "Calculated for information. Your seating has not been moved and nothing has been saved.";

const finite = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

function level(value) {
  const n = finite(value);
  if (n != null) return Math.max(0, Math.min(4, n));
  const match = String(value || "").match(/^L([1-4])$/i);
  return match ? Number(match[1]) : null;
}

const p18Of = (result) => ({
  hz: finite(result?.achievedP18Hz ?? result?.achievedP18FrequencyHz),
  level: level(result?.achievedP18Level ?? result?.p18AchievedLevel),
});

/** Parameters whose RP22 performance level rises, stated as from → to. */
function levelImprovements(baseline, result, before, after) {
  const rows = [
    ["P14", level(baseline?.p14AchievedLevel), level(result?.p14AchievedLevel)],
    ["P18", p18Of(baseline).level, p18Of(result).level],
    ["P19", before.p19Level, after.p19Level],
    ["P20", before.p20Level, after.p20Level],
  ];
  return rows
    .filter(([, from, to]) => from != null && to != null && to > from)
    .map(([parameter, from, to]) => ({ parameter, from, to }));
}

/**
 * @param {object} baseline  the published Current result
 * @param {object} result    a confirmed seating candidate (candidateKind "seating")
 * @param {"material"|"below-materiality"} status  the run's own materiality verdict
 * @returns {object|null} the option, or null when it is unsafe, unchanged or not better
 */
export function describeSeatingAlternative(baseline, result, status) {
  const offsetMm = finite(result?.seatingOffsetMm);
  if (offsetMm == null || offsetMm === 0) return null;
  const option = assessCalculatedImprovement(baseline, result);
  if (!option) return null;

  const p14After = option.p14;
  return {
    candidateId: option.candidateId,
    kindLabel: "Seating position",
    offsetMm,
    direction: offsetMm < 0 ? "toward screen" : "away from screen",
    // The run's own verdict: material = it clears the physical recommendation bar.
    clearsRecommendationBar: status === "material",
    before: option.before,
    after: option.after,
    improvement: option.improvement,
    levelImprovements: levelImprovements(baseline, result, option.before, option.after),
    p14: {
      ...p14After,
      beforeLevel: level(baseline?.p14AchievedLevel),
      beforeDb: finite(baseline?.p14AchievedDb),
    },
    p18: {
      before: p18Of(baseline),
      after: p18Of(result),
      requiredHz: finite(result?.selectedP18RequiredExtensionHz ?? result?.requiredExtensionHz),
    },
    seats: option.seats,
    qualification: option.qualification,
    notAppliedReason: SEATING_ALTERNATIVE_NOT_APPLIED,
  };
}