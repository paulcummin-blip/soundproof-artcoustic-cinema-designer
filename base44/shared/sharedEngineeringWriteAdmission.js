// SHARE-02Q4A — admission of AUTHORITATIVE controlled-project engineering writes
// (completed bass evidence, optimiser run history). STEP-3: replaceable Stage 1/2
// placement caches are not admitted here; they need only the live lease.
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
import { ENGINEERING_WRITE, acknowledgesEngineeringWrite } from './engineeringWriteOutcome.mjs';

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// STEP-3: the live-lease check, shared by authoritative admission below and by
// replaceable placement-cache writes (which need the lease but no admission).
// Returns { status: 'ok', grant } or { status: 'denied', code }.
export async function verifyEditingLease(entities, { shared, actor, editSession, fence }) {
  if (shared?.pair?.editable !== true) return { status: 'denied', code: 'EDITING_DISABLED' };
  if (typeof editSession !== 'string' || !editSession || !Number.isInteger(fence)) return { status: 'denied', code: 'EDITING_CONTROL_REQUIRED' };
  const grant = await readGrant(entities, shared.grant.id);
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
  const lease = await verifyEditingLease(entities, { shared, actor, editSession, fence });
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

// Settles only when the persisted records prove the write landed (or the caller
// holds definitive proof that nothing was written, e.g. a conditional update that
// matched zero rows). Otherwise the admission stays in place.
export async function settleEngineeringWrite(entities, { shared, actor, editSession, fence, saveId, write, definitiveNoop = false, acknowledgement = null, onPhase = () => {} }) {
  // STEP-4: a successful acknowledgement that establishes the whole intended outcome
  // settles directly. Only an unacknowledged (uncertain) outcome is read back.
  const acknowledged = !definitiveNoop && await acknowledgesEngineeringWrite(write, acknowledgement);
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