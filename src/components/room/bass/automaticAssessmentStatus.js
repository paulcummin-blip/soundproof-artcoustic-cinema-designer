// automaticAssessmentStatus.js
// ---------------------------------------------------------------------------
// ADI Stage E — pure decisions that let the dealer interface stay free of
// routine calculation controls without ever leaving the designer stranded.
//
// The automatic workflow (Stage A–D) owns every routine calculation. These
// helpers only answer: "has the automatic path genuinely stopped short, so a
// discreet Retry Assessment is the designer's way forward?" They calculate
// nothing, hold no state and change no engineering value.
// ---------------------------------------------------------------------------

import { BASS_AUTHORITY_STATE } from "./bassAuthorityState.js";

/** How long a stalled automatic assessment must persist before Retry is offered. */
export const RETRY_ASSESSMENT_GRACE_MS = 3000;

export const RETRY_ASSESSMENT_LABEL = "Retry Assessment";

/**
 * The automatic bass assessment has genuinely stopped short: its inputs are
 * valid, nothing is running, no current result exists, and the automatic
 * effect will not act again by itself. That is either
 *   • the one automatic attempt for this design + objective already finished
 *     without producing a current result (a genuine calculation failure), or
 *   • a restored saved design whose stored result is outdated: opening a saved
 *     design is a restoration and never rewrites its evidence on its own.
 * Transient waits (designer interacting, higher priority work) are NOT stalled.
 */
export function resolveAssessmentStalled(i = {}) {
  if (!i.isProjectHydrationReady || !i.targetKey || !i.canCalculate) return false;
  if (i.manualAnalysisRequest || i.calculationInProgress) return false;
  if (i.cachedContract || i.completedContractMatches) return false;
  if (i.autoAttemptedForIdentity) return true;
  return !!i.hasPublishedContract && !i.designChangedThisSession;
}

const OUTDATED = new Set([
  BASS_AUTHORITY_STATE.NEEDS_CALCULATION,
  BASS_AUTHORITY_STATE.UPDATE_REQUIRED,
]);

/**
 * What the bass band offers the designer. Normal use: only a discreet Retry
 * Assessment, and only when the automatic path has stalled on an outdated
 * result. Engineering Mode additionally keeps the manual diagnostic control.
 */
export function resolveAssessmentActions({
  stateCode = null, stalled = false, canCalculate = false, calculating = false,
  readOnly = false, engineeringMode = false, stalledForMs = 0,
} = {}) {
  const actionable = !readOnly && canCalculate && !calculating;
  const showRetry = actionable
    && stalled
    && OUTDATED.has(stateCode)
    && stalledForMs >= RETRY_ASSESSMENT_GRACE_MS;
  return { showRetry, showManualCalculate: engineeringMode && !readOnly };
}

/**
 * The automatic optimisation did not (or can not) run by itself, so a discreet
 * recovery action is justified:
 *   • the design is a restoration (never optimised just because it was opened),
 *   • or its one automatic run was declined by the designer / ran out of attempts.
 */
export function electronicRecoveryNeeded({ reason = null, record = null, maxAttempts = 2 } = {}) {
  if (reason === "restored_design") return true;
  if (!record) return false;
  if (record.state === "declined") return true;
  return record.state === "released" && (record.attempts || 0) >= maxAttempts;
}

/**
 * Optimiser stops that are expected parts of the automatic programme — a design
 * that moved on during a run, or a baseline that was not yet current — and so
 * are never System Health failures.
 */
export const EXPECTED_OPTIMISER_STOP = Object.freeze({
  SUPERSEDED: "superseded",
  BLOCKED: "blocked",
});

export function isExpectedOptimiserStop(failureKind) {
  return failureKind === EXPECTED_OPTIMISER_STOP.SUPERSEDED
    || failureKind === EXPECTED_OPTIMISER_STOP.BLOCKED;
}