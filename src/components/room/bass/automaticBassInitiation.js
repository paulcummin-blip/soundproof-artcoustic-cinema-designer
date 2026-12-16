// automaticBassInitiation.js
// ---------------------------------------------------------------------------
// ADI Stage B — pure decisions for the AUTOMATIC bass calculation.
//
// The calculation owner (BassBackgroundAnalysisOwner) already owns the one
// automatic-calculation effect. This module only answers two questions for it,
// from values it already holds. It calculates nothing and owns no state.
//
//   1. decideAutomaticBassCalculation — should the owner queue the selected
//      RP22 objective now, without the designer pressing Calculate?
//   2. decideSweepArming — may the existing P14 target sweep be armed now?
//
// Opening a saved design stays a restoration: a design whose published
// contract is current (or whose target is cached) is never recalculated. A
// restored design whose saved evidence is OUTDATED is an expected state, not a
// failure: once the restoration has been checked and found no current saved
// result, the assessment refreshes by itself.
// ---------------------------------------------------------------------------

// Both lists come from the canonical installed source adapter. Require
// exactly the same source ids, independent of their render order.
export function isProductSubstitution(before, after) {
  if (!before || !after || before === after) return false;
  const a = JSON.parse(before), b = JSON.parse(after);
  return a.length === b.length && a.length > 0
    && a.every(([id, model], i) => id && model && id === b[i][0] && b[i][1])
    && a.some(([, model], i) => model !== b[i][1]);
}

/**
 * @param {object} i
 * @returns {{ run: boolean, reason: string }}
 */
export function decideAutomaticBassCalculation(i = {}) {
  if (!i.canCalculate) return { run: false, reason: "inputs_not_ready" };
  if (i.manualAnalysisRequest || i.calculationInProgress) return { run: false, reason: "calculation_active" };
  if (i.cachedContract) return { run: false, reason: "target_cached" };
  if (i.completedContractMatches) return { run: false, reason: "current_result_exists" };
  if (i.alreadyAttempted) return { run: false, reason: "already_attempted_for_design" };
  const selectedProduct = i.productChanged === true && i.targetCacheHydrated === true;
  if (i.isDragging || i.pointerBusy || (!selectedProduct && !i.userQuiet)) return { run: false, reason: "user_interacting" };
  // Only the proactive recommendation owner may yield. Explicit searches,
  // transfers in progress and unclassified owners retain their existing gate.
  const recovering = i.restoredOutdated === true && i.targetCacheHydrated === true && !i.designChangedThisSession;
  const yieldPlacement = (selectedProduct || recovering) && String(i.stage2Owner || "").startsWith("bda-rec:");
  if (i.heavyActionRunning || (i.stage2Updating && !yieldPlacement)) return { run: false, reason: "higher_priority_work" };
  // The saved prepared results are still being read: a current saved result
  // must be found before anything is recalculated.
  if (i.targetCacheHydrated === false) return { run: false, reason: "restoration_pending" };
  if (selectedProduct) return { run: true, reason: "selected_product" };
  // A design that has never been calculated needs its first result.
  if (!i.hasPublishedContract) return { run: true, reason: "first_calculation" };
  if (i.designChangedThisSession) return { run: true, reason: "design_changed" };
  // A restored design: only once the saved evidence was checked against this
  // design and no current result exists is it refreshed. Until that verdict
  // (or when the check found a current result) the saved evidence is kept.
  if (i.restoredOutdated === true) return { run: true, reason: "restored_design_outdated" };
  return { run: false, reason: "restored_design_not_outdated" };
}

/**
 * The selected objective's result is available and current: the P14 target
 * sweep may be armed (the scheduler keeps the Stage A priority order and its
 * own idle / foreground gating).
 */
export function decideSweepArming(i = {}) {
  if (i.targetSweepArmed) return false;
  if (!i.canCalculate || !i.hasPublishedCurrentDesign) return false;
  if (i.manualAnalysisRequest || i.calculationInProgress) return false;
  if (i.isDragging || !i.userQuiet) return false;
  return true;
}
// Only a settled, different product selection or target ends a visit.
// A failed attempt on unchanged inputs still requires explicit recovery.
export function retainedForegroundAttempt(attempt, target, base, hydrated, productChanged) {
  if (!attempt || !hydrated || !target || !base || attempt === `${target}|${base}`) return attempt;
  return productChanged || !attempt.startsWith(`${target}|`) ? null : attempt;
}
