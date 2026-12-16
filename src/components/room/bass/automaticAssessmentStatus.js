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
 * valid, nothing is running, no current result exists, and the one automatic
 * attempt for this design + objective already finished without producing a
 * current result (a genuine failure or a deliberate cancellation).
 *
 * A confirmed miss can also be stranded before queue admission. The grace
 * period only reveals a control. It never cancels an active calculation.
 * Transient waits (designer interacting, higher priority work, a restoration
 * still being verified) are not stalled either.
 */
export function resolveAssessmentStalled(i = {}) {
  if (!i.isProjectHydrationReady || !i.targetKey || !i.canCalculate) return false;
  if (i.manualAnalysisRequest || i.calculationInProgress) return false;
  if (i.cachedContract || i.completedContractMatches) return false;
  if (i.restorationUnavailable || i.targetCacheHydrated === false || i.selectionBlocked || i.equivalentInFlight) return false;
  return !!i.autoAttemptedForIdentity || !!i.restoredOutdated;
}

const OUTDATED = new Set([
  BASS_AUTHORITY_STATE.NEEDS_CALCULATION,
  BASS_AUTHORITY_STATE.UPDATE_REQUIRED,
  BASS_AUTHORITY_STATE.PREVIEW_ONLY,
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
 * The automatic optimisation will not run again by itself, so a discreet
 * recovery action is justified: its one automatic run was declined by the
 * designer, or it ran out of attempts. A saved design that has simply not been
 * optimised yet is NOT recovery: the optimisation completes automatically.
 */
export function electronicRecoveryNeeded({ record = null, maxAttempts = 2 } = {}) {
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