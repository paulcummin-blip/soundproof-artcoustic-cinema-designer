// resolveLandedPlanRecovery.js
// ---------------------------------------------------------------------------
// Pure decision: may a LANDED-but-blocked ADI plan be acknowledged in-memory
// without a new write, through the existing exact-result verification path?
//
// A completed optimiser run can land in the authoritative ProjectVersion with a
// stale `failure.status = plan_save_blocked` and `terminalTrace.planSave =
// "requested"` when its plan-save compatibility gate threw (the stored
// engineering identity did not yet match the live design) before the version
// write that then carried those engineering inputs settled. The plan IS saved
// — the exact run is in the version — but the stale failure marker and the
// un-acknowledged planSave remain.
//
// Recovery acknowledges that landed plan, but ONLY when the proof its caller
// assembles from the existing authorities shows:
//   1. the stored plan IS the exact completed run (sameCompletedPlan — same
//      runId and full stable equality), so a different or newer run is never
//      overwritten and a plan that never landed is never falsely acknowledged;
//   2. the stored version carries the same engineering inputs the run was
//      calculated for (the caller's `compatibility`, derived from
//      engineeringIdentity of design_state + shared room fields — never the
//      bass cache key alone);
//   3. the current session holds editing control for this version; and
//   4. no conflicting admitted write is still pending for this version.
//
// This module performs no calculation, no read, no write and no cache policy.
// It is a pure function over that proof. It never infers identity from the
// bass cache key, never unconditionally clears a failure flag, never overwrites
// newer work and never treats a denied admission (403) as success.
// ---------------------------------------------------------------------------

import { retainedAssessment } from "./retainedAssessment.js";
import { sameCompletedPlan } from "./completedPlanSave.js";
import { OPTIMISER_FAILURE_STATUS } from "./optimiserPlanConstants.js";

/**
 * @param {object}  params
 * @param {object}  params.currentPlan        in-memory authority plan (may carry failure = plan_save_blocked)
 * @param {object}  params.storedPlan         optimiser_plan read from the authoritative ProjectVersion
 * @param {{ok:boolean, reason:?string}} params.compatibility  checkPlanDesignCompatibility verdict (engineering identity)
 * @param {boolean} params.editingAuthorised current session holds editing control for this version
 * @param {boolean} params.conflictingPending a different admitted write is still pending for this version
 * @param {{required:boolean, established:boolean}?} [params.sharedProof]
 *        SHARED (server-routed) recovery requires server-authorised proof of
 *        grant/fence + settlement and fresh authoritative saved shared fields.
 *        When `required` is true and `established` is not true, the blocked
 *        result is retained (fail closed) — the plan is never acknowledged
 *        from browser-local state alone. Owned recovery omits this (undefined)
 *        and is unaffected.
 * @param {?string} params.at                 ISO timestamp the caller stamps on the recovery record
 * @returns {{recover:boolean, reason:string, acknowledgedPlan:?object}}
 */
export function resolveLandedPlanRecovery({
  currentPlan,
  storedPlan,
  compatibility,
  editingAuthorised,
  conflictingPending,
  sharedProof,
  at = null,
} = {}) {
  // A network-interrupted, complete no-change plan must pass the same
  // proofs as a blocked, landed plan before its failure can be cleared.
  if (!currentPlan || (currentPlan.failure?.status !== OPTIMISER_FAILURE_STATUS.PLAN_SAVE_BLOCKED &&
      retainedAssessment(currentPlan, { projectId: currentPlan.projectId, versionId: currentPlan.versionId,
        shared: { cacheKey: currentPlan.designFingerprint, baseDesignFingerprint: currentPlan.baseDesignFingerprint } }) !== "verify")) {
    return { recover: false, reason: "not_a_plan_save_blocked_record" };
  }
  // The stored plan must be the EXACT completed run — same runId and full
  // stable equality. A different run, a newer run, or a partial landing is NOT
  // recoverable here: a newer run is never overwritten, and a plan that did
  // not land must be saved, not acknowledged.
  if (!sameCompletedPlan(storedPlan, currentPlan)) {
    return { recover: false, reason: "stored_plan_is_not_the_completed_run" };
  }
  // SHARED (server-routed) recovery requires server-authorised proof of
  // grant/fence and settlement plus fresh authoritative saved shared fields.
  // When that proof is required but absent or unresolved, retain the blocked
  // result — the plan is never acknowledged from browser-local state alone
  // (browser-local inFlight / lastSavedSharedSig cannot prove server admission
  // settlement or stored shared input identity). Owned recovery is unaffected:
  // sharedProof is not required there.
  if (sharedProof?.required === true && sharedProof?.established !== true) {
    return { recover: false, reason: "shared_proof_unavailable" };
  }
  // The stored version must carry the same engineering inputs the run was
  // calculated for. This proof uses engineeringIdentity (design_state + shared
  // room fields) supplied by the caller — never the bass cache key.
  if (!compatibility || compatibility.ok !== true) {
    return { recover: false, reason: (compatibility && compatibility.reason) || "engineering_identity_mismatch" };
  }
  // The current session must hold editing control. A denied admission (403,
  // RECOVERY_REQUIRED, EXPIRED, IN_USE) is never treated as success.
  if (editingAuthorised !== true) {
    return { recover: false, reason: "editing_not_authorised" };
  }
  // A conflicting admitted write still pending for this version means the
  // landed plan cannot be safely acknowledged yet — the other write keeps its
  // own authority and its outcome could still change the stored plan.
  if (conflictingPending === true) {
    return { recover: false, reason: "conflicting_pending_write" };
  }
  // The run must be complete.
  const complete = currentPlan.completion?.complete === true || storedPlan.completion?.complete === true;
  if (!complete) {
    return { recover: false, reason: "run_not_complete" };
  }
  // All guards pass: acknowledge the landed plan in-memory. No new write — the
  // plan already landed. The stale failure is cleared conditionally (only
  // here, after every guard passed), the existing saveRecovery slot records
  // the proof, and planSave advances from "requested" to "acknowledged".
  return {
    recover: true,
    reason: "landed_plan_acknowledged",
    acknowledgedPlan: {
      ...currentPlan,
      failure: null,
      saveRecovery: {
        at,
        runId: currentPlan.run?.runId || null,
        via: "landed_plan_recovery",
        verifiedBy: sharedProof?.required === true
          ? ["sameCompletedPlan", "engineeringIdentity", "sharedServerProof", "editingAuthorised", "noConflictingPending"]
          : ["sameCompletedPlan", "engineeringIdentity", "editingAuthorised", "noConflictingPending"],
      },
      terminalTrace: {
        ...(currentPlan.terminalTrace || null),
        planSave: "acknowledged",
      },
    },
  };
}