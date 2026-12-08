// SHARE-02Q4A — admission of controlled-project engineering cache writes.
// Uses the existing editing authority, grant store and settlement; there is no
// separate lock or recovery mechanism. A write is admitted only for the current
// session + fence + live lease on an active grant, with no other pending
// operation. The admitted plan names the exact project/version scope and the
// digest of what will be written, so the outcome can be verified from persisted
// records (engineeringWriteOutcome.mjs) and an interrupted write can be resumed
// only by the identical operation from the same actor and fence.

import { editingAuthority } from './editingAuthority.mjs';
import { compareAndSet, readGrant } from './editingGrantStore.js';
import { settleSharedPublication } from './sharedEngineeringPublication.js';
import { establishOutcome } from './pendingOutcome.mjs';
import { ENGINEERING_WRITE } from './engineeringWriteOutcome.mjs';

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// The one current-editor check: an active grant whose live lease is held by this
// actor, session and fence. Read-only. It admits nothing and records nothing, so
// replaceable writes (engineering caches) use it alone and can never leave a
// pending operation behind. Returns { status: 'ok', grant } or
// { status: 'denied', code } with code EDITING_CONTROL_REQUIRED, EXPIRED or IN_USE.
export async function checkEditingLease(entities, { grantId, actor, editSession, fence }) {
  if (typeof editSession !== 'string' || !editSession || !Number.isInteger(fence)) return { status: 'denied', code: 'EDITING_CONTROL_REQUIRED' };
  const grant = await readGrant(entities, grantId);
  if (!grant || !grant.active) return { status: 'denied', code: 'EDITING_CONTROL_REQUIRED' };
  const holderLive = grant.holder && grant.holder.expiresAt > Date.now();
  const holds = grant.holder?.actor === actor && grant.holder.session === editSession && grant.holder.fence === fence;
  if (!holds) return { status: 'denied', code: holderLive ? 'IN_USE' : 'EDITING_CONTROL_REQUIRED' };
  if (!holderLive) return { status: 'denied', code: 'EXPIRED' };
  return { status: 'ok', grant };
}

// Returns { status: 'ok', saveId, resumed } or { status: 'denied', code }.
// Codes: EDITING_DISABLED, EDITING_CONTROL_REQUIRED, EXPIRED, IN_USE,
// RECOVERY_REQUIRED, EDITING_CONFLICT.
export async function admitEngineeringWrite(entities, { shared, actor, editSession, fence, write, newSaveId }) {
  if (shared?.pair?.editable !== true) return { status: 'denied', code: 'EDITING_DISABLED' };
  const lease = await checkEditingLease(entities, { grantId: shared.grant.id, actor, editSession, fence });
  if (lease.status !== 'ok') return lease;
  const grant = lease.grant;

  if (grant.pending) {
    const p = grant.pending;
    // Resume only the identical interrupted write by the same actor and fence.
    if (p.actor === actor && p.fence === fence && p.plan?.writes?.length === 1 && same(p.plan.writes[0], write)) {
      return { status: 'ok', saveId: p.id, resumed: true };
    }
    return { status: 'denied', code: 'RECOVERY_REQUIRED' };
  }

  const transition = editingAuthority({ compareAndSet: (id, rev, next) => compareAndSet(entities, id, rev, next) });
  const admitted = await transition(grant, {
    action: 'admit', actor, session: editSession, fence, saveId: newSaveId, plan: { writes: [write] },
  });
  if (admitted.status === 'ok') return { status: 'ok', saveId: newSaveId, resumed: false };
  if (admitted.status === 'expired') return { status: 'denied', code: 'EXPIRED' };
  if (admitted.status === 'conflict') return { status: 'denied', code: 'EDITING_CONFLICT' };
  return { status: 'denied', code: 'EDITING_CONTROL_REQUIRED' };
}

// Settles when the outcome is known: the platform acknowledged the write
// (`acknowledged`, so no repeat verification), the caller holds definitive proof
// that nothing was written (`definitiveNoop`, e.g. a conditional update that
// matched zero rows), or the persisted records prove the write landed. Only an
// ambiguous outcome (a lost response) is read back; if that cannot prove it, the
// admission stays in place for targeted recovery.
export async function settleEngineeringWrite(entities, { shared, actor, editSession, fence, saveId, write, definitiveNoop = false, acknowledged = false, onPhase = () => {} }) {
  if (!definitiveNoop && !acknowledged) {
    onPhase('readback_started');
    const readers = { readEngineeringRecords: async (entity, query) => entities[entity].filter(query, '-updated_date', 100) };
    const outcome = await establishOutcome({ id: saveId, plan: { writes: [write] } }, readers);
    onPhase(outcome === 'landed' ? 'outcome_verified' : 'outcome_uncertain');
    if (outcome !== 'landed') return { status: 'unverified' };
  } else {
    onPhase('outcome_verified');
  }
  const settled = await settleSharedPublication(entities, { grantId: shared.grant.id, actor, editSession, fence, saveId });
  onPhase(settled.status === 'settled' ? 'settled' : 'settlement_uncertain');
  return { status: settled.status === 'settled' ? 'settled' : 'uncertain' };
}

export { ENGINEERING_WRITE };