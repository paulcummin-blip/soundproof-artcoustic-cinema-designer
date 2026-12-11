// SHARE-02R2 — bounded phase diagnostics for controlled engineering cache writes.
// Reuses the existing MonitoredOperation System Health record. One record per admitted
// write: created at admission, updated once at the end (two entity writes
// per write, controlled projects only). Stores stage names, timestamps, the
// operation id, project/version scope, a safe error code and a short digest
// prefix. Never the cache payload. Fail-open: a diagnostics failure never blocks
// or changes the write.
//
// Optional ctx.report: receives each FAILED close and each RECOVERED close once, so the
// caller can report them through System Health incident reporting. Denied admissions
// (editing contention) and routine successes never reach it, and it can never alter the
// write: a throwing reporter is ignored.

export const CACHE_WRITE_OPERATION = 'engineering_cache_write';
const nowIso = () => new Date().toISOString();
const safeSync = (fn) => { try { fn(); } catch { /* reporting never changes the write */ } };

export function createCachePhaseRecorder(entities, ctx) {
  const timeline = [];
  let rowId = null;
  const summary = (extra = '') => `${ctx.cacheEntity}.${ctx.op} digest=${String(ctx.digest || '').slice(0, 16)}${extra ? ` ${extra}` : ''}`;
  const base = () => ({
    operation_id: ctx.operationId,
    operation_type: CACHE_WRITE_OPERATION,
    account_id: ctx.accountId || null,
    project_id: ctx.projectId,
    version_id: ctx.versionId,
    stage_timeline: timeline.map((t) => ({ ...t })),
    last_progress_at: nowIso(),
    current_stage: timeline.length ? timeline[timeline.length - 1].stage : 'admitted',
  });
  const safe = async (fn) => { try { return await fn(); } catch { return null; } };

  async function closeRecord(state, { errorCode, committed, upstream }) {
    const metadata = [errorCode ? `code=${errorCode}` : '',
      ...Object.entries(upstream).map(([key, value]) => `${key}=${value}`),
    ].filter(Boolean).join(' ');
    const patch = {
      ...base(), state, error_code: errorCode, data_committed: committed,
      ...(ctx.rejectionReceipt && committed === false ? {data_integrity_summary:ctx.rejectionReceipt} : {}),
      completed_at: state === 'completed' ? nowIso() : null,
      diagnostic_summary: summary(metadata),
    };
    if (rowId) return safe(() => entities.MonitoredOperation.update(rowId, patch));
    return safe(() => entities.MonitoredOperation.create({ ...patch, started_at: nowIso() }));
  }

  return {
    phase(stage) { timeline.push({ stage, timestamp: nowIso() }); },
    async open() {
      const row = await safe(() => entities.MonitoredOperation.create({
        ...base(), started_at: nowIso(), state: 'running', diagnostic_summary: summary(), data_committed: null,
      }));
      rowId = row?.id || null;
    },
    // state: completed | failed. errorCode is a short machine code, never a payload.
    // recovered: this completed close settled an earlier interrupted write.
    async close(state, { errorCode = null, committed = null, upstream = {}, recovered = false } = {}) {
      const result = await closeRecord(state, { errorCode, committed, upstream });
      if (typeof ctx.report === 'function') {
        const event = {
          errorCode, committed, replaceable: ctx.replaceable === true, cacheEntity: ctx.cacheEntity,
          op: ctx.op, operationId: ctx.operationId, upstream,
        };
        if (state === 'failed') safeSync(() => ctx.report({ ...event, outcome: 'failed' }));
        else if (state === 'completed' && recovered) safeSync(() => ctx.report({ ...event, outcome: 'recovered' }));
      }
      return result;
    },
  };
}

// Single closed record for events that have no open record (denied admission,
// quarantine). Same bounded shape. Never reported as an incident: these are
// expected contention and recovery evidence.
export async function recordCacheWriteEvent(entities, ctx, stage, { state = 'failed', errorCode = null } = {}) {
  const recorder = createCachePhaseRecorder(entities, { ...ctx, report: null });
  recorder.phase(stage);
  return recorder.close(state, { errorCode });
}