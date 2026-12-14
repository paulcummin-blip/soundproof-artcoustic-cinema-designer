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

const COMPLETED_OUTCOMES = new Set([
  "actionable_plan", "non_actionable_winner", "non_actionable_electronic",
  "trade_off", "no_useful_improvement",
]);

/** Stamp a record with its completion identity (record's own identity is used). */
export function stampCompletion(record, { outcome, electronicChangesApplied = false } = {}) {
  if (!record || typeof record !== "object") return record;
  const complete = COMPLETED_OUTCOMES.has(outcome) && !record.failure
    && Boolean(record.run?.runId && record.projectId && record.versionId
      && record.designFingerprint && record.resultFingerprint);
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
export function isVerifiedCompletion(plan, { projectId, versionId, currentDesignFingerprint = plan?.designFingerprint } = {}) {
  const c = plan?.completion;
  if (!c || c.schemaVersion !== ADI_COMPLETION_SCHEMA || c.complete !== true || !c.runId
    || !COMPLETED_OUTCOMES.has(c.outcome) || plan.failure || !c.resultFingerprint
    || !currentDesignFingerprint || c.designFingerprint !== currentDesignFingerprint) return false;
  return Boolean(projectId && versionId) && plan.projectId === projectId && plan.versionId === versionId
    && c.runId === plan.run?.runId
    && c.projectId === projectId && c.versionId === versionId
    && c.designFingerprint === plan.designFingerprint
    && c.resultFingerprint === plan.resultFingerprint;
}

// Older completed records stay usable. Receipt derivation still requires an
// explicit completion stamp, so it never upgrades a legacy or failed record.
export function canRetainApplicableResult(plan, ids) {
  if (isVerifiedCompletion(plan, ids)) return true;
  return !plan?.completion && !plan?.failure && Boolean(ids.currentDesignFingerprint)
    && plan?.designFingerprint === ids.currentDesignFingerprint
    && (COMPLETED_OUTCOMES.has(plan.terminalOutcome) || COMPLETED_OUTCOMES.has(plan.run?.outcome));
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

// A completed search can have no overall plan yet independently verify a
// gain, delay or phase change. This is strictly for the terminal evidence
// display. It grants no permission to apply, save or publish.
export function terminalElectronicChanges(plan, receipt, ids) {
  if (plan?.recordKind !== "run_evidence" || !plan.terminalOutcome ||
      !isVerifiedCompletion(plan, ids) || !plan.completion.electronicChangesApplied ||
      !plan.decisionApplied || plan.resultFingerprint !== ids.currentDesignFingerprint) return null;
  const d = plan.electronicApplyDecision;
  const run = plan.run.runId;
  if (d?.verified !== true || d.runId !== run || d.receipt?.runId !== run ||
      d.receipt.status !== "verified" || receipt?.status !== "verified" ||
      receipt.operation === "restore" || receipt.projectId !== ids.projectId || receipt.versionId !== ids.versionId ||
      receipt.runId !== run || receipt.resultFingerprint !== plan.resultFingerprint ||
      !receipt.candidateId || receipt.candidateId !== d.candidateId ||
      !Array.isArray(receipt.changes) || !receipt.changes.length ||
      receipt.changes.length !== d.receipt.changes?.length) return null;
  const rows = {};
  for (const [i, change] of receipt.changes.entries()) {
    const saved = d.receipt.changes[i];
    if (!change?.label || change.label !== saved?.label || change.to !== saved.to ||
        change.from !== saved.from || change.from === change.to) return null;
    const match = /^Sub [0-9]+ · (Gain|Delay|Phase|Polarity)$/.exec(change.label);
    const key = match ? (match[1] === "Polarity" ? "phase" : match[1].toLowerCase())
      : /^(Speaker high-pass|Subwoofer low-pass|Crossover frequencies)/.test(change.label) ? "crossover" : null;
    if (!key) return null;
    (rows[key] ||= []).push(change);
  }
  return rows;
}
