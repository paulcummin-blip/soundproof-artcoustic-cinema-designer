// SHARE-02R2 — eligibility of Stage 1 / Stage 2 placement-cache rows.
// Placement caches are reconstructable. A row is NEVER eligible merely because
// project, version and fingerprint match: it must also not be quarantined.
//   * New writes stamp `cache_op_id` (the admitted operation identity). A row whose
//     op id has a quarantine marker is ineligible, as is a row whose op id is still
//     the grant's unresolved pending operation.
//   * Historical rows carry no op id. A marker made for a historical operation holds
//     the plan digest; a row whose planned fields hash to it is ineligible. A late
//     create/update from that operation writes exactly those fields, so it matches.
//   * Legacy rows that match no marker stay eligible (compatibility).
// Duplicates are tolerated: they are excluded by the same rules, never by counting.

import { digestOf, pickFields, pickPaths } from './engineeringWriteOutcome.mjs';

export const QUARANTINE_ENTITY = 'EngineeringCacheQuarantine';
export const CACHE_OP_FIELD = 'cache_op_id';
export const QUARANTINABLE_ENTITIES = ['Stage1PlacementCache', 'Stage2PlacementCache'];

export async function loadQuarantine(entities, { project_id, version_id }, cacheEntity) {
  const rows = await entities[QUARANTINE_ENTITY].filter({ project_id, version_id, cache_entity: cacheEntity }, '-created_date', 200);
  return (Array.isArray(rows) ? rows : []).filter((r) => r.project_id === project_id && r.version_id === version_id && r.cache_entity === cacheEntity);
}

// SHARE-02R3: an operation id alone proves nothing. A stamped row is eligible only
// with positive evidence of acceptance: the server records `cache_accepted_op_id`
// equal to the row's own `cache_op_id` once the write was verified landed and
// settled (or, for an ordinary uncontrolled project, in the same write). A later
// write re-stamps cache_op_id, so the row is ineligible again until that write
// is itself accepted.
export const CACHE_ACCEPT_FIELD = 'cache_accepted_op_id';

// `requireAcceptance: false` is for write screening only: an unaccepted row may be
// overwritten (that is how it is repaired) but a quarantined one never.
export async function isRowEligible(row, quarantines, pendingOpId = null, { requireAcceptance = true } = {}) {
  const opId = row?.[CACHE_OP_FIELD];
  if (opId) {
    if (pendingOpId && opId === pendingOpId) return false;
    if (requireAcceptance && row?.[CACHE_ACCEPT_FIELD] !== opId) return false;
    return !quarantines.some((q) => q.operation_id === opId);
  }
  for (const q of quarantines) {
    if (q.stamped === true || !q.plan_digest || !Array.isArray(q.plan_fields) || !q.plan_fields.length) continue;
    const picked = q.plan_op === 'update_many' ? pickPaths(row, q.plan_fields) : pickFields(row, q.plan_fields);
    if (await digestOf(picked) === q.plan_digest) return false;
  }
  return true;
}

export async function filterEligible(rows, quarantines, pendingOpId = null) {
  const kept = [];
  for (const row of rows) if (await isRowEligible(row, quarantines, pendingOpId)) kept.push(row);
  return kept;
}