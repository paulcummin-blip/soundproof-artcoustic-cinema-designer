// stage1SearchProgress.js
// Live evidence of a running Stage 1 placement search, for the dealer-facing status.
//
// The count is the number of DISTINCT physical arrangements whose evaluation has
// actually completed (same permutation-invariant identity the final statement
// uses). It is only ever advanced by a genuine completed evaluation: never timed,
// estimated or simulated. Refinement re-evaluates arrangements already counted,
// so it adds nothing; it only changes the phase.
//
// Emission is throttled (leading edge, no timers) so progress reporting adds no
// measurable work to the search. A phase change always emits, so the count shown
// at the end of each phase is exact.

import { buildPhysicalArrangementFingerprint } from "./stage1PhysicalArrangementFingerprint";

export const STAGE1_SEARCH_PHASES = Object.freeze({
  EVALUATING: "evaluating",
  EXPLORING: "exploring",
  REFINING: "refining",
  FINALISING: "finalising",
});

export const STAGE1_PROGRESS_INTERVAL_MS = 250;

export function createStage1SearchProgress({
  emit,
  intervalMs = STAGE1_PROGRESS_INTERVAL_MS,
  now = () => Date.now(),
}) {
  const seen = new Set();
  let phase = null;
  let lastEmitAt = -Infinity;

  const publish = (force) => {
    const at = now();
    if (!force && at - lastEmitAt < intervalMs) return;
    lastEmitAt = at;
    if (typeof emit === "function") emit({ evaluatedCount: seen.size, phase });
  };

  return {
    /** A completed evaluation. Failed or incomplete evaluations (null) are not counted. */
    record(quantity, evaluated) {
      if (!evaluated) return;
      const key = `${quantity}|${buildPhysicalArrangementFingerprint(evaluated)}`;
      if (seen.has(key)) return;
      seen.add(key);
      publish(false);
    },
    setPhase(next) {
      if (next === phase) return;
      phase = next;
      publish(true);
    },
    snapshot() {
      return { evaluatedCount: seen.size, phase };
    },
  };
}