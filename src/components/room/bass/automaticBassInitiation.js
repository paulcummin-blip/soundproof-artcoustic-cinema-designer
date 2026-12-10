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
// contract is current (or whose target is cached) is never recalculated.
// ---------------------------------------------------------------------------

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
  if (i.isDragging || !i.userQuiet) return { run: false, reason: "user_interacting" };
  if (i.heavyActionRunning || i.stage2Updating) return { run: false, reason: "higher_priority_work" };
  // A design that has never been calculated needs its first result. A design
  // restored with a published (but not current) contract is recalculated only
  // once the designer has changed it in this session, so opening a saved design
  // never rewrites its evidence.
  const neverCalculated = !i.hasPublishedContract;
  if (neverCalculated || i.designChangedThisSession) return { run: true, reason: neverCalculated ? "first_calculation" : "design_changed" };
  return { run: false, reason: "restored_design_unchanged" };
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