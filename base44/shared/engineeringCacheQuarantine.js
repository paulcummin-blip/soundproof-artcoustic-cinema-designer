// SHARE-02R2 — quarantine of an unresolved PLACEMENT-CACHE write.
// Only a pending operation whose whole plan is a single Stage 1/Stage 2 placement
// cache write may be handled here. Authoritative design saves and engineering
// publications are never released by this path (they return 'not_quarantinable').
// Order matters: the durable marker is written and read back FIRST; only then is
// the pending admission cleared by the existing conditional grant update. Nothing
// here infers failure from elapsed time or from an absent record: the outcome is
// irrelevant because the operation's result is made permanently ineligible.

import { compareAndSet, readGrant } from './editingGrantStore.js';
import { ENGINEERING_WRITE } from './engineeringWriteOutcome.mjs';
import { QUARANTINE_ENTITY, QUARANTINABLE_ENTITIES } from './engineeringCacheEligibility.mjs';
import { recordCacheWriteEvent } from './systemHealth/engineeringCachePhases.js';

export async function quarantineAndRelease(entities, { grantId, actor, clearHolder = false, reason = 'outcome_uncertain' }) {
  const grant = await readGrant(entities, grantId);
  const pending = grant?.pending;
  if (!grant || !pending) return { status: 'nothing_pending' };
  if (pending.actor !== actor) return { status: 'denied' };
  const writes = pending.plan?.writes;
  const write = Array.isArray(writes) && writes.length === 1 ? writes[0] : null;
  if (!write || write.entity !== ENGINEERING_WRITE || !QUARANTINABLE_ENTITIES.includes(write.cacheEntity)) {
    return { status: 'not_quarantinable' };
  }
  const scope = { project_id: write.projectId, version_id: write.versionId };
  const found = await entities[QUARANTINE_ENTITY].filter({ ...scope, operation_id: pending.id }, '-created_date', 5);
  let marker = (Array.isArray(found) ? found : []).find((r) => r.operation_id === pending.id && r.project_id === scope.project_id && r.version_id === scope.version_id);
  if (!marker) {
    marker = await entities[QUARANTINE_ENTITY].create({
      ...scope,
      account_id: write.accountId || null,
      cache_entity: write.cacheEntity,
      operation_id: pending.id,
      actor_user_id: actor,
      plan_op: write.op,
      record_id: write.recordId || null,
      plan_fields: Array.isArray(write.fields) ? write.fields : [],
      plan_digest: write.digest || null,
      stamped: write.stamped === true,
      reason,
      quarantined_at: new Date().toISOString(),
    });
  }
  const verify = await entities[QUARANTINE_ENTITY].filter({ id: marker?.id }, '-created_date', 2);
  if (!marker?.id || !(Array.isArray(verify) && verify.some((r) => r.id === marker.id && r.operation_id === pending.id))) {
    return { status: 'failed' };
  }
  const cleared = await compareAndSet(entities, grant.id, grant.revision, {
    ...grant, revision: grant.revision + 1, pending: null, holder: clearHolder ? null : grant.holder,
  });
  if (!cleared) return { status: 'conflict' };
  await recordCacheWriteEvent(entities, {
    operationId: pending.id, accountId: write.accountId, projectId: write.projectId, versionId: write.versionId,
    cacheEntity: write.cacheEntity, op: write.op, digest: write.digest,
  }, 'quarantined', { state: 'completed', errorCode: reason }).catch(() => {});
  return { status: 'quarantined', operation_id: pending.id };
}