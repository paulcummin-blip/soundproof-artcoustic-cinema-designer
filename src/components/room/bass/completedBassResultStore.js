import {reportClientFailure} from "@/components/systemHealth/clientExperienceMonitor";
import { useEffect, useSyncExternalStore } from "react";
import { canonicalSavedValue } from "./durableBassWrite";
import { base44 } from "@/api/base44Client";
import { INSTANCE_AUTHORITY_VERSION, RP22_BASS_METRIC_SCHEMA_VERSION } from "@/lib/bassAuthorityVersion";
import {
  COMPLETED_BASS_CACHE_VERSION,
  BASS_AUTHORITY_STATUS,
  bassContractMatchesRequestedP14,
  buildPersistedBassAuthority,
  buildHydratedPersistedWrapper,
  retainCompletedBassGraphEvidence,
  compactCompletedBassContract,
  isCompletedBassContract,
  isStructurallyCompleteBassContract,
  isAuthoritativeBassContract,
  isExportableBassContract,
  resolvePersistedBassAuthority,
} from "./completedBassResultPersistence";
import { isValidLimitedP14Contract } from "./p14LimitedTargetAuthority";
import { diagnoseAuthoritative } from "./publicationTraceStore";
import { bassCacheKey, bassDbFilter, parseBassCacheKey } from "./bassCacheKey";
import { assertNotAuthoritativeReadOnly } from "@/components/state/authoritativeReadOnlyMode";
import { hydrateRecommendation } from "@/components/recommendationEngine/recommendationPersistence";
import { hasOutstandingBassWrite, queueBassAuthorityWrite, resetBassAuthorityWriteQueue, flushBassAuthorityWrite } from "./bassAuthorityWriteQueue";
import { readProjectAnalysisCacheRecord } from "@/components/state/projectReadCache";
import { findSavedContractForFingerprint, parseTargetCacheBank } from "./bassIdentityReconciliation";
import { publishBassReconciliationStatus, readBassReconciliationStatus } from "./bassReconciliationStatus";

export {
  BASS_AUTHORITY_STATUS,
  buildPersistedBassAuthority,
  compactCompletedBassContract,
  isCompletedBassContract,
  isStructurallyCompleteBassContract,
  isAuthoritativeBassContract,
  isExportableBassContract,
  resolvePersistedBassAuthority,
  bassContractMatchesRequestedP14,
};

const memoryByProject = new Map();
const listeners = new Set();
const writeQueues = new Map();
const syncSignatures = new Map();
const cachedSettlements = new WeakMap();

// DB write coalescing for the authority row lives in bassAuthorityWriteQueue.js.

// ── Project-keyed refcounted authority manager ──────────────────────────
// Ensures ONE initial hydration per project regardless of how many React
// consumers call useCompletedBassAuthority. Runtime updates are published
// directly by BassBackgroundAnalysisOwner through this same module. We do not
// attach an entity realtime listener: ProjectAnalysisCache records exceed the
// broadcast field limit, so those broadcasts are stubs and only create noisy
// SDK console errors before a full hydrate is required anyway.
const projectAuthorityState = new Map();

function ensureProjectAuthorityState(key) {
  if (!projectAuthorityState.has(key)) {
    projectAuthorityState.set(key, {
      refCount: 0,
      hydrationInFlight: null,
      hydrationStarted: false,
      hydrationSettled: false,
    });
  }
  return projectAuthorityState.get(key);
}

// #1: Explicit completed-bass-authority hydration-settled flag. True only
// after hydrateCompletedBassAuthority has finished (success or fail) for the
// current acquisition cycle. While false, LOADING must not be overwritten by
// terminal BLOCKED/UNCALCULATED and resolveBassReadiness must keep the rating
// pending so a provisional ASDR cannot publish before the persisted authority
// arrives.
function currentHydrationSettled(key) {
  const state = projectAuthorityState.get(key);
  return state ? state.hydrationSettled === true : false;
}

function markHydrationSettled(key) {
  const state = ensureProjectAuthorityState(key);
  if (state.hydrationSettled) return;
  state.hydrationSettled = true;
  const current = memoryByProject.get(key);
  if (current) {
    const { projectId, versionId } = parseBassCacheKey(key);
    setMemory(projectId, versionId, { ...current });
    // Wire existing recommendation hydration: restore the persisted
    // Recommendation Engine output from ProjectAnalysisCache into the
    // in-memory recommendation store so ADI can read it on cold load.
    const resultFingerprint = current?.contract?.job?.resultFingerprint || current?.currentFingerprint || null;
    if (resultFingerprint) {
      hydrateRecommendation(projectId, versionId, resultFingerprint).catch(() => {});
    }
  } else {
    notify();
  }
}

function startProjectHydration(key, { force = false } = {}) {
  const state = ensureProjectAuthorityState(key);
  if (state.hydrationInFlight) return state.hydrationInFlight;
  state.hydrationSettled = false;
  const { projectId, versionId } = parseBassCacheKey(key);
  state.hydrationInFlight = hydrateCompletedBassAuthority(projectId, versionId, { force }).finally(() => {
    state.hydrationInFlight = null;
    markHydrationSettled(key);
  });
  return state.hydrationInFlight;
}

function acquireProjectAuthority(key) {
  const state = ensureProjectAuthorityState(key);
  state.refCount += 1;
  if (!state.hydrationStarted) {
    state.hydrationStarted = true;
    startProjectHydration(key);
  }
}

