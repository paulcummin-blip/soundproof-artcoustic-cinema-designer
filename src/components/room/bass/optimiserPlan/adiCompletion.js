// adiCompletion.js
// ---------------------------------------------------------------------------
// ADI-ARCH-01: the explicit completion identity carried INSIDE the canonical
// ProjectVersion.design_state.optimiser_plan record.
//
// A completed run states its own outcome there. The displayed "no changes"
// receipt is derived from this verified record; no unchanged electronic
// settings or receipt are rewritten to carry it. Absence of changed settings is
// never read as completion: only an explicit, identity-bound completion is.
// Pure; no calculation, no storage.
// ---------------------------------------------------------------------------

export const ADI_COMPLETION_SCHEMA = 1;

/** Outcomes that are NOT a completed optimisation. */
const INCOMPLETE_OUTCOMES = new Set(["failed", "evaluation_incomplete", "cancelled", "blocked"]);

/** Stamp a record with its completion identity (record's own identity is used). */
export function stampCompletion(record, { outcome, electronicChangesApplied = false } = {}) {
  if (!record || typeof record !== "object") return record;
  const complete = !!outcome && !INCOMPLETE_OUTCOMES.has(outcome) && !record.failure;
  return {
    ...record,
    completion: {
      schemaVersion: ADI_COMPLETION_SCHEMA,
      complete,
      outcome: outcome || null,
      runId: record.run?.runId || null,
      projectId: record.projectId || null,
      versionId: record.versionId || null,
      designFingerprint: record.designFingerprint || null,
      resultFingerprint: record.resultFingerprint || null,
      electronicChangesApplied: electronicChangesApplied === true,
      completedAt: new Date().toISOString(),
    },
  };
}

/** Does the record's completion bind to this exact project, version and run? */
export function isVerifiedCompletion(plan, { projectId, versionId } = {}) {
  const c = plan?.completion;
  if (!c || c.complete !== true || !c.runId) return false;
  return c.runId === plan.run?.runId
    && c.projectId === projectId && c.versionId === versionId
    && c.designFingerprint === plan.designFingerprint
    && c.resultFingerprint === plan.resultFingerprint;
}

/**
 * The display receipt for a completed run that applied no electronic change.
 * Null unless the canonical record explicitly proves completion. Display only:
 * it is never persisted and never authorises an Apply.
 */
export function deriveNoChangeReceipt(plan, ids = {}) {
  if (!isVerifiedCompletion(plan, ids)) return null;
  if (plan.completion.electronicChangesApplied === true) return null;
  const status = plan.completion.outcome === "no_useful_improvement" ? "no-changes" : "not-applied";
  return {
    schemaVersion: 1,
    status,
    derived: true,
    runId: plan.completion.runId,
    projectId: ids.projectId,
    versionId: ids.versionId,
    resultFingerprint: plan.resultFingerprint,
    changes: [],
  };
}