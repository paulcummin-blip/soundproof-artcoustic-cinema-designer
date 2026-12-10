// The adapter must use one conditional update on the service-only grant row.
// The caller supplies a server-verified actor, bound project/version and session.
// Shared by projectSharePilot and publishEngineering (SHARE-02Q2).
export function editingAuthority({ compareAndSet, now = Date.now, leaseMs = 30_000 }) {
  async function commit(grant, patch) {
    const next = { ...grant, ...patch, revision: grant.revision + 1 };
    if (!await compareAndSet(grant.id, grant.revision, next)) return { status: 'conflict' };
    return { status: 'ok', grant: next };
  }

  function owns(grant, actor, session, fence) {
    const holder = grant.holder;
    return holder?.actor === actor && holder.session === session && holder.fence === fence;
  }

  return async function transition(grant, request) {
    const { action, actor, session, fence, saveId } = request;
    const dealer = actor === grant.owner;
    if (!dealer && actor !== grant.recipient) return { status: 'denied' };

    if (action === 'revoke' && dealer) {
      return commit(grant, {
        active: false,
        holder: grant.pending ? grant.holder : null,
      });
    }
    // Only invoke settlement after independently verifying the admitted write's
    // outcome. An exception or client timeout is never evidence of settlement.
    if (action === 'settle' && owns(grant, actor, session, fence) &&
        saveId && grant.pending?.id === saveId) {
      return commit(grant, { pending: null, holder: grant.active ? grant.holder : null });
    }
    // An eligible owner can occupy an unshared design. Consent remains
    // independent; this option cannot admit a shared write or any recipient.
    const ownerSession = dealer && request.ownerBeforeShare === true;
    if (!grant.active && !(ownerSession && ['acquire', 'renew', 'release'].includes(action))) return { status: 'denied' };

    if (action === 'acquire') {
      if (grant.pending) return { status: 'recovery_required' };
      if (grant.holder?.expiresAt > now()) {
        // An acknowledgement may have been lost after acquisition committed.
        // Only the same authenticated actor and attempt may recover the fence.
        return session && grant.holder.actor === actor && grant.holder.session === session &&
          grant.holder.fence === grant.fence
          ? { status: 'ok', grant }
          : { status: 'in_use' };
      }
      const nextFence = grant.fence + 1;
      if (!session || !Number.isSafeInteger(nextFence)) return { status: 'denied' };
      return commit(grant, {
        fence: nextFence,
        holder: { actor, session, fence: nextFence, expiresAt: now() + leaseMs,
          ...(ownerSession ? { ownerBeforeShare: true } : {}) },
      });
    }
    if (!owns(grant, actor, session, fence)) return { status: 'denied' };
    if (action === 'release') {
      return grant.pending ? { status: 'recovery_required' } : commit(grant, { holder: null });
    }
    if (grant.holder.expiresAt <= now()) return { status: 'expired' };
    if (action === 'renew') {
      return commit(grant, { holder: { ...grant.holder, expiresAt: now() + leaseMs } });
    }
    if (action === 'admit' && saveId && !grant.pending) {
      return commit(grant, { pending: { id: saveId, actor, fence, admittedAt: now(), plan: request.plan ?? null } });
    }
    return { status: 'denied' };
  };
}