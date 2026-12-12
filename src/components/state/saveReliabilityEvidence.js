const attempts = new WeakMap();

export function observeSaveEvidence(baseline, evidence) {
  const attempt = baseline && attempts.get(baseline);
  if (attempt) attempt[evidence]++;
}

export function trackSaveEvidence(baseline) {
  const evidence = { dispatched: 0, acknowledged: 0, recovered: 0, alreadyPresent: 0, reconciled: 0, rejected: 0, superseded: 0 };
  if (baseline) attempts.set(baseline, evidence);
  return {
    evidence,
    stop() {
      if (baseline && attempts.get(baseline) === evidence) attempts.delete(baseline);
    },
  };
}

// Monitoring only. A fixed vocabulary of safe codes: never a message, payload or identifier.
const SCOPE_CHANGED = /(version|project) changed (before|during)|no matching hydrated design version/i;
const BUSY = /still in progress|already in progress|project is busy/i;
const BASELINE = /baseline is unavailable/i;
const UNVERIFIED = /could not be verified|verification/i;
const CHANGED_WHILE_SAVING = /record changed while saving/i;
const NETWORK = /network|failed to fetch|timed out|timeout|aborted/i;

export function classifySaveReason(error) {
  if (!error) return 'unclassified';
  const message = String(error.message || '');
  const status = Number(error.response?.status ?? error.status);
  if (error.code === 'DESIGN_SAVE_CONFLICT' || error.saveReliabilityConflict) return 'revision_conflict';
  if (error.code === 'PROTECTED_SAVE_BLOCKED') return 'editing_control';
  if (error.code === 'SAVE_NOT_ACCEPTED') return 'rejected_by_server';
  if (SCOPE_CHANGED.test(message)) return 'scope_changed';
  if (BUSY.test(message)) return 'save_in_progress';
  if (BASELINE.test(message)) return 'baseline_unavailable';
  if (status === 401 || status === 403) return 'permission_denied';
  if (error.persistenceOutcome === 'admission_denied' || /editing control|editing session/i.test(message)) return 'editing_control';
  if (error.persistenceOutcome === 'verification_unavailable' || UNVERIFIED.test(message)) return 'verification_unavailable';
  if (status === 413) return 'payload_too_large';
  if ([400, 404, 409, 422].includes(status)) return 'rejected_by_server';
  if (status >= 500) return 'server_error';
  if (CHANGED_WHILE_SAVING.test(message)) return 'record_changed_while_saving';
  if (!status && (NETWORK.test(message) || NETWORK.test(String(error.name || '')))) return 'network_unavailable';
  return 'unclassified';
}

const OUTCOME_FOR_CLASS = {
  revision_conflict: 'conflict',
  superseded: 'cancelled',
  outcome_unverified: 'unresolved',
  not_attempted: 'failed',
  partially_saved: 'failed',
  write_failed: 'failed',
};

// Explains a terminal save from the evidence the conditional writer actually observed.
// It never claims success without an acknowledged commit, and never claims a write
// failed unless every dispatched write is accounted for as acknowledged or rejected.
export function diagnoseSave(evidence, error, completed) {
  const e = evidence;
  const writeAttempted = e.dispatched > 0;
  const base = { writeAttempted, writesAcknowledged: e.acknowledged };
  const present = e.alreadyPresent > 0 || e.recovered > 0;
  if (completed && e.acknowledged) {
    return { ...base, outcome: e.recovered ? 'recovered' : 'confirmed', failureClass: null, reason: null,
      reconciliation: present ? 'intended_payload_present' : 'not_run' };
  }
  const reason = error ? classifySaveReason(error) : null;
  const conflict = reason === 'revision_conflict';
  const uncertain = e.dispatched > e.acknowledged - e.alreadyPresent + e.rejected;
  let reconciliation = 'not_run';
  if (e.reconciled) {
    if (conflict) reconciliation = 'record_superseded';
    else if (present || reason === 'verification_unavailable' || reason === 'scope_changed') reconciliation = 'unverified';
    else reconciliation = 'record_unchanged';
  }

  let failureClass = null;
  if (conflict && (!uncertain || e.reconciled)) failureClass = 'revision_conflict';
  else if (uncertain) failureClass = 'outcome_unverified';
  else if (e.superseded || reason === 'scope_changed') failureClass = 'superseded';
  else if (completed) failureClass = null;
  else if (!writeAttempted) failureClass = 'not_attempted';
  else if (e.acknowledged) failureClass = 'partially_saved';
  else if (e.rejected) failureClass = 'write_failed';
  else failureClass = 'outcome_unverified';

  const outcome = failureClass ? OUTCOME_FOR_CLASS[failureClass] : 'cancelled';
  return { ...base, outcome, failureClass, reason, reconciliation };
}

export function saveOutcome(evidence, error, completed) {
  return diagnoseSave(evidence, error, completed).outcome;
}