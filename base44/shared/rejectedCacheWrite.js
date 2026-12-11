// Only the server's single entity mutation can supply this evidence. An SDK
// timeout, a failed read, a generic 4xx or a stale cache is not a rejection.
import { ENGINEERING_WRITE, digestOf, pickFields } from './engineeringWriteOutcome.mjs';
import { readGrant, compareAndSet } from './editingGrantStore.js';
import { isDefinitiveRecordTooLarge } from './stage2EvidenceStorage.js';

const completedFields = new Set(['completed_cache_version','instance_authority_version',
  'metric_schema_version','current_fingerprint','status','completed_by_fingerprint','target_cache']);

export function singleCacheMutation(w) {
  if (w?.entity !== ENGINEERING_WRITE || !['update','create'].includes(w.op) ||
      !Array.isArray(w.fields) || !w.fields.length) return false;
  return w.cacheEntity === 'OptimiserRunHistory' ||
    (w.cacheEntity === 'ProjectAnalysisCache' && w.fields.every(k => completedFields.has(k) ||
      (w.op === 'create' && ['project_id','account_id','version_id'].includes(k))));
}

export function rejectionCode(error, upstream) {
  const response = error?.originalError?.response ?? error?.response;
  if (response?.status === 429 && upstream.upstream_status === 429 &&
      upstream.upstream_kind === 'rate_limit' && upstream.retry_after &&
      (error.status == null || error.status === 429)) return 'CACHE_RATE_LIMITED';
  if (response?.status === 413 && isDefinitiveRecordTooLarge(error)) return 'RECORD_TOO_LARGE';
  return null;
}

// Serialize a retry against a negative settlement. If a second request may
// have issued the mutation, a refusal of just one attempt cannot settle it.
export async function markCacheReplay(entities, grantId, saveId, actor, session, fence) {
  const g = await readGrant(entities, grantId);
  if (!g?.active || g.pending?.id !== saveId || g.pending.actor !== actor || g.pending.fence !== fence ||
      g.holder?.actor !== actor || g.holder.session !== session || g.holder.fence !== fence ||
      !(g.holder.expiresAt > Date.now()) || g.pending.replayed) return false;
  return compareAndSet(entities, grantId, g.revision, { ...g, revision:g.revision+1,
    pending:{ ...g.pending, replayed:true } }, true);
}

export async function settleRejectedCache(entities, grantId, saveId, actor, session, fence, write) {
  const g = await readGrant(entities, grantId);
  const p = g?.pending;
  if (!g?.active || !p || p.id !== saveId || p.replayed || p.actor !== actor || p.fence !== fence ||
      g.fence !== fence || g.holder?.actor !== actor || g.holder.session !== session ||
      g.holder.fence !== fence || p.plan?.writes?.length !== 1 ||
      !singleCacheMutation(p.plan.writes[0]) ||
      await digestOf(p.plan.writes[0]) !== await digestOf(write)) return false;
  // Leave the exclusive holder and fence intact. A renewal, handover, retry
  // or concurrent settlement changes the revision and wins over this attempt.
  return compareAndSet(entities, grantId, g.revision, { ...g, revision:g.revision+1, pending:null }, true);
}

// Recovery after a lost settlement. Require a unique server-side refusal for
// this exact operation and an unchanged pre-admission row. Nothing here is
// inferred from elapsed time or a client-supplied error.
export async function provenCacheRejection(entities, pending, row) {
  const w = pending.plan.writes[0];
  if (pending.replayed || !singleCacheMutation(w) || w.op !== 'update' || w.stamped ||
      !(Date.parse(row.updated_date) < pending.admittedAt) ||
      await digestOf(pickFields(row,w.fields)) === w.digest) return false;
  const scope = { operation_id:pending.id, account_id:w.accountId, project_id:w.projectId, version_id:w.versionId };
  const records = await entities.MonitoredOperation.filter({operation_id:pending.id}, '-created_date', 2);
  if (!Array.isArray(records) || records.length !== 1) return false;
  const m = records[0];
  if (!Object.entries(scope).every(([k,v]) => m[k] === v) || m.operation_type !== 'engineering_cache_write' ||
      m.state !== 'failed' || m.current_stage !== 'write_rejected' || m.data_committed === true ||
      m.stage_timeline?.map(s => s.stage).join('/') !== 'admitted/write_started/write_rejected') return false;
  const [a,b,c] = m.stage_timeline.map(s => Date.parse(s.timestamp));
  if (!(pending.admittedAt <= a && a <= b && b <= c && c <= Date.parse(m.last_progress_at))) return false;
  if (m.data_committed === false && ['CACHE_RATE_LIMITED','RECORD_TOO_LARGE'].includes(m.error_code) &&
      m.data_integrity_summary === rejectionReceipt(w,m.error_code)) return true;

  // Older builds reported even an explicit rejection as WRITE_UNCERTAIN.
  // Require the separate server incident as well as the bound phase record.
  const prefix = w.cacheEntity+'.update digest='+w.digest.slice(0,16)+' code=WRITE_UNCERTAIN ';
  if (m.error_code !== 'WRITE_UNCERTAIN' || m.data_committed != null ||
      !m.diagnostic_summary?.startsWith(prefix) ||
      !/^upstream_status=429 upstream_code=ERR_BAD_REQUEST retry_after=\d{1,10} upstream_kind=rate_limit$/.test(m.diagnostic_summary.slice(prefix.length))) return false;
  const incidents = await entities.SystemHealthIncident.filter(scope, '-created_date', 2);
  if (!Array.isArray(incidents) || incidents.length !== 1) return false;
  const incident = incidents[0];
  return Object.entries(scope).every(([k,v]) => incident[k] === v) &&
    incident.component === 'shared_engineering_persistence' && incident.operation === w.cacheEntity+'.update' &&
    incident.error_code === 'SHARED_PERSISTENCE_UNCERTAIN' && incident.stage_failed === 'write_uncertain' &&
    incident.error_detail === 'code=WRITE_UNCERTAIN. Upstream HTTP 429.' &&
    Date.parse(incident.created_date) >= c;
}

export const rejectionReceipt = (w,code) => JSON.stringify([code,w.cacheEntity,w.op,w.recordId,w.digest]);

