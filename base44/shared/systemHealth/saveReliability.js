import { backendReleaseIdentity, safeReleaseIdentity } from './releaseIdentity.js';

export const OUTCOMES = ['confirmed', 'recovered', 'conflict', 'failed', 'unresolved', 'cancelled'];
const SOURCES = ['manual', 'autosave', 'electronic'];
const ID = /^[a-f0-9]{24}$/;
const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const bounded = (value, max) => Number.isSafeInteger(value) && value >= 0 && value <= max;
export const FAILURE_CLASSES = ['write_failed', 'outcome_unverified', 'revision_conflict', 'superseded', 'not_attempted', 'partially_saved'];
export const RECONCILIATION_RESULTS = ['not_run', 'intended_payload_present', 'record_superseded', 'record_unchanged', 'unverified'];
export const FAILURE_REASONS = ['revision_conflict', 'scope_changed', 'save_in_progress', 'baseline_unavailable', 'permission_denied',
  'editing_control', 'verification_unavailable', 'payload_too_large', 'rejected_by_server', 'server_error',
  'record_changed_while_saving', 'network_unavailable', 'unclassified'];
const FAILURE_FOR_OUTCOME = { conflict: 'revision_conflict', unresolved: 'outcome_unverified' };
const TERMINAL_STATE = {
  confirmed: 'completed', recovered: 'completed', conflict: 'cancelled',
  failed: 'failed', unresolved: 'failed', cancelled: 'cancelled',
};

export function validSaveSample(sample) {
  return sample && UUID.test(sample.operation_id) && ID.test(sample.project_id) && ID.test(sample.version_id) &&
    SOURCES.includes(sample.source) && OUTCOMES.includes(sample.outcome) &&
    bounded(sample.elapsed_ms, 3600000) && bounded(sample.retry_count, 100) && bounded(sample.reconciliation_count, 100);
}

// Diagnostic fields are optional (older browsers omit them) and stored only from a fixed vocabulary.
export function safeSaveDiagnosis(sample) {
  const pick = (value, allowed) => allowed.includes(value) ? value : null;
  const failed = ['failed', 'unresolved', 'conflict'].includes(sample.outcome);
  const diagnosis = {
    save_write_attempted: typeof sample.write_attempted === 'boolean' ? sample.write_attempted : null,
    save_writes_acknowledged: bounded(sample.writes_acknowledged, 100) ? sample.writes_acknowledged : null,
    // Without a recorded class a failure is labelled only by what its outcome proves, never as a write failure.
    save_failure_class: pick(sample.failure_class, FAILURE_CLASSES) || (failed ? FAILURE_FOR_OUTCOME[sample.outcome] || null : null),
    save_failure_reason: pick(sample.failure_reason, FAILURE_REASONS),
    save_reconciliation_result: pick(sample.reconciliation_result, RECONCILIATION_RESULTS),
  };
  // Absent evidence is omitted, never stored as an empty claim.
  return Object.fromEntries(Object.entries(diagnosis).filter(([, value]) => value !== null));
}

export async function recordSaveSamples(entity, samples, authorize, now = Date.now(), actorId = null) {
  const owners = new Map();
  const seen = new Set();
  const records = [];
  const backendRelease = backendReleaseIdentity();
  for (const sample of samples) {
    if (!validSaveSample(sample) || seen.has(sample.operation_id)) continue;
    seen.add(sample.operation_id);
    const scope = `${sample.project_id}:${sample.version_id}`;
    if (!owners.has(scope)) owners.set(scope, await authorize(sample.project_id, sample.version_id));
    const account = owners.get(scope);
    if (!account) continue;
    const state = TERMINAL_STATE[sample.outcome];
    const settledAt = new Date(now).toISOString();
    records.push({
      operation_id: sample.operation_id,
      operation_type: 'design_save',
      ...(actorId ? { initiated_by: actorId } : {}),
      account_id: account,
      project_id: sample.project_id,
      version_id: sample.version_id,
      runtime_environment: sample.runtime_environment === 'preview' ? 'preview' : 'production',
      frontend_build_id: UUID.test(sample.frontend_build_id) ? safeReleaseIdentity(sample.frontend_build_id) : null,
      backend_release_id: backendRelease,
      started_at: new Date(now - sample.elapsed_ms).toISOString(),
      last_progress_at: settledAt,
      completed_at: state === 'completed' ? settledAt : null,
      current_stage: 'save_terminal',
      state,
      save_source: sample.source,
      save_outcome: sample.outcome,
      elapsed_ms: sample.elapsed_ms,
      retry_count: sample.retry_count,
      reconciliation_count: sample.reconciliation_count,
      data_committed: state === 'completed' ? true : null,
      ...safeSaveDiagnosis(sample),
    });
  }
  if (!records.length) return 0;
  const existing = await entity.filter({ operation_type: 'design_save', operation_id: { $in: records.map(row => row.operation_id) } },
    '-id', records.length, 0, ['operation_id']);
  const recorded = new Set(existing.map(row => row.operation_id));
  const fresh = records.filter(row => !recorded.has(row.operation_id));
  if (fresh.length) await entity.bulkCreate(fresh);
  return fresh.length;
}

export function summarizeSaveSamples(rows) {
  const counts = Object.fromEntries(OUTCOMES.map(outcome => [outcome, 0]));
  const durations = [];
  const seen = new Set();
  for (const row of rows) {
    if (!OUTCOMES.includes(row.save_outcome) || !bounded(row.elapsed_ms, 3600000) || seen.has(row.operation_id)) continue;
    seen.add(row.operation_id);
    counts[row.save_outcome]++;
    durations.push(row.elapsed_ms);
  }
  durations.sort((a, b) => a - b);
  const total = durations.length;
  const median = total ? (durations[Math.floor((total - 1) / 2)] + durations[Math.floor(total / 2)]) / 2 : null;
  return { total, counts, median, p95: total >= 20 ? durations[Math.ceil(total * 0.95) - 1] : null };
}

export async function readSaveSummary(entity, start, end) {
  const query = { operation_type: 'design_save', runtime_environment: 'production',
    last_progress_at: { $gte: start, $lt: end } };
  const fields = ['id', 'operation_id', 'save_outcome', 'elapsed_ms'];
  const rows = [];
  let cursor;
  while (true) {
    const batch = await entity.filter(cursor ? { ...query, id: { $lt: cursor } } : query, '-id', 500, 0, fields);
    if (!Array.isArray(batch)) throw new Error('Unexpected save measurement response');
    if (!batch.length) return summarizeSaveSamples(rows);
    for (const row of batch) {
      if (!ID.test(row.id) || (cursor && row.id >= cursor)) throw new Error('Save measurement pagination did not advance');
      cursor = row.id;
      rows.push(row);
    }
    if (rows.length >= 20000) throw new RangeError('Select a shorter reporting window.');
  }
}