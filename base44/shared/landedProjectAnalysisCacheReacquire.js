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
// Eligibility (all required; any miss returns { acquired: false, reason } and
// the caller keeps its existing fail-closed path):
//   * the grant is active;
//   * the pending actor is the SAME authenticated actor requesting acquire;
//   * the pending plan is EXACTLY one EngineeringCacheWrite whose cacheEntity is
//     ProjectAnalysisCache (never a placement cache, design save, publication or
//     document write — those keep their own handling);
//   * the write's project/version/account match the grant's bound pair;
//   * the holder is absent or its lease has expired (a live holder is never
//     stolen through this path).
// When all of the above hold, establishOutcome must prove 'landed' from the
// persisted records. Only then is the stale pending admission cleared by a single
// conditional updateMany naming the observed grant id + revision, and acquire
// retried with a fresh fence. Uncertain outcomes, CAS conflicts, revocations,
// mismatched digests/scopes and live holders all fail closed.

import { establishOutcome } from './pendingOutcome.mjs';
import { ENGINEERING_WRITE } from './engineeringWriteOutcome.mjs';

const PROJECT_ANALYSIS_CACHE = 'ProjectAnalysisCache';

// Pure eligibility check over the observed grant. Returns { eligible, reason,
// write? }. No I/O. Reason is stable and asserted in tests.
export function reacquireLandedEligibility(grant, actor, pair, now = Date.now()) {
  if (!grant || grant.active !== true) return { eligible: false, reason: 'grant_not_active' };
  const pending = grant.pending;
  if (!pending) return { eligible: false, reason: 'nothing_pending' };
  if (pending.actor !== actor) return { eligible: false, reason: 'actor_mismatch' };
  const writes = pending?.plan?.writes;
  const write = Array.isArray(writes) && writes.length === 1 ? writes[0] : null;
  if (!write) return { eligible: false, reason: 'plan_not_single_write' };
  if (write.entity !== ENGINEERING_WRITE) return { eligible: false, reason: 'not_engineering_cache_write' };
  if (write.cacheEntity !== PROJECT_ANALYSIS_CACHE) return { eligible: false, reason: 'not_project_analysis_cache' };
  if (pair) {
    if (write.projectId != null && write.projectId !== pair.projectId) return { eligible: false, reason: 'scope_project_mismatch' };
    if (write.versionId != null && write.versionId !== pair.versionId) return { eligible: false, reason: 'scope_version_mismatch' };
    const pairAccount = pair?.owner?.account;
    if (pairAccount != null && write.accountId != null && write.accountId !== pairAccount) {
      return { eligible: false, reason: 'scope_account_mismatch' };
    }
  }
  const holder = grant.holder;
  if (holder && typeof holder.expiresAt === 'number' && Number.isFinite(holder.expiresAt) && holder.expiresAt > now) {
    return { eligible: false, reason: 'live_holder' };
  }
  return { eligible: true, reason: 'ok', write };
}

// Performs the landed proof + CAS clear + acquire retry. Returns
// { acquired: true, fence, expiresAt } on success, otherwise
// { acquired: false, reason }. All injected dependencies; no direct entity access.
export async function reacquireLandedProjectAnalysisCache({
  grant, actor, session, pair, now = Date.now(),
  outcomeReaders, compareAndSet, readGrant, transition,
}) {
  const elig = reacquireLandedEligibility(grant, actor, pair, now);
  if (!elig.eligible) return { acquired: false, reason: elig.reason };

  const outcome = await establishOutcome(grant.pending, outcomeReaders);
  if (outcome !== 'landed') return { acquired: false, reason: 'outcome_uncertain' };

  // CAS against the exact observed grant revision. Any concurrent change to the
  // grant (settle, recover, admit, revoke, renewal) bumps revision, so this
  // guards the pending identity we proved landed. A conflict fails closed.
  const cleared = await compareAndSet(grant.id, grant.revision, {
    ...grant, revision: grant.revision + 1, pending: null, holder: null,
  });
  if (!cleared) return { acquired: false, reason: 'cas_conflict' };

  const fresh = await readGrant(grant.id);
  if (!fresh) return { acquired: false, reason: 'grant_missing_after_clear' };
  // Fail closed if the clear raced with a revoke or a new admission.
  if (fresh.active !== true) return { acquired: false, reason: 'grant_revoked_after_clear' };
  if (fresh.pending) return { acquired: false, reason: 'pending_reappeared_after_clear' };
  const h = fresh.holder;
  if (h && typeof h.expiresAt === 'number' && Number.isFinite(h.expiresAt) && h.expiresAt > now) {
    return { acquired: false, reason: 'live_holder_after_clear' };
  }

  // Retry ordinary acquire with a fresh fence. The transition's own CAS handles
  // any race between this read and the commit.
  const retry = await transition(fresh, { action: 'acquire', actor, session, fence: 0 });
  if (retry?.status === 'ok') {
    return { acquired: true, fence: retry.grant.fence, expiresAt: retry.grant.holder?.expiresAt ?? null };
  }
  return { acquired: false, reason: 'acquire_retry_failed' };
}