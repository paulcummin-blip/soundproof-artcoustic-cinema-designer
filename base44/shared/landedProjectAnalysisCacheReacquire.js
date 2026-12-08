// ADI Gate 2 — narrow ordinary-reacquire recovery for a single admitted
// ProjectAnalysisCache EngineeringCacheWrite proved LANDED by the existing
// establishOutcome/readback.
//
// Defect this closes: the handler's `acquire` action returns recovery_required
// whenever the grant has an unresolved pending entry, and its only recovery
// attempt is placement-cache quarantine (engineeringCacheQuarantine.js), which
// returns 'not_quarantinable' for a ProjectAnalysisCache write. So an admitted
// ProjectAnalysisCache write whose content is ALREADY stored keeps the project
// locked behind RECOVERY_REQUIRED, even though the actor-guarded `recover`
// action already knows how to prove the landed content and clear the stale
// admission by CAS.
//
// This module mirrors that landed proof but narrows it to ONE ProjectAnalysisCache
// EngineeringCacheWrite and CAS-guards the clear against the EXACT observed grant
// revision/pending identity. It is invoked from the ordinary `acquire`
// recovery_required branch; nothing else changes (placement-cache quarantine,
// ADI calculation/application, autosave semantics, access settings and accepted
// releases are untouched).
//
// Branch ownership: once the pending entry is identified as a single
// ProjectAnalysisCache EngineeringCacheWrite (isProjectAnalysisCacheRecoveryCandidate),
// this branch owns every outcome. Any non-success — guard failure, uncertain
// outcome, CAS conflict, reread race, retry failure — returns 'blocked' and the
// handler replies RECOVERY_REQUIRED WITHOUT falling through to placement-cache
// quarantine. Quarantine keeps its original write types (Stage1/Stage2 placement
// caches, and the non-quarantinable design saves/publications).
//
// Guards (all required; any miss fails closed):
//   * the grant is active (revocation fails closed);
//   * the pending actor is the SAME authenticated actor requesting acquire;
//   * the bound pair carries a NONEMPTY project, version and owner account, and
//     the pending write's project/version/account are EXACTLY equal to all three
//     (missing or mismatched scope fails closed);
//   * the holder is ABSENT, or present with a finite expiry that has elapsed. A
//     present holder with an unknown/malformed expiry fails closed; a present
//     holder with a live (future) expiry fails closed (never stolen).
// When all guards hold, establishOutcome must prove 'landed' from the persisted
// records. Only then is the stale pending admission cleared by a single
// conditional updateMany naming the observed grant id + revision, and acquire
// retried with a fresh fence.

import { establishOutcome } from './pendingOutcome.mjs';
import { ENGINEERING_WRITE } from './engineeringWriteOutcome.mjs';

const PROJECT_ANALYSIS_CACHE = 'ProjectAnalysisCache';

// Pure: is the pending entry a single ProjectAnalysisCache EngineeringCacheWrite?
// This is the branch-selection predicate. It does NOT validate actor/scope/holder
// — those are fail-closed guards inside the branch.
export function isProjectAnalysisCacheRecoveryCandidate(grant) {
  const writes = grant?.pending?.plan?.writes;
  const write = Array.isArray(writes) && writes.length === 1 ? writes[0] : null;
  return !!write && write.entity === ENGINEERING_WRITE && write.cacheEntity === PROJECT_ANALYSIS_CACHE;
}

// Pure guards for the selected branch. Returns { ok, reason }. No I/O.
export function reacquireLandedGuards(grant, actor, pair, now = Date.now()) {
  if (!grant || grant.active !== true) return { ok: false, reason: 'grant_not_active' };
  const pending = grant.pending;
  if (!pending) return { ok: false, reason: 'nothing_pending' };
  if (pending.actor !== actor) return { ok: false, reason: 'actor_mismatch' };
  // Nonempty exact bound pair; exact equality of all three on the pending write.
  const pairProject = pair?.projectId;
  const pairVersion = pair?.versionId;
  const pairAccount = pair?.owner?.account;
  if (!pairProject || !pairVersion || !pairAccount) return { ok: false, reason: 'pair_scope_missing' };
  const write = pending?.plan?.writes?.[0];
  if (!write) return { ok: false, reason: 'plan_not_single_write' };
  if (write.projectId !== pairProject) return { ok: false, reason: 'scope_project_mismatch' };
  if (write.versionId !== pairVersion) return { ok: false, reason: 'scope_version_mismatch' };
  if (write.accountId !== pairAccount) return { ok: false, reason: 'scope_account_mismatch' };
  // Holder: absent is fine; present must have a finite elapsed expiry.
  const holder = grant.holder;
  if (holder) {
    if (typeof holder.expiresAt !== 'number' || !Number.isFinite(holder.expiresAt)) {
      return { ok: false, reason: 'holder_expiry_malformed' };
    }
    if (holder.expiresAt > now) return { ok: false, reason: 'live_holder' };
  }
  return { ok: true, reason: 'ok' };
}

// Performs the landed proof + CAS clear + acquire retry for a ProjectAnalysisCache
// recovery candidate. Returns { status: 'acquired', fence, expiresAt } on success,
// otherwise { status: 'blocked', reason }. Never falls through; the caller MUST
// gate on isProjectAnalysisCacheRecoveryCandidate first. All deps injected.
export async function reacquireLandedProjectAnalysisCache({
  grant, actor, session, pair, now = Date.now(),
  outcomeReaders, compareAndSet, readGrant, transition,
}) {
  const guards = reacquireLandedGuards(grant, actor, pair, now);
  if (!guards.ok) return { status: 'blocked', reason: guards.reason };

  const outcome = await establishOutcome(grant.pending, outcomeReaders);
  if (outcome !== 'landed') return { status: 'blocked', reason: 'outcome_uncertain' };

  // CAS against the exact observed grant revision. Any concurrent change to the
  // grant (settle, recover, admit, revoke, renewal) bumps revision, so this
  // guards the pending identity we proved landed. A conflict fails closed.
  const cleared = await compareAndSet(grant.id, grant.revision, {
    ...grant, revision: grant.revision + 1, pending: null, holder: null,
  });
  if (!cleared) return { status: 'blocked', reason: 'cas_conflict' };

  const fresh = await readGrant(grant.id);
  if (!fresh) return { status: 'blocked', reason: 'grant_missing_after_clear' };
  if (fresh.active !== true) return { status: 'blocked', reason: 'grant_revoked_after_clear' };
  if (fresh.pending) return { status: 'blocked', reason: 'pending_reappeared_after_clear' };
  const h = fresh.holder;
  if (h) {
    if (typeof h.expiresAt !== 'number' || !Number.isFinite(h.expiresAt)) {
      return { status: 'blocked', reason: 'holder_expiry_malformed_after_clear' };
    }
    if (h.expiresAt > now) return { status: 'blocked', reason: 'live_holder_after_clear' };
  }

  // Retry ordinary acquire with a fresh fence. The transition's own CAS handles
  // any race between this read and the commit.
  const retry = await transition(fresh, { action: 'acquire', actor, session, fence: 0 });
  if (retry?.status === 'ok') {
    return { status: 'acquired', fence: retry.grant.fence, expiresAt: retry.grant.holder?.expiresAt ?? null };
  }
  return { status: 'blocked', reason: 'acquire_retry_failed' };
}