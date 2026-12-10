// useAlternativeProductPreparation.js — the owner's single Stage C hook.
//
// 1. Reuse: when the live design is exactly a design ADI already prepared (the
//    designer selected another model whose result is in the bounded alternative
//    cache), seed that verified contract into the existing target bank. The
//    existing cache-hit publication path then publishes it through the same
//    authority gate as any prepared target. Nothing is accepted unless its full
//    result fingerprint equals the live cache key and its P14 identity matches.
// 2. Prepare: once the selected result and the selected product's objective
//    family are complete, ask the predictive scheduler to work ahead, holding it
//    whenever higher-priority work is active.
//
// It never selects a product, moves a subwoofer or publishes anything itself.

import { useEffect, useMemo, useSyncExternalStore } from "react";
import { setTargetCacheEntry, setLimitedTargetCacheEntry } from "../p14TargetCache";
import { bassContractMatchesRequestedP14 } from "../completedBassResultStore";
import { getAlternativeProductScheduler } from "./alternativeProductScheduler";
import { getAlternativeResult, subscribeAlternativeResults, alternativeCacheRevision } from "./alternativeResultCache";

export function useAlternativeProductPreparation(p) {
  const {
    scopeId, versionId, baseDesignFingerprint, targetKey, cacheKey, requested, cachedContract,
    isProjectHydrationReady, targetCacheHydrated, manualAnalysisRequest, targetSweepArmed, foregroundReady,
    backgroundInputsReady, targetFamilyProgress, allTargets, designContextRef, authoritative, holdWork, subItems,
  } = p;
  const revision = useSyncExternalStore(subscribeAlternativeResults, alternativeCacheRevision, alternativeCacheRevision);
  const scheduler = getAlternativeProductScheduler();
  // Re-render when the predictive job starts or ends.
  useSyncExternalStore(scheduler.subscribeStatus, scheduler.getStatusRevision, scheduler.getStatusRevision);

  const preparedAlternative = useMemo(() => {
    if (cachedContract || !baseDesignFingerprint || !targetKey || !cacheKey || scopeId === "free") return null;
    const entry = getAlternativeResult(scopeId, versionId, baseDesignFingerprint, targetKey);
    if (!entry?.contract || entry.contract.job?.resultFingerprint !== cacheKey) return null;
    if (!bassContractMatchesRequestedP14(entry.contract, requested)) return null;
    return entry;
  }, [cachedContract, baseDesignFingerprint, targetKey, cacheKey, scopeId, versionId, requested, revision]);

  // Reuse a prepared result for exactly this design.
  useEffect(() => {
    if (!preparedAlternative || !isProjectHydrationReady || !targetCacheHydrated || manualAnalysisRequest) return;
    if (preparedAlternative.limited) {
      setLimitedTargetCacheEntry(scopeId, versionId, baseDesignFingerprint, targetKey, preparedAlternative.contract, { deferPersistence: true });
    } else {
      setTargetCacheEntry(scopeId, versionId, baseDesignFingerprint, targetKey, preparedAlternative.contract, { persist: false });
    }
  }, [preparedAlternative, isProjectHydrationReady, targetCacheHydrated, manualAnalysisRequest, scopeId, versionId, baseDesignFingerprint, targetKey]);

  const familyComplete = targetFamilyProgress.total > 0 && targetFamilyProgress.resolved >= targetFamilyProgress.total;
  const ready = targetSweepArmed && foregroundReady && familyComplete && backgroundInputsReady
    && !!baseDesignFingerprint && !!targetKey && scopeId !== "free" && authoritative?.assessCombined !== true;

  // Prepare alternatives while the application is otherwise idle.
  useEffect(() => {
    // Not ready (calculating, moving, changing product): pause, keep the plan and its
    // geometry anchor so a small movement does not restart the programme, and drop
    // anything prepared for a baseline the design has already left.
    if (!ready) { scheduler.suspend(baseDesignFingerprint, targetKey); return; }
    if (holdWork) { scheduler.hold(); return; }
    const context = designContextRef.current;
    scheduler.release();
    scheduler.schedule({
      projectId: scopeId, versionId, baseDesignFingerprint, foregroundTargetKey: targetKey, allTargets,
      live: {
        sources: context.sources, fingerprintInputs: context.fingerprintInputs, payload: context.payload,
        rspRawCurve: context.rspRawCurve, perSeatRawCurves: context.perSeatRawCurves, primarySeatIds: context.primarySeatIds,
        splConfig: authoritative.splConfig, optimisationTransitionHz: authoritative.optimisationTransitionHz,
        physics: authoritative.physics, qStrategy: authoritative.qStrategy, roomDims: authoritative.roomDims,
        seatingPositions: authoritative.seatingPositions, rspPosition: authoritative.rspPosition,
        subItems,
      },
    });
  }, [ready, holdWork, scopeId, versionId, baseDesignFingerprint, targetKey, allTargets]);

  useEffect(() => () => { getAlternativeProductScheduler().dispose(); }, [scopeId, versionId]);

  // The requested result is already being calculated by the predictive scheduler: the
  // owner waits for it (and reuses it) instead of starting an equivalent calculation.
  const equivalentInFlight = !!baseDesignFingerprint && !!targetKey && !cachedContract && !preparedAlternative
    && scheduler.isEquivalentInFlight(baseDesignFingerprint, targetKey);

  return { preparedAlternative, equivalentInFlight };
}