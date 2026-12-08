// ADI pending-operation recovery on re-acquire.
// When the same authenticated actor re-acquires editing control while their own
// engineering-cache write is still pending, the existing outcome verifier decides.
// Only an outcome proven by the stored records ('landed': exact digest, scope and
// operation identity) settles the pending operation, through the existing
// conditional grant update. Anything else leaves the pending operation untouched.
// Nothing is quarantined here, so an authoritative ProjectAnalysisCache record is
// never made ineligible by this path.

import { compareAndSet, readGrant } from './editingGrantStore.js';
import { ENGINEERING_WRITE } from './engineeringWriteOutcome.mjs';

export async function settleLandedPendingCacheWrite(entities, { grantId, actor, establishOutcome, readers, now = Date.now }) {
  const grant = await readGrant(entities, grantId);
  const pending = grant?.pending;
  if (!grant || !grant.active || !pending) return { status: 'nothing_pending' };
  if (pending.actor !== actor) return { status: 'denied' };
  const writes = pending.plan?.writes;
  if (!Array.isArray(writes) || writes.length !== 1 || writes[0]?.entity !== ENGINEERING_WRITE) return { status: 'not_cache_write' };
  // A live lease is never cleared by recovery; only an absent or expired holder is.
  if (grant.holder && grant.holder.expiresAt > now()) return { status: 'holder_live' };
  if (await establishOutcome(pending, readers) !== 'landed') return { status: 'uncertain' };
  const cleared = await compareAndSet(entities, grant.id, grant.revision, {
    ...grant, revision: grant.revision + 1, pending: null, holder: null,
  });
  return cleared ? { status: 'settled', operation_id: pending.id } : { status: 'conflict' };
}