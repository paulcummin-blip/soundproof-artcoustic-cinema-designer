import { backendReleaseIdentity, safeReleaseIdentity } from './releaseIdentity.js';

export const OUTCOMES = ['confirmed', 'recovered', 'conflict', 'failed', 'unresolved', 'cancelled'];
const SOURCES = ['manual', 'autosave', 'electronic'];
const ID = /^[a-f0-9]{24}$/;
const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const bounded = (value, max) => Number.isSafeInteger(value) && value >= 0 && value <= max;
const TERMINAL_STATE = {
  confirmed: 'completed', recovered: 'completed', conflict: 'cancelled',
  failed: 'failed', unresolved: 'failed', cancelled: 'cancelled',
};

export function validSaveSample(sample) {
  return sample && UUID.test(sample.operation_id) && ID.test(sample.project_id) && ID.test(sample.version_id) &&
    SOURCES.includes(sample.source) && OUTCOMES.includes(sample.outcome) &&
    bounded(sample.elapsed_ms, 3600000) && bounded(sample.retry_count, 100) && bounded(sample.reconciliation_count, 100);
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