function releaseProjectAuthority(key) {
  const state = projectAuthorityState.get(key);
  if (!state) return;
  state.refCount = Math.max(0, state.refCount - 1);
  if (state.refCount === 0) {
    state.hydrationStarted = false;
    state.hydrationInFlight = null;
    state.hydrationSettled = false;
  }
}

// Stable signature for snapshot equality — ignores transient object identity,
// timestamps, and noise. Uses the canonical result fingerprint + status.
function authoritySignature(a) {
  if (!a) return "";
  return JSON.stringify({
    s: a.status,
    a: a.authorityStatus,
    cf: a.currentFingerprint || null,
    rf: a.contract?.job?.resultFingerprint || null,
    sc: a.contract?.selectedCandidateId || null,
    // Recommendation is part of the published snapshot. A cold-load compact
    // contract without it must not suppress hydration of the saved decision.
    rec: a.contract?.recommendation || null,
    roomCurvePoints: a.contract?.graphPayload?.roomResponseCurve?.length || 0,
    seatRoomCurves: a.contract?.graphPayload?.perSeatRoomResponseCurves?.length || 0,
    sc2: a.structurallyComplete,
    au: a.authoritative,
    ex: a.exportable,
    pr: a.publicationRejectionReason || null,
    e: a.errorMessage || null,
    hs: a.hydrationSettled === true,
  });
}

// Composite key: projectId::versionId. Never use projectId alone — two
// versions of the same project must never share an in-memory cache entry.
const projectKey = (projectId, versionId) => bassCacheKey(projectId, versionId);
const emptyAuthority = (projectId, versionId) => ({
  projectId: projectKey(projectId, versionId),
  status: "loading",
  authorityStatus: BASS_AUTHORITY_STATUS.LOADING,
  currentFingerprint: null,
  contract: null,
  errorMessage: null,
  structurallyComplete: false,
  authoritative: false,
  exportable: false,
  publicationRejectionReason: null,
  hydrationSettled: false,
});

function notify() {
  listeners.forEach((listener) => listener());
}

function setMemory(projectId, versionId, authority) {
  const key = projectKey(projectId, versionId);
  const previous = memoryByProject.get(key);
  // Merge the current hydrationSettled flag so every stored authority object
  // carries it and useSyncExternalStore snapshots stay referentially stable
  // until a real state change (or the hydration-settled transition) occurs.
  const withSettled = { ...authority, hydrationSettled: currentHydrationSettled(key) };

  // Publishing the same semantic authority again must be a no-op. The bass
  // owner can legitimately recompute an equivalent blocked/updating snapshot
  // during React renders; notifying every ASDR candidate for that identical
  // snapshot creates a self-sustaining rerender loop.
  if (previous && authoritySignature(previous) === authoritySignature(withSettled)) {
    return previous;
  }

  memoryByProject.set(key, withSettled);
  notify();
  return withSettled;
}

export function publishCompletedBassContract(projectId, versionId, contract) {
  assertNotAuthoritativeReadOnly('publishCompletedBassContract', 'publish-completed-bass');
  if (!isStructurallyCompleteBassContract(contract)) return false;
  const compact = retainCompletedBassGraphEvidence(compactCompletedBassContract(contract), memoryByProject.get(projectKey(projectId, versionId))?.contract);
  const authoritative = isAuthoritativeBassContract(compact);
  const exportable = authoritative;
  const publicationRejectionReason = !authoritative
    ? (diagnoseAuthoritative(compact)?.reason || compact?.metricPublication?.publicationRejectionReason || "metric-publication-invalid")
    : null;
  setMemory(projectId, versionId, {
    projectId: projectKey(projectId, versionId),
    status: "complete",
    authorityStatus: authoritative ? BASS_AUTHORITY_STATUS.AUTHORITATIVE : BASS_AUTHORITY_STATUS.NOT_VERIFIED,
    currentFingerprint: compact.job.resultFingerprint,
    contract: compact,
    errorMessage: null,
    structurallyComplete: true,
    authoritative,
    exportable,
    publicationRejectionReason,
  });
  // FIX 4: Return true ONLY when the contract is authoritatively accepted.
  // A structurally stored but NOT_VERIFIED contract must return false so
  // callers treat it as a terminal rejected state, not success.
  return authoritative;
}

/**
 * Publish a cached compact contract directly as the live authority.
 * Used when the user switches to a P14 target that has already been
 * precomputed by the background scheduler. Skips the optimiser entirely.
 *
 * The compact contract must be authoritative (isAuthoritativeBassContract).
 * This does NOT call compactCompletedBassContract — the input is already compact.
 */
export function publishCachedCompactBassContract(projectId, versionId, compactContract, expectedFingerprint = null, requestedP14Identity = null, { persist = false } = {}) {
  assertNotAuthoritativeReadOnly('publishCachedCompactBassContract', 'publish-cached-compact-bass');
  if (!compactContract || !isAuthoritativeBassContract(compactContract)) return false;
  // Stage 3: cached target must contain the finished graph payload.
  if (!compactContract?.graphPayload?.postEqRspCurve?.length) return false;
  const resultFingerprint = compactContract.job?.resultFingerprint || null;
  if (expectedFingerprint && resultFingerprint !== expectedFingerprint) return false;
  if (requestedP14Identity && !bassContractMatchesRequestedP14(compactContract, requestedP14Identity)) return false;
  const key = projectKey(projectId, versionId);
  compactContract = retainCompletedBassGraphEvidence(compactContract, memoryByProject.get(key)?.contract);
  setMemory(projectId, versionId, {
    projectId: key,
    status: "complete",
    authorityStatus: BASS_AUTHORITY_STATUS.AUTHORITATIVE,
    currentFingerprint: resultFingerprint,
    contract: compactContract,
    errorMessage: null,
    structurallyComplete: true,
    authoritative: true,
    exportable: true,
    publicationRejectionReason: null,
  });
  if (persist) syncCachedCompactBassAuthority(projectId, versionId, compactContract);
  return true;
}

