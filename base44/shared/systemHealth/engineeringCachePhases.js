// SHARE-02R2 — bounded phase diagnostics for controlled engineering cache writes.
// Reuses the existing MonitoredOperation System Health record. One record per
// admitted write: created at admission, updated once at the end (two entity writes
// per write, controlled projects only). Stores stage names, timestamps, the
// operation id, project/version scope, a safe error code and a short digest
// prefix. Never the cache payload. Fail-open: a diagnostics failure never blocks
// or changes the write.

export const CACHE_WRITE_OPERATION = 'engineering_cache_write';
const nowIso = () => new Date().toISOString();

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

  return {
    phase(stage) { timeline.push({ stage, timestamp: nowIso() }); },
    async open() {
      const row = await safe(() => entities.MonitoredOperation.create({
        ...base(), started_at: nowIso(), state: 'running', diagnostic_summary: summary(), data_committed: null,
      }));
      rowId = row?.id || null;
    },
    // state: completed | failed. errorCode is a short machine code, never a payload.
    async close(state, { errorCode = null, committed = null, upstream = {} } = {}) {
      const metadata = [errorCode ? `code=${errorCode}` : '',
        ...Object.entries(upstream).map(([key, value]) => `${key}=${value}`),
      ].filter(Boolean).join(' ');
      const patch = {
        ...base(), state, error_code: errorCode, data_committed: committed,
        completed_at: state === 'completed' ? nowIso() : null,
        diagnostic_summary: summary(metadata),
      };
      if (rowId) return safe(() => entities.MonitoredOperation.update(rowId, patch));
      return safe(() => entities.MonitoredOperation.create({ ...patch, started_at: nowIso() }));
    },
  };
}

// Single closed record for events that have no open record (denied admission,
// quarantine). Same bounded shape.
export async function recordCacheWriteEvent(entities, ctx, stage, { state = 'failed', errorCode = null } = {}) {
  const recorder = createCachePhaseRecorder(entities, ctx);
  recorder.phase(stage);
  return recorder.close(state, { errorCode });
}