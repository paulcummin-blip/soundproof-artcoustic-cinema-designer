import { provenCacheRejection } from './rejectedCacheWrite.js';
import { compareAndSet, grantState } from './editingGrantStore.js';
import { establishOutcome } from './pendingOutcome.mjs';
import { ENGINEERING_WRITE } from './engineeringWriteOutcome.mjs';
import { canonicalGrant, findGrants, one } from './sharedProjectAuthority.js';

const authoritativeCaches = new Set(['ProjectAnalysisCache', 'OptimiserRunHistory']);

export function isCacheReceiptPlan(pending) {
  const writes = pending?.plan?.writes;
  if (!Array.isArray(writes) || writes.length !== 1) return false;
  const w = writes[0];
  return w?.entity === ENGINEERING_WRITE && authoritativeCaches.has(w.cacheEntity) &&
    (w.op === 'update' || (w.op === 'create' && w.stamped === true));
}

// This verifier owns only outcome verification. It cannot admit, rerun, quarantine
// or alter a write and cannot acquire a lease for either participant.
export async function reconcileExpiredCacheGrant(entities, grant, now = Date.now()) {
  const p = grant.pending;
  const h = grant.holder;
  if (!grant.active || grant.awaiting_selection || !p?.id || !p.actor ||
      !Number.isSafeInteger(grant.fence) || p.fence !== grant.fence ||
      !Number.isSafeInteger(grant.revision) || !Number.isSafeInteger(grant.generation) ||
      !Number.isFinite(p.admittedAt) || p.admittedAt > now || grant.closing_holder?.expiresAt > now) return 'protected';
  if (h && (h.actor !== p.actor || h.fence !== p.fence || !Number.isFinite(h.expiresAt) || h.expiresAt > now)) return 'protected';
  if (!isCacheReceiptPlan(p)) return 'protected';
  const w = p.plan.writes[0];
  if ((w.op === 'update' && !w.recordId) ||
      !Array.isArray(w.fields) || !w.fields.length || !w.fields.every(f => typeof f === 'string' && f) ||
      !/^[0-9a-f]{64}$/.test(w.digest) || !w.versionId || !w.projectId || !w.accountId ||
      w.projectId !== grant.project_id || w.accountId !== grant.owner_account_id) return 'protected';

  const scope = { project_id: w.projectId, owner_account_id: w.accountId,
    recipient_account_id: grant.recipient_account_id, recipient_user_id: grant.recipient_user_id };
  const selected = canonicalGrant(await findGrants(entities, scope));
  if (selected?.id !== grant.id || selected.revision !== grant.revision) return 'changed';
  const project = await one(entities.Project, { id: w.projectId, account_id: w.accountId });
  const version = await one(entities.ProjectVersion, { id: w.versionId, project_id: w.projectId, account_id: w.accountId });
  if (project?.controlled_save !== true || version?.controlled_save !== true) return 'protected';

  const receiptScope = { project_id: w.projectId, version_id: w.versionId, account_id: w.accountId };
  const query = { ...receiptScope, ...(w.op === 'update' ? { id: w.recordId }
    : { created_date: { $gte: new Date(p.admittedAt).toISOString() } }),
    ...(w.stamped === true ? { cache_op_id: p.id } : {}) };
  const fields = [...new Set(['id','project_id','version_id','account_id','created_date','updated_date','cache_op_id',...w.fields])];
  const rows = await entities[w.cacheEntity].filter(query, '-updated_date', 2, 0, fields);
  // Missing, unreadable or ambiguous content cannot release a grant.
  if (!Array.isArray(rows) || rows.length !== 1) return 'unproven';
  const row = rows[0];
  const time = Date.parse(row[w.op === 'update' ? 'updated_date' : 'created_date']);
  if (!Number.isFinite(time) || !row.id ||
      (w.op === 'update' && row.id !== w.recordId) ||
      !Object.entries(receiptScope).every(([k,v]) => row[k] === v)) return 'unproven';
  const rejected = time < p.admittedAt;
  if (rejected) {
    if (!(await provenCacheRejection(entities, p, row))) return 'unproven';
  } else {
    const outcome = await establishOutcome(p, { readEngineeringRecords: async () => [row] });
    if (outcome !== 'landed') return 'unproven';
  }

  const next = { ...grantState(grant), revision: grant.revision + 1, holder: null, pending: null };
  const guard = { ...scope, generation: grant.generation, fence: grant.fence, 'pending.id': p.id,
    'pending.fence': p.fence, 'pending.actor': p.actor, ...(h ? { 'holder.expiresAt': h.expiresAt } : { holder: null }) };
  return await compareAndSet(entities, grant.id, grant.revision, next, true, guard) ? (rejected ? 'rejected' : 'settled') : 'changed';
}

export async function reconcileExpiredCacheReceipts(entities, now = Date.now()) {
  const counts = { checked: 0, settled: 0, rejected: 0, protected: 0, unproven: 0, changed: 0, failed: 0 };
  // Grant IDs are immutable. Removing a settled item from the pending set does
  // not shift the next page; unprovable old records cannot starve newer ones.
  let after = null;
  for (;;) {
    const query = { active: true, 'pending.plan.writes.0.entity': ENGINEERING_WRITE,
      'pending.plan.writes.0.cacheEntity': { $in: [...authoritativeCaches] },
      $or: [{ holder: null }, { 'holder.expiresAt': { $lte: now } }],
      ...(after ? { id: { $gt: after } } : {}) };
    const page = await entities.ProjectSharePilotGrant.filter(query, 'id', 25);
    if (!Array.isArray(page)) throw new Error('Grant scan unavailable');
    for (const grant of page) {
      counts.checked++;
      try { counts[await reconcileExpiredCacheGrant(entities, grant, now)]++; }
      catch { counts.failed++; }
    }
    if (page.length < 25) return counts;
    const lastId = page.at(-1)?.id;
    if (!lastId || (after && lastId <= after)) throw new Error('Grant scan made no progress');
    after = lastId;
  }
}