/**
 * Publish a cached LIMITED P14 contract as the live authority.
 *
 * A LIMITED contract is a terminal engineering result where the requested P14
 * dBC is physically unattainable. It is structurally complete but NOT
 * authoritative (no P18/P19/P20). The authority status is set to LIMITED so
 * downstream consumers can distinguish "capability below target" from
 * "calculating" or "error".
 *
 * Does NOT persist to the DB — LIMITED contracts are cache-only. The DB
 * current authority remains on the last authoritative result so reopening
 * the project restores a valid authoritative state, not a dead-end LIMITED.
 */
export function publishCachedLimitedBassContract(projectId, versionId, compactContract, expectedFingerprint = null, requestedP14Identity = null) {
  assertNotAuthoritativeReadOnly('publishCachedLimitedBassContract', 'publish-cached-limited-bass');
  if (!compactContract || !isValidLimitedP14Contract(compactContract)) return false;
  const resultFingerprint = compactContract.job?.resultFingerprint || null;
  if (expectedFingerprint && resultFingerprint !== expectedFingerprint) return false;
  if (requestedP14Identity && !bassContractMatchesRequestedP14(compactContract, requestedP14Identity)) return false;
  const key = projectKey(projectId, versionId);
  setMemory(projectId, versionId, {
    projectId: key,
    status: "complete",
    authorityStatus: BASS_AUTHORITY_STATUS.LIMITED,
    currentFingerprint: resultFingerprint,
    contract: compactContract,
    errorMessage: null,
    structurallyComplete: true,
    authoritative: false,
    exportable: false,
    publicationRejectionReason: "p14-capability-limited",
  });
  return true;
}

export function markBassAuthorityUpdating(projectId, versionId, currentFingerprint) {
  assertNotAuthoritativeReadOnly('markBassAuthorityUpdating', 'mark-bass-updating');
  const key = projectKey(projectId, versionId);
  const previous = memoryByProject.get(key) || emptyAuthority(projectId, versionId);
  if (previous.authoritative && previous.contract && currentFingerprint && previous.currentFingerprint === currentFingerprint) {
    return previous;
  }
  // Published Engineering Authority model: the published contract remains the
  // authoritative contract throughout recalculation. Only the authority status
  // changes to UPDATING. The contract, its authority flags, and its fingerprint
  // are preserved until publishCompletedBassContract() atomically replaces it.
  if (previous.contract) {
    return setMemory(projectId, versionId, {
      ...previous,
      status: "updating",
      authorityStatus: BASS_AUTHORITY_STATUS.UPDATING,
      currentFingerprint: currentFingerprint || previous.currentFingerprint || null,
      errorMessage: null,
      publicationRejectionReason: null,
    });
  }
  // No published contract yet — fresh calculation, no contract to preserve.
  setMemory(projectId, versionId, {
    ...previous,
    status: currentFingerprint ? "updating" : "uncalculated",
    authorityStatus: currentFingerprint ? BASS_AUTHORITY_STATUS.UPDATING : BASS_AUTHORITY_STATUS.UNCALCULATED,
    currentFingerprint: currentFingerprint || null,
    contract: null,
    errorMessage: null,
    structurallyComplete: false,
    authoritative: false,
    exportable: false,
    publicationRejectionReason: null,
  });
}

export function markBassAuthorityStale(projectId, versionId, currentFingerprint, { persist = true } = {}) {
  assertNotAuthoritativeReadOnly('markBassAuthorityStale', 'mark-bass-stale');
  const key = projectKey(projectId, versionId);
  const previous = memoryByProject.get(key) || emptyAuthority(projectId, versionId);
  if (!previous.contract) return previous;
  if (
    previous.authorityStatus === BASS_AUTHORITY_STATUS.STALE
    && previous.currentFingerprint === (currentFingerprint || null)
  ) return previous;

  // Published Engineering Authority model: the published contract remains
  // the authoritative contract. Only the authority status changes to STALE.
  // Fix 1: a stale authority is NOT authoritative or exportable. Without this,
  // the UI can report "Performance is current" while the published contract is
  // for a different physical design than the live one.
  const next = setMemory(projectId, versionId, {
    ...previous,
    status: "stale",
    authorityStatus: BASS_AUTHORITY_STATUS.STALE,
    currentFingerprint: currentFingerprint || null,
    errorMessage: null,
    publicationRejectionReason: null,
    authoritative: false,
    exportable: false,
  });
  if (persist) syncStaleBassAuthority(projectId, versionId, currentFingerprint || null);
  return next;
}

export function markBassAuthorityFailed(projectId, versionId, currentFingerprint, errorMessage) {
  assertNotAuthoritativeReadOnly('markBassAuthorityFailed', 'mark-bass-failed');
  reportClientFailure({code:'BASS_CALCULATION_FAILED',operation:'bass-calculation',projectId,versionId,detail:errorMessage});
  const previous = memoryByProject.get(projectKey(projectId, versionId)) || emptyAuthority(projectId, versionId);
  // Published Engineering Authority model: the published contract remains
  // visible even when recalculation fails. Only the authority status changes
  // to ERROR; the contract and its authority flags are preserved.
  if (previous.contract) {
    return setMemory(projectId, versionId, {
      ...previous,
      status: "error",
      authorityStatus: BASS_AUTHORITY_STATUS.ERROR,
      currentFingerprint: currentFingerprint || previous.currentFingerprint || null,
      errorMessage: typeof errorMessage === "string" && errorMessage.trim() ? errorMessage : "Bass analysis failed",
      publicationRejectionReason: null,
    });
  }
  setMemory(projectId, versionId, {
    ...previous,
    status: "error",
    authorityStatus: BASS_AUTHORITY_STATUS.ERROR,
    currentFingerprint: currentFingerprint || null,
    contract: null,
    errorMessage: typeof errorMessage === "string" && errorMessage.trim() ? errorMessage : "Bass analysis failed",
    structurallyComplete: false,
    authoritative: false,
    exportable: false,
    publicationRejectionReason: null,
  });
}

export function markBassAuthorityBlocked(projectId, versionId) {
  assertNotAuthoritativeReadOnly('markBassAuthorityBlocked', 'mark-bass-blocked');
  const key = projectKey(projectId, versionId);
  const previous = memoryByProject.get(key) || emptyAuthority(projectId, versionId);
  if (previous.authoritative && previous.contract) {
    return previous;
  }
  if (!currentHydrationSettled(key) && previous.authorityStatus === BASS_AUTHORITY_STATUS.LOADING) {
    return previous;
  }
  setMemory(projectId, versionId, {
    ...previous,
    status: "blocked",
    authorityStatus: BASS_AUTHORITY_STATUS.BLOCKED,
    currentFingerprint: null,
    contract: null,
    errorMessage: null,
    structurallyComplete: false,
    authoritative: false,
    exportable: false,
    publicationRejectionReason: null,
  });
}

/**
 * Persist a cached compact contract as the current completed authority.
 * Used when the user switches to a precomputed P14 target — the cached
 * compact contract becomes the current completed authority and must
 * persist so it survives project close/reopen.
 *
 * Unlike syncPersistentBassAuthority, this accepts an ALREADY-compact
 * contract and does NOT re-compact it (which would lose the graphPayload).
 */
export function syncCachedCompactBassAuthority(projectId, versionId, compactContract) {
  assertNotAuthoritativeReadOnly('syncCachedCompactBassAuthority', 'sync-db-cached-compact');
  const key = projectKey(projectId, versionId);
  if (key === "free::free") return Promise.resolve(null);
  if (!compactContract || !isAuthoritativeBassContract(compactContract)) return Promise.resolve(null);
  if (!compactContract?.graphPayload?.postEqRspCurve?.length) return Promise.resolve(null);
  const currentFingerprint = compactContract.job?.resultFingerprint || null;
  const signature = `cached:${currentFingerprint || ""}|${canonicalSavedValue(compactContract)}`;
  if (syncSignatures.get(key) === signature) {
    const existing = writeQueues.get(key);
    return cachedSettlements.get(existing) || existing || Promise.resolve(null);
  }
  syncSignatures.set(key, signature);
  const dbFilter = bassDbFilter(projectId, versionId);
  // Serialize preflight, not the coalescing timer. Otherwise a fast A→B→A
  // seals and writes B before A is even allowed into the same queue.
  // The public promise still waits for durable acknowledgement. Publication
  // drains the preflight chain and explicitly flushes the last queued write.
  let settlement;
  const queued = (writeQueues.get(key) || Promise.resolve()).then(async () => {
    if (syncSignatures.get(key) !== signature) return memoryByProject.get(key) || null;
    // An earlier selection may already have sealed its write. Reading A
    // while B is being stored is not durable proof of the return to A.
    const competing = hasOutstandingBassWrite(key);
    let record;
    try {
      record = await readProjectAnalysisCacheRecord(projectId, versionId);
    } catch (error) {
      if (syncSignatures.get(key) === signature) syncSignatures.delete(key);
      publishBassReconciliationStatus(projectId, versionId, {
        readStatus: "unavailable", readError: error?.message || String(error),
      });
      return null;
    }
    if (syncSignatures.get(key) !== signature) return memoryByProject.get(key) || null;
    const saved = resolvePersistedBassAuthority(key, buildHydratedPersistedWrapper(record), {
      bankTargets: parseTargetCacheBank(record?.target_cache).targets,
    });
    publishBassReconciliationStatus(projectId, versionId, {
      readStatus: record ? "verified" : "missing", readError: null,
      savedFingerprint: saved?.authoritative ? saved.currentFingerprint : null,
    });
    if (!competing && !hasOutstandingBassWrite(key) && saved?.authoritative && saved.currentFingerprint === currentFingerprint
        && canonicalSavedValue(saved.contract) === canonicalSavedValue(compactContract)) {
      return memoryByProject.get(key) || setMemory(projectId, versionId, saved);
    }
    try {
      const existing = record ? {
        version: record.completed_cache_version,
        instanceAuthorityVersion: record.instance_authority_version,
        metricSchemaVersion: record.metric_schema_version,
        currentFingerprint: record.current_fingerprint,
        status: record.status,
        completedByFingerprint: record.completed_by_fingerprint,
      } : null;
      const persisted = buildPersistedBassAuthority(existing, currentFingerprint, compactContract, false);
      const payload = {
        ...dbFilter,
        completed_cache_version: COMPLETED_BASS_CACHE_VERSION,
        instance_authority_version: INSTANCE_AUTHORITY_VERSION,
        metric_schema_version: RP22_BASS_METRIC_SCHEMA_VERSION,
        current_fingerprint: persisted.currentFingerprint,
        status: persisted.status,
        completed_by_fingerprint: persisted.completedByFingerprint,
      };
      // Await the durable outcome; promotion itself has already notified readers.
      publishBassReconciliationStatus(projectId, versionId, { writeAttempted: true });
      settlement = queueBassAuthorityWrite(key, signature, record, payload).then(savedOk => {
        const live = memoryByProject.get(key);
        if (syncSignatures.get(key) !== signature) return live || null;
        if (!savedOk) { syncSignatures.delete(key); return live || null; }
        const resolved = resolvePersistedBassAuthority(key, persisted);
        if (resolved?.authoritative && (!live || live.currentFingerprint === currentFingerprint)) {
          return setMemory(projectId, versionId, resolved);
        }
        return live || resolved;
      });
      return memoryByProject.get(key) || null;
    } catch (e) {
      syncSignatures.delete(key);
      publishBassReconciliationStatus(projectId, versionId, {
        writeSucceeded: false, writeError: e?.message || String(e),
      });
      return null;
    }
  });
  writeQueues.set(key, queued);
  const durable = queued.then(value => settlement || value);
  cachedSettlements.set(queued, durable);
  return durable;
}

export function syncStaleBassAuthority(projectId, versionId, currentFingerprint) {
  assertNotAuthoritativeReadOnly('syncStaleBassAuthority', 'sync-db-stale');
  const key = projectKey(projectId, versionId);
  if (key === "free::free" || !currentFingerprint) return Promise.resolve(null);
  const signature = `stale:${currentFingerprint}`;
  if (syncSignatures.get(key) === signature) return writeQueues.get(key) || Promise.resolve(null);
  syncSignatures.set(key, signature);
  const dbFilter = bassDbFilter(projectId, versionId);

  const queued = (writeQueues.get(key) || Promise.resolve()).then(async () => {
    try {
      // FIX 4: Check the live in-memory authority BEFORE writing stale state
      // to DB. If the authority has moved on (e.g. via publishCachedCompactBassContract
      // during a Restore Previous Design), skip the stale DB write entirely.
      // This prevents a stale DB state from overwriting a restored authoritative
      // state, which would cause hydration after refresh to load STALE.
      const liveBefore = memoryByProject.get(key);
      if (liveBefore?.authorityStatus !== BASS_AUTHORITY_STATUS.STALE
        || liveBefore?.currentFingerprint !== currentFingerprint) {
        return liveBefore || null;
      }

      const record = await readProjectAnalysisCacheRecord(projectId, versionId);
      const existing = record ? {
        version: record.completed_cache_version,
        instanceAuthorityVersion: record.instance_authority_version,
        metricSchemaVersion: record.metric_schema_version,
        currentFingerprint: record.current_fingerprint,
        status: record.status,
        completedByFingerprint: record.completed_by_fingerprint,
      } : null;
      const persisted = {
        ...buildPersistedBassAuthority(existing, currentFingerprint, null, false),
        status: "stale",
      };
      const payload = {
        ...dbFilter,
        completed_cache_version: COMPLETED_BASS_CACHE_VERSION,
        instance_authority_version: INSTANCE_AUTHORITY_VERSION,
        metric_schema_version: RP22_BASS_METRIC_SCHEMA_VERSION,
        current_fingerprint: persisted.currentFingerprint,
        status: persisted.status,
        completed_by_fingerprint: persisted.completedByFingerprint,
      };

      // FIX 4: Re-check the live authority AFTER the async DB read. If the
      // authority changed during the await (e.g. a restore published an
      // authoritative contract), skip the stale DB write.
      const liveAfterRead = memoryByProject.get(key);
      if (liveAfterRead?.authorityStatus !== BASS_AUTHORITY_STATUS.STALE
        || liveAfterRead?.currentFingerprint !== currentFingerprint) {
        return liveAfterRead || null;
      }

      // Coalesced write (see queueBassAuthorityWrite): a stale mark is often
      // re-synced while the design is still settling, and every one of those
      // used to be an entity write.
      queueBassAuthorityWrite(key, signature, record, payload).then(saved => { if (!saved) syncSignatures.delete(key); });

      const live = memoryByProject.get(key);
      if (
        live?.authorityStatus === BASS_AUTHORITY_STATUS.STALE
        && live?.currentFingerprint === currentFingerprint
      ) {
        return setMemory(projectId, versionId, resolvePersistedBassAuthority(key, persisted, { bankTargets: parseTargetCacheBank(record?.target_cache).targets }));
      }
      return live || null;
    } catch (e) {
      return memoryByProject.get(key) || null;
    }
  });
  writeQueues.set(key, queued);
  return queued;
}

export function syncPersistentBassAuthority(projectId, versionId, currentFingerprint, contract) {
  assertNotAuthoritativeReadOnly('syncPersistentBassAuthority', 'sync-db-persistent');
  const key = projectKey(projectId, versionId);
  if (key === "free::free") return Promise.resolve(null);
  const isAlreadyCompact = contract && !contract.finalOptimisedBassResponse && contract.graphPayload;
  const completed = isAlreadyCompact ? contract : compactCompletedBassContract(contract);
  const signature = `${currentFingerprint || ""}|${canonicalSavedValue(completed)}`;
  if (syncSignatures.get(key) === signature) return writeQueues.get(key) || Promise.resolve(null);
  syncSignatures.set(key, signature);
  const dbFilter = bassDbFilter(projectId, versionId);
  const queued = (writeQueues.get(key) || Promise.resolve()).then(async () => {
    let record;
    try {
      record = await readProjectAnalysisCacheRecord(projectId, versionId);
    } catch (error) {
      syncSignatures.delete(key);
      publishBassReconciliationStatus(projectId, versionId, {
        readStatus: "unavailable", readError: error?.message || String(error),
      });
      throw Object.assign(new Error("The saved bass evidence could not be read.", { cause: error }),
        { code: "BASS_EVIDENCE_READ_UNAVAILABLE" });
    }
    publishBassReconciliationStatus(projectId, versionId, {
      readStatus: record ? "verified" : "missing", readError: null,
    });
    const existing = record ? {
      version: record.completed_cache_version,
      instanceAuthorityVersion: record.instance_authority_version,
      metricSchemaVersion: record.metric_schema_version,
      currentFingerprint: record.current_fingerprint,
      status: record.status,
      completedByFingerprint: record.completed_by_fingerprint,
    } : null;
    const persisted = buildPersistedBassAuthority(existing, currentFingerprint, completed, !completed);
    const payload = {
      ...dbFilter,
      completed_cache_version: COMPLETED_BASS_CACHE_VERSION,
      instance_authority_version: INSTANCE_AUTHORITY_VERSION,
      metric_schema_version: RP22_BASS_METRIC_SCHEMA_VERSION,
      current_fingerprint: persisted.currentFingerprint,
      status: persisted.status,
      completed_by_fingerprint: persisted.completedByFingerprint,
    };
    // Coalesced: the current authority is re-published as each background target
    // settles, so the row is written at the end of that burst — and only when it
    // does not already hold this authority.
    queueBassAuthorityWrite(key, signature, record, payload).then(saved => { if (!saved) syncSignatures.delete(key); });
    const resolved = resolvePersistedBassAuthority(key, persisted);
    if (syncSignatures.get(key) !== signature) return memoryByProject.get(key) || null;
    if (!completed && resolved && !resolved.authoritative) {
      return memoryByProject.get(key) || resolved;
    }
    return setMemory(projectId, versionId, resolved);
  });
  // A failed read-back must not poison this version's write chain: the chain is
  // what every later save — including a Retry save — is appended to, and a
  // rejected chain would silently skip every subsequent write.
  writeQueues.set(key, queued.catch(() => null));
  return queued;
}

export async function hydrateCompletedBassAuthority(projectId, versionId, { force = false } = {}) {
  const key = projectKey(projectId, versionId);
  if (key === "free::free") return setMemory(projectId, versionId, { ...emptyAuthority(projectId, versionId), status: "uncalculated", authorityStatus: BASS_AUTHORITY_STATUS.UNCALCULATED });
  const current = memoryByProject.get(key);
  if (!force && current?.status === "error" && current.errorMessage
      && readBassReconciliationStatus(projectId, versionId)?.readStatus !== "unavailable") return current;
  try {
    const record = await readProjectAnalysisCacheRecord(projectId, versionId, { force });
    const persisted = buildHydratedPersistedWrapper(record);
    // The SAME cache record carries the P14 target bank. Pass it so a
    // current_fingerprint the capped completed-snapshot map no longer holds is
    // still recognised as a saved contract for this design instead of stale.
    const bank = parseTargetCacheBank(record?.target_cache);
    const next = resolvePersistedBassAuthority(key, persisted, { bankTargets: bank.targets });
    publishBassReconciliationStatus(projectId, versionId, {
      readStatus: record ? "verified" : "missing", readError: null,
      savedFingerprint: next?.authoritative ? next.currentFingerprint : null,
    });
    const live = memoryByProject.get(key);
    if (live?.authoritative && live !== current && live.currentFingerprint !== next?.currentFingerprint) return live;
    if (current?.authoritative && current?.contract && !next?.authoritative) {
      return current;
    }
    if (current && authoritySignature(current) === authoritySignature(next)) {
      return current;
    }
    return setMemory(projectId, versionId, next);
  } catch (e) {
    publishBassReconciliationStatus(projectId, versionId, {
      readStatus: "unavailable", readError: e?.message || String(e),
    });
    const retained = memoryByProject.get(key);
    if (retained?.authoritative && retained?.contract) return retained;
    return setMemory(projectId, versionId, {
      ...(current || emptyAuthority(projectId, versionId)),
      projectId: key,
      status: "error",
      authorityStatus: BASS_AUTHORITY_STATUS.ERROR,
      errorMessage: "Bass authority hydration failed",
      publicationRejectionReason: null,
    });
  }
}

export function retryCompletedBassAuthority(projectId, versionId) {
  const key = projectKey(projectId, versionId);
  const state = ensureProjectAuthorityState(key);
  state.hydrationStarted = true;
  return startProjectHydration(key, { force: true });
}

/**
 * Offer the current authoritative result to durable storage again after a failed
 * write, and WAIT for that write's durable outcome.
 *
 * The write signature guard exists to stop the same authority being written
 * twice in a burst; a genuine FAILURE must still be retryable, so the guard for
 * this version is cleared first. Nothing is recalculated, regraded or
 * recompacted — the identical authoritative contract is handed to the identical
 * write path.
 *
 * ORDER IS THE CONTRACT. The write is queued and then flushed, and this promise
 * resolves only once that write has actually completed or failed, so a caller
 * can begin engineering publication only after the result is provably stored.
 * The completed result, its fingerprint, its raw response curves and its
 * P14/P18/P19/P20 assessments stay in memory untouched whatever the outcome, so
 * a further retry re-offers exactly the same result.
 *
 * @returns {Promise<{ persisted: boolean, fingerprint: string|null, error: string|null }>}
 */
export async function retryBassAuthorityPersistence(projectId, versionId) {
  const key = projectKey(projectId, versionId);
  const authority = memoryByProject.get(key);
  const contract = authority?.contract || null;
  const fingerprint = contract?.job?.resultFingerprint || authority?.currentFingerprint || null;
  if (!contract || !fingerprint || authority?.authoritative !== true) {
    return {
      persisted: false,
      fingerprint,
      error: "No completed bass result is held for this version, so there is nothing to save.",
    };
  }
  // The retry is in flight: clear the previous refusal so the report shows the
  // save being attempted again rather than a stale failure.
  publishBassReconciliationStatus(projectId, versionId, {
    writeAttempted: true,
    writeSucceeded: null,
    writeError: null,
    writeFailedFingerprint: null,
  });
  try {
    syncSignatures.delete(key);
    await syncPersistentBassAuthority(projectId, versionId, fingerprint, contract);
    // Settle the coalesced row write and await its outcome — never publication.
    const persisted = (await flushBassAuthorityWrite(projectId, versionId)) === true;
    return {
      persisted,
      fingerprint,
      error: persisted
        ? null
        : (readBassReconciliationStatus(projectId, versionId)?.writeError
          || "The bass result could not be saved."),
    };
  } catch (e) {
    if (e?.code === "BASS_EVIDENCE_READ_UNAVAILABLE") {
      return { persisted: false, fingerprint, error: e.message };
    }
    const error = `Save of ${fingerprint} failed: ${e?.message || String(e)}`;
    publishBassReconciliationStatus(projectId, versionId, {
      writeSucceeded: false,
      writeError: error,
      writeFailedFingerprint: fingerprint,
    });
    return { persisted: false, fingerprint, error };
  }
}

export function getCompletedBassAuthority(projectId, versionId) {
  const key = projectKey(projectId, versionId);
  if (!memoryByProject.has(key)) memoryByProject.set(key, emptyAuthority(projectId, versionId));
  return memoryByProject.get(key);
}
export const getCompletedBassContract = (projectId, versionId) => getCompletedBassAuthority(projectId, versionId).contract;

export function hasAuthoritativeResult(projectId, versionId, fingerprint = null) {
  const key = projectKey(projectId, versionId);
  const authority = memoryByProject.get(key);
  if (!authority || !authority.authoritative || !authority.contract) return false;
  if (fingerprint && authority.currentFingerprint !== fingerprint) return false;
  return true;
}

export function isBassAuthorityHydrationSettled(projectId, versionId) {
  return currentHydrationSettled(projectKey(projectId, versionId));
}

export function useCompletedBassAuthority(projectId, versionId) {
  const key = projectKey(projectId, versionId);
  const authority = useSyncExternalStore(
    (listener) => { listeners.add(listener); return () => listeners.delete(listener); },
    () => getCompletedBassAuthority(projectId, versionId),
    () => getCompletedBassAuthority(projectId, versionId),
  );
  useEffect(() => {
    acquireProjectAuthority(key);
    return () => releaseProjectAuthority(key);
  }, [key]);
  return authority;
}

export function useCompletedBassContract(projectId, versionId) {
  return useCompletedBassAuthority(projectId, versionId).contract;
}

/**
 * Reconcile the persisted bass authority against the identity REBUILT from the
 * fully hydrated design.
 *
 * This is the restore step the persisted row could never perform on its own: the
 * row stores a fingerprint, not the design inputs, so only a live identity can
 * prove whether a saved contract still describes the design being opened. On a
 * match the saved contract is promoted to CURRENT/AUTHORITATIVE and the row is
 * rewritten with status complete and current_fingerprint = the matched contract,
 * so reports, the Design Rating and the P14/P18/P19/P20 badges read a current
 * authority on this and every future open.
 *
 * Nothing is calculated, regraded, or recomputed — the saved contract is used
 * exactly as stored. On no match the authority stays stale and the caller can
 * report which inputs moved (from the stored input digest).
 *
 * Match order (first match wins):
 *   1. completed_by_fingerprint[rebuilt fingerprint]
 *   2. the P14 target bank in the same cache record (any target key) — the bank
 *      holds every verified contract for the design, including any the capped
 *      completed map has evicted.
 *
 * @returns {Promise<{ matched: boolean, fingerprint: string|null, source: string|null, reason: string|null }>}
 */
export async function reconcileBassAuthorityWithPersisted(projectId, versionId, { identity = null, requestedP14Identity = null, verifyIdentity = null } = {}) {
  assertNotAuthoritativeReadOnly('reconcileBassAuthorityWithPersisted', 'reconcile-bass-authority');
  const key = projectKey(projectId, versionId);
  const fingerprint = identity?.cacheKey || null;
  // Reconciliation is scoped by project ID, version ID AND fingerprint — never
  // fingerprint alone. An unresolved scope where EITHER dimension is still
  // "free" can never identify a real saved contract, so it is rejected before
  // any read or write: matching by fingerprint alone would let a contract built
  // for one project/version be promoted for another.
  if (!projectId || String(projectId) === "free" || !versionId || String(versionId) === "free") {
    return { matched: false, fingerprint, source: null, reason: "free-scope" };
  }
  if (!fingerprint) return { matched: false, fingerprint: null, source: null, reason: "missing-rebuilt-identity" };

  const current = memoryByProject.get(key);
  if (current?.authoritative && current?.contract && current?.currentFingerprint === fingerprint) {
    return { matched: true, fingerprint, source: "memory", reason: null, contract: current.contract };
  }

  let record = null;
  try {
    record = await readProjectAnalysisCacheRecord(projectId, versionId);
  } catch (e) {
    publishBassReconciliationStatus(projectId, versionId, {
      readStatus: "unavailable", readError: e?.message || String(e),
    });
    return { matched: false, fingerprint, source: null, reason: "cache-record-unavailable" };
  }
  // The identity may have moved while the record was being read (hydration still
  // settling, a design edit in flight). A contract is never promoted from an
  // identity that no longer describes the live design — the caller re-checks it
  // here, before anything is published or written.
  if (typeof verifyIdentity === "function" && verifyIdentity() !== true) {
    return { matched: false, fingerprint, source: null, reason: "identity-changed-during-read", writeAttempted: false };
  }
  const bank = parseTargetCacheBank(record?.target_cache);
  const selectedBankFingerprint = bank.targets?.[identity?.selectedTarget?.targetKey]?.job?.resultFingerprint || null;
  publishBassReconciliationStatus(projectId, versionId, {
    bassRowReceived: !!record,
    targetBankReceived: !!record?.target_cache,
    bankTargetCount: Object.keys(bank.targets).length,
    bankBaseDesignFingerprint: bank.baseDesignFingerprint,
    selectedBankFingerprint,
  });
  if (!record) return { matched: false, fingerprint, source: null, reason: "missing bass row", writeAttempted: false };
  const match = findSavedContractForFingerprint({
    completedByFingerprint: record?.completed_by_fingerprint || {},
    bankTargets: bank.targets,
    fingerprint,
  });
  if (!match?.contract) {
    return {
      matched: false,
      fingerprint,
      source: null,
      reason: `no-saved-contract-for-rebuilt-identity: exact key not found in completed snapshots or ${Object.keys(bank.targets).length} bank targets; selected saved key ${selectedBankFingerprint || "absent"}; base design ${bank.baseDesignFingerprint === identity?.baseDesignFingerprint ? "matches" : "differs"}`,
      persistedFingerprint: record?.current_fingerprint || null,
      bankBaseDesignFingerprint: bank.baseDesignFingerprint || null,
      bankTargetCount: Object.keys(bank.targets || {}).length,
    };
  }
  // Validated by the SAME gates as any publication: authoritative, graph
  // complete, and matching the P14 target currently selected.
  const published = publishCachedCompactBassContract(projectId, versionId, match.contract, fingerprint, requestedP14Identity);
  if (!published) {
    return { matched: false, fingerprint, source: match.source, reason: "saved-contract-rejected-by-authority-gate" };
  }
  // The exact contract is already durable in the snapshot or P14 bank.
  // A passive reopen does not rewrite the active pointer.
  const alreadySaved = record?.status === "complete" && record?.current_fingerprint === fingerprint;
  publishBassReconciliationStatus(projectId, versionId, {
    matched: true,
    matchSource: match.source,
    matchedFingerprint: fingerprint,
    matchedTargetKey: match.targetKey || null,
    readStatus: "verified",
    readError: null,
    ...(alreadySaved ? { savedFingerprint: fingerprint } : {}),
    authorityStatusAfter: BASS_AUTHORITY_STATUS.AUTHORITATIVE,
    authorityCurrentFingerprintAfter: fingerprint,
  });
  return {
    matched: true,
    fingerprint,
    source: match.source,
    targetKey: match.targetKey || null,
    reason: null,
    contract: match.contract,
    writeAttempted: false,
  };
}

/**
 * Test-only: reset all in-memory completed bass authority state. Simulates
 * a fresh app restart so lifecycle tests can verify cache→authority promotion
 * without lingering state from a previous test.
 */
export function _resetCompletedBassStoreForTest() {
  memoryByProject.clear();
  writeQueues.clear();
  syncSignatures.clear();
  resetBassAuthorityWriteQueue();
  projectAuthorityState.clear();
  notify();
}
// Publication must wait for the store's pending read/compact/enqueue chain,
// not only for a write that has already reached the coalescing queue.
export async function settleCompletedBassPersistence(projectId, versionId) {
  const key=bassCacheKey(projectId,versionId);
  let pending=writeQueues.get(key);
  for(let attempt=0;pending && attempt<4;attempt++){
    await pending;
    const next=writeQueues.get(key);
    if(next===pending)break;
    pending=next;
  }
  return flushBassAuthorityWrite(projectId,versionId);
}