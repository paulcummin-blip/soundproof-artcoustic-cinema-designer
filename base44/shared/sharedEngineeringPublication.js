// SHARE-02Q2 — shared engineering evidence publication.
// Engineering publication by a collaborator participates in the existing
// save-admission, settlement and recovery mechanism: it is admitted through the
// editing authority (current session + fence + live lease, no pending save),
// carries a plan the outcome reader can verify from persisted records, and is
// settled only after the version pointer and stored publication are both
// verified. It is never an independent write pathway.

import { editingAuthority } from './editingAuthority.mjs';
import { compareAndSet, readGrant } from './editingGrantStore.js';

export function parseEditingFlag(value) {
  return String(value ?? '').trim().toLowerCase() === 'true';
}

const isRevision = (v) => typeof v === 'string' && Number.isFinite(Date.parse(v));

function transitionFor(entities) {
  return editingAuthority({ compareAndSet: (id, rev, next) => compareAndSet(entities, id, rev, next) });
}

const sameIntent = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

const publicationPlan = ({ shared, fingerprint, intent }) => ({
  writes: [{
    entity: 'EngineeringPublication',
    projectId: shared.pair.projectId,
    versionId: shared.version.id,
    accountId: shared.pair.owner.account,
    fingerprint,
    revision: shared.version.updated_date,
    // Intended publication identity (stamps + report snapshot digest) so recovery
    // verifies the same criteria as direct write confirmation.
    ...(intent ? { intent } : {}),
  }],
});

// Returns { status: 'ok', saveId, resumed } or { status: <failure>, code }.
// Failure codes: EDITING_DISABLED, CONTROLLED_SAVE_NOT_READY, EDITING_CONTROL_REQUIRED,
// EXPIRED, IN_USE, RECOVERY_REQUIRED, EDITING_CONFLICT.
export async function admitSharedPublication(entities, { shared, actor, editSession, fence, fingerprint, intent = null, sharedEditingEnabled, newSaveId }) {
  if (sharedEditingEnabled !== true || shared?.pair?.editable !== true) return { status: 'denied', code: 'EDITING_DISABLED' };
  const { project, version } = shared;
  if (project?.controlled_save !== true || version?.controlled_save !== true ||
      !isRevision(version.updated_date) || !isRevision(project.updated_date)) {
    return { status: 'denied', code: 'CONTROLLED_SAVE_NOT_READY' };
  }
  if (typeof editSession !== 'string' || !editSession || !Number.isInteger(fence)) {
    return { status: 'denied', code: 'EDITING_CONTROL_REQUIRED' };
  }
  const grant = await readGrant(entities, shared.grant.id);
  if (!grant || !grant.active) return { status: 'denied', code: 'EDITING_CONTROL_REQUIRED' };
  const holderLive = grant.holder && grant.holder.expiresAt > Date.now();
  const holds = grant.holder?.actor === actor && grant.holder.session === editSession && grant.holder.fence === fence;
  if (!holds) return { status: 'denied', code: holderLive ? 'IN_USE' : 'EDITING_CONTROL_REQUIRED' };
  if (!holderLive) return { status: 'denied', code: 'EXPIRED' };

  if (grant.pending) {
    // Resume only the identical interrupted publication by the same actor/fence.
    const p = grant.pending;
    const w = p.plan?.writes?.[0];
    if (p.actor === actor && p.fence === fence && w?.entity === 'EngineeringPublication' &&
        w.fingerprint === fingerprint && sameIntent(w.intent, intent) && w.versionId === version.id && w.projectId === shared.pair.projectId) {
      return { status: 'ok', saveId: p.id, resumed: true };
    }
    return { status: 'denied', code: 'RECOVERY_REQUIRED' };
  }

  const admitted = await transitionFor(entities)(grant, {
    action: 'admit', actor, session: editSession, fence, saveId: newSaveId,
    plan: publicationPlan({ shared, fingerprint, intent }),
  });
  if (admitted.status === 'ok') return { status: 'ok', saveId: newSaveId, resumed: false };
  if (admitted.status === 'expired') return { status: 'denied', code: 'EXPIRED' };
  if (admitted.status === 'conflict') return { status: 'denied', code: 'EDITING_CONFLICT' };
  return { status: 'denied', code: 'EDITING_CONTROL_REQUIRED' };
}

// Settles the admitted publication. Only call after the version pointer and the
// stored publication were verified from fresh reads.
export async function settleSharedPublication(entities, { grantId, actor, editSession, fence, saveId }) {
  const latest = await readGrant(entities, grantId);
  if (!latest) return { status: 'uncertain' };
  const result = await transitionFor(entities)(latest, { action: 'settle', actor, session: editSession, fence, saveId });
  return { status: result.status === 'ok' ? 'settled' : 'uncertain' };
}