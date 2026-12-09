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

export function saveOutcome(evidence, error, completed) {
  if (completed && evidence.acknowledged) return evidence.recovered ? 'recovered' : 'confirmed';
  if (evidence.dispatched > evidence.acknowledged - evidence.alreadyPresent + evidence.rejected) return 'unresolved';
  if ((error?.code === 'DESIGN_SAVE_CONFLICT' || error?.saveReliabilityConflict) && !evidence.acknowledged) return 'conflict';
  if ((evidence.superseded || completed) && !evidence.acknowledged) return 'cancelled';
  return 'failed';
}
