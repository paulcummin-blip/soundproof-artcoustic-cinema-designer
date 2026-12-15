import { isVerifiedCompletion, verifiedElectronicChanges } from "./adiCompletion.js";
import { OPTIMISER_FAILURE_STATUS as FAIL, OPTIMISER_PLAN_VERSION } from "./optimiserPlanConstants.js";
import { V2_ENGINE_REVISION } from "../improveBassV2/v2EngineRevision.js";

// Scheduling only. The existing live baseline gate, saved receipt and
// publication remain the only authorities for results and report readiness.
export function retainedAssessment(plan, { projectId, versionId, shared, receipt, superseded } = {}) {
  const currentDesignFingerprint = shared?.cacheKey;
  const ids = { projectId, versionId, currentDesignFingerprint };
  const runId = plan?.run?.runId;
  // A run can have no further physical plan yet carry a verified electronic
  // trade-off. Its source base is deliberately the pre-apply one. Require the
  // actual transition and live post-apply authority, never just a status.
  const applied = plan?.completion?.electronicChangesApplied === true;
  if (superseded || !runId || !currentDesignFingerprint || !shared?.baseDesignFingerprint ||
      plan.planVersion !== OPTIMISER_PLAN_VERSION || plan.engineRevision !== V2_ENGINE_REVISION ||
      plan.run.evidenceContractVersion !== OPTIMISER_PLAN_VERSION ||
      (plan.engineVersion !== "stage2-canonical-v2" && !(plan.engineVersion == null &&
        plan.recordKind === "run_evidence" && plan.terminalOutcome === "no_useful_improvement" &&
        (plan.completion?.outcome === plan.terminalOutcome || (applied && plan.completion.outcome === "trade_off")) &&
        plan.run.outcome === plan.terminalOutcome)) ||
      !plan.baseDesignFingerprint || (!applied && plan.baseDesignFingerprint !== shared.baseDesignFingerprint) ||
      plan.resultFingerprint !== currentDesignFingerprint || !plan.run.terminal || plan.run.failure ||
      plan.terminalTrace?.runId !== runId || plan.terminalTrace?.engineStatus !== "complete" ||
      plan.terminalTrace?.baselineValid !== true) return null;
  if (!plan.failure) {
    if (plan.terminalTrace.planSave !== "acknowledged" || !isVerifiedCompletion(plan, ids)) return null;
    if (applied) {
      const authority = shared.completedBassAuthority;
      if (!receipt?.baselineCacheKey || receipt.baselineCacheKey !== plan.terminalTrace.designFingerprint ||
          plan.cacheKey !== currentDesignFingerprint || authority?.authorityStatus !== "AUTHORITATIVE" ||
          authority.contract?.job?.resultFingerprint !== currentDesignFingerprint ||
          authority.contract?.fingerprints?.baseDesign !== shared.baseDesignFingerprint ||
          !verifiedElectronicChanges(plan, receipt, ids)) return null;
      return "saved";
    }
    if (plan.decisionApplied) return null;
    return "saved";
  }
  // Only a fully finished no-change search can resume the missing version
  // read. Never continue tuning, clear a failure or infer a save from this.
  if (plan.failure.status !== FAIL.PLAN_VERIFICATION_UNAVAILABLE || plan.failure.runId !== runId ||
      plan.recordKind !== "run_evidence" || plan.terminalOutcome !== "no_useful_improvement" ||
      plan.run.outcome !== plan.terminalOutcome || plan.completion?.outcome !== plan.terminalOutcome ||
      plan.completion.electronicChangesApplied !== false || plan.decisionApplied ||
      plan.terminalTrace.designFingerprint !== currentDesignFingerprint ||
      !isVerifiedCompletion({ ...plan, failure: null }, ids)) return null;
  return "verify";
}
