// ADI pending-operation recovery on re-acquire.
// A single legacy proposal header has its own stricter proof. A match only
// confirms the empty header, never the proposal, sections or any approval.
// When the same authenticated actor re-acquires editing control while their own
// engineering-cache write is still pending, the existing outcome verifier decides.
// Only an outcome proven by the stored records ('landed': exact digest, scope and
// operation identity) settles the pending operation, through the existing
// conditional grant update. Anything else leaves the pending operation untouched.
// Nothing is quarantined here, so an authoritative ProjectAnalysisCache record is
// never made ineligible by this path.

import { compareAndSet, readGrant } from './editingGrantStore.js';
import { verifiedLegacyHeader } from './proposalHeaderReceipt.js';
import { ENGINEERING_WRITE, DOCUMENT_WRITE } from './engineeringWriteOutcome.mjs';

export async function settleLandedPendingCacheWrite(entities, { grantId, actor, establishOutcome, readers, records, expectedId, stage, now = Date.now }) {
  const grant = await readGrant(entities, grantId);
  const pending = grant?.pending;
  if (!grant || !grant.active || !pending) return { status: 'nothing_pending' };
  if (expectedId && pending.id !== expectedId) return {status:'conflict'};
  if (pending.actor !== actor) return { status: 'denied' };
  const writes = pending.plan?.writes;
  const header = records && writes?.[0]?.entity === DOCUMENT_WRITE && writes[0].cacheEntity === 'Proposal' &&
    writes[0].op === 'create' && pending.fence === grant.fence;
  if (!Array.isArray(writes) || writes.length !== 1 || (!header && writes[0]?.entity !== ENGINEERING_WRITE)) return { status: 'not_cache_write' };
  // A live lease is never cleared by recovery; only an absent or expired holder is.
  if (grant.holder && grant.holder.expiresAt > now()) return { status: 'holder_live' };
  if (header && grant.holder && (grant.holder.actor !== actor || grant.holder.fence !== pending.fence ||
    !Number.isFinite(grant.holder.expiresAt))) return {status:'denied'};
  if (header ? !await verifiedLegacyHeader(entities,pending,records,stage) :
      await establishOutcome(pending, readers) !== 'landed') return { status: 'uncertain' };
  if (header) stage?.("header_settle");
  const cleared = await compareAndSet(entities, grant.id, grant.revision, {
    ...grant, revision: grant.revision + 1, pending: null, holder: null,
  }, header ? true : undefined, header ? { 'pending.id': pending.id } : {});
  return cleared ? { status: 'settled', operation_id: pending.id } : { status: 'conflict' };
}