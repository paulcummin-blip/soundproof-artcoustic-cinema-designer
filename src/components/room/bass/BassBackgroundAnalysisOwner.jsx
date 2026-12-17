import { getProjectHydration } from "@/components/state/projectHydrationStore";
import React, { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useAppState } from "@/components/AppStateProvider"; import { allEnabledSubwoofersHaveModels } from "@/components/utils/subwooferDrawingAuthority";
import { getSaveMode } from "@/components/state/sharedProjectSave";
import { useEditingControlState } from "@/components/roomdesigner/useEditingControl";
import { selectCandidateFromPool } from "@/components/utils/bassOperatingEnvelopeOptimiser";
import { useAuthoritativeBassResponse } from "./useAuthoritativeBassResponse";
import { createBassBackgroundAnalysisStore } from "./bassBackgroundAnalysisStore";
import { useBassAnalysisContract } from "./useBassAnalysisContract";
import { BassResultsProvider, createBassResultsScope } from "./bassResultsStore";
import { buildBassResultCacheKey } from "./bassResultAuthority";
import { BASS_OPTIMISER_VERSIONS, bassOptimiserVersionSignature } from "./bassOptimiserWorkerProtocol";
import { BASS_AUTHORITY_STATUS, markBassAuthorityBlocked, markBassAuthorityFailed, markBassAuthorityStale, markBassAuthorityUpdating, publishCompletedBassContract, publishCachedCompactBassContract, publishCachedLimitedBassContract, syncPersistentBassAuthority, useCompletedBassAuthority, hasAuthoritativeResult, isAuthoritativeBassContract, isStructurallyCompleteBassContract, getCompletedBassContract, bassContractMatchesRequestedP14 } from "./completedBassResultStore";
import { resolveBassLifecycleState, BASS_LIFECYCLE_STATE, BASS_LIFECYCLE_COPY, BASS_COLD_RELOAD_RECOVERY_COPY } from "./bassCalculationLifecycle";
import { getLatestOptimiserRun } from "./optimiserPlan/optimiserRunAuthority.js";
import { canDisplayVerifiedTuning } from "./bda/hasCurrentBassResult.js";
import { useOptimiseWorkflowState } from "./optimiseWorkflow/optimiseWorkflowStore";
import { createDiagToken, recordDiagStage } from "./bassDiagTokenTrace";
import { computeBaseDesignFingerprint, buildP14TargetKey, buildP14TargetCombinations } from "./p14TargetDefinitions";
import { useBassAuthorityReconciliation } from "./useBassAuthorityReconciliation";
import { useRestoredOutdatedVerdict, useBassReadState, publishBassReconciliationStatus } from "./bassReconciliationStatus";
import { useTargetCacheEntry, useTargetCacheProgress, useTargetBankIdentity, clearTargetCacheForDesign, hydrateTargetCache, setTargetCacheEntry, flushTargetCachePersistence, useRestoreLock, clearRestoreLock, getRestoreLock, getTargetBankSnapshot } from "./p14TargetCache";
import { resolveBankIdentityCoherence, resolveLifecycleWithBankIdentity, shouldProtectBankFromSeed } from "./bankIdentityCoherence";
import { resolveRestoredAuthorityRebuild } from "./bda/restoreRecoveryAuthority";
import { hasCurrentBassResult } from "./bda/hasCurrentBassResult";
import { useIsRestoring, setRestoring } from "./bda/restoreStateStore";
import { beginP14AnalysisJob, publishP14AnalysisProgress, getP14AnalysisProgress } from "./p14AnalysisProgressStore";
import { getP14TargetBackgroundScheduler } from "./p14TargetBackgroundScheduler";
import { selectedPreparedProduct } from "./adiPredictive/alternativeResultCache.js";
import { isProductSubstitution } from "./automaticBassInitiation.js";
import { useAutomaticBassCalculation, useAutomaticSweepArming } from "./useAutomaticBassCalculation.js";
import { cancelP14SweepOnDesignChange } from "./p14SweepCancelAuthority";
import { useAlternativeProductPreparation } from "./adiPredictive/useAlternativeProductPreparation";
import { buildCaptureEligibilityDebug } from "./captureEligibilityDebug";
import { isBackgroundInputsReady } from "./backgroundInputReadiness";
import { resolveRoomPreviewState, DEFAULT_ROOM_PREVIEW_SELECTION } from "./roomPreviewEligibility";
import { safeConsole } from "@/components/utils/safeConsole";
import { resolveRspScreenFrontPlaneM, resolveRspScreenWidthM } from "@/components/room/rsp/screenGeometryResolver";
import { distanceFor57_5FromWidth } from "@/components/room/seatingUtils";
import { summariseAuthoritativeP19Seats } from "./p19SeatAuthority";
import { getScopedSeatIds } from "@/components/utils/seatScopeAuthority";
import {
  getIdleResumeDeadline,
  isUserInteracting,
} from "@/components/state/userInteractionStore.js";
import { subscribeSubDragLive, getSubDragLive } from "@/components/state/subDragLiveStore";
import { subscribeSeatDragLive, getSeatDragLive } from "@/components/state/seatDragLiveStore";
import { subscribeRspDragLive, getRspDragLive } from "@/components/state/rspDragLiveStore";

const OPTIMISER_VERSION_SIGNATURE = bassOptimiserVersionSignature();
import { useNormalizedPhysicsOptions } from "./useNormalizedPhysicsOptions";
import { useNormalizedRoomTransferLive } from "./useNormalizedRoomTransferLive";
import { buildFinalOptimisedBassResponse, applyAuthorityToCanonicalResult } from "./finalOptimisedBassResponse";
import { buildFinishedGraphOptimisationResult, hasGraphPayload } from "./finishedGraphAdapter";
import { evaluateCanonicalBassAuthority } from "@/components/utils/canonicalBassAuthorityEvaluation";
import { buildCanonicalCompletedBassMetricAuthority } from "./canonicalCompletedBassMetricAuthority";
import { buildMetricPublicationReceipt } from "./metricPublicationReceipt";
import { isValidLimitedP14Contract } from "./p14LimitedTargetAuthority";
import { getStage1State, subscribeStage1 } from "./stage1/stage1PlacementStore";
import { getBassHeavyAction, cancelBassHeavyAction, useBassHeavyAction } from "./bassHeavyActionStore";
import { createManualBassTimingTrace } from "./manualBassTimingDiagnostics";
import { consumeCalculateAllTargetsRequest, useCalculateAllTargetsRequest } from "./calculateAllTargetsStore";
import { getStage2State, subscribeStage2, stage2PlacementController } from "./stage2/stage2PlacementStore";
import { capturePublicationTrace, clearPublicationTrace, diagnoseStructuralCompleteness, diagnoseAuthoritative } from "./publicationTraceStore";
import { hasCanonicalSeatMetricAuthority, validateAssessmentEnvelopeAuthority } from "./completedBassResultPersistence";
import { validateCanonicalBassResult } from "./canonicalBassResult";
import { captureBassIdentity, BASS_IDENTITY_STAGE } from "./bassIdentityDiagnostics";


// Synchronous release/cancel guard for advisory preview admission.
function isRoomPreviewDragActive() {
  return !!(getSubDragLive().active || getSeatDragLive().active || getRspDragLive().active);
}

const LEGACY_STATUS = { idle: "IDLE", queued: "QUEUED", calculating: "CALCULATING", ready: "COMPLETE", stale: "OUT_OF_DATE", error: "ERROR" };

export default function BassBackgroundAnalysisOwner({ children, scopeId = "free", versionId = "free", engineeringPublication = null }) {
  const appState = useAppState();
  const editingControl = useEditingControlState();
  // Ephemeral graph workload only; never persisted into design/engineering state.
  const previewSelectionContext = JSON.stringify([scopeId, versionId]);
  const [previewSelectionRequest, setPreviewSelectionRequest] = useState(null);
  const onRoomPreviewSelection = useCallback((selection) => {
    setPreviewSelectionRequest((current) => {
      const next = { context: previewSelectionContext, selection };
      return JSON.stringify(current) === JSON.stringify(next) ? current : next;
    });
  }, [previewSelectionContext]);
  const previewListenerSelection = previewSelectionRequest?.context === previewSelectionContext
    ? previewSelectionRequest.selection : DEFAULT_ROOM_PREVIEW_SELECTION;
  const stage1Updating = useSyncExternalStore(subscribeStage1,
    () => getStage1State(scopeId, versionId).status === "updating",
    () => false);
  const calcAllTargetsRequest = useCalculateAllTargetsRequest();
  const backgroundPrepReadyAfterRef = useRef(Date.now() + 10000);
  // FIX 5: Higher-priority work detection. The P14 background sweep must yield
  // to manual Calculate, Improve Bass Response / Stage 2, and recommendation
  // work. These reactive subscriptions ensure the auto-start useEffect re-runs
  // when higher-priority work starts or ends.
  const heavyAction = useBassHeavyAction(scopeId, versionId);
  // This owner needs the scheduling gate, never every finalist/progress
  // snapshot. Progress consumers still receive the complete live store.
  const stage2Owner = useSyncExternalStore(subscribeStage2, () => {
    const state = getStage2State(scopeId, versionId);
    return state.status === "updating" ? state.ownerRequestId || "" : null;
  }, () => null);
  const heavyActionRunning = heavyAction?.status === "requested" || heavyAction?.status === "running";
  const stage2Updating = stage2Owner !== null;

  const controllerRef = useRef(null);
  const scopeRef = useRef(null);
  const [manualAnalysisRequest, setManualAnalysisRequest] = useState(null);
  // Opening a project is read-only. The target-family scheduler, room-physics
  // preparation and cache bridge are armed only by an explicit bass calculation
  // (or Calculate All Targets request), never by hydration alone.
  const [targetSweepArmed, setTargetSweepArmed] = useState(false);
  useEffect(() => {
    setTargetSweepArmed(false);
    setBackgroundPrepFingerprint(null);
  }, [scopeId, versionId]);
  // FIX 2&3: Explicit terminal outcome tracking. When the manual request is
  // cleared, this records WHY — success, error, timeout, cancelled, stale,
  // or rejected — so the UI can show an explicit status instead of silently
  // returning to idle.
  const [lastTerminalOutcome, setLastTerminalOutcome] = useState(null);
  // Cold-reload recovery: set when a persisted UPDATING authority is found
  // with no active job after reload. Cleared when a new calculation starts.
  const [coldReloadRecovered, setColdReloadRecovered] = useState(false);
  const manualRequestSequenceRef = useRef(0);
  const dispatchedManualRequestRef = useRef(null);

  // Event-driven drag state: listen for drag-start/drag-end events so the
  // heavy EQ worker only runs on pointer-up, not continuously during drag.
  // No polling — purely event-driven.
  const [isDragging, setIsDragging] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onStart = () => setIsDragging(true);
    const onEnd = () => setIsDragging(false);
    window.addEventListener("b44-bass-drag-start", onStart);
    window.addEventListener("b44-bass-drag-end", onEnd);
    return () => {
      window.removeEventListener("b44-bass-drag-start", onStart);
      window.removeEventListener("b44-bass-drag-end", onEnd);
    };
  }, []);
  // Background room-physics preparation fingerprint. On cold restore, the
  // authoritative simulation only runs for a manual calculation request, so
  // rspRawCurve is empty and backgroundInputsReady is false — the P14 target
  // scheduler never resumes. This state feeds a background-prep fingerprint
  // back to useAuthoritativeBassResponse on the next render (one-render delay,
  // same pattern as placementPreviewFp) so the hook prepares room physics
  // without requiring the user to press Calculate. Set by the effect below.
  const [backgroundPrepFingerprint, setBackgroundPrepFingerprint] = useState(null);
  const retainedController = controllerRef.current;
  if (!retainedController
    || typeof retainedController.ensureProtocolCompatibility !== "function"
    || retainedController.protocolSignature !== OPTIMISER_VERSION_SIGNATURE) {
    retainedController?.dispose?.();
    controllerRef.current = createBassBackgroundAnalysisStore();
  }
  if (!scopeRef.current) scopeRef.current = createBassResultsScope(scopeId, versionId);
  const controller = controllerRef.current;
  const lifecycle = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  const selectedPriorityMode = "balanced";

  const frontSubsLive = useMemo(() => (appState?.subwoofers || []).filter((sub) => sub?.group === "front"), [appState?.subwoofers]);
  const rearSubsLive = useMemo(() => (appState?.subwoofers || []).filter((sub) => sub?.group === "rear"), [appState?.subwoofers]);
  const authoritative = useAuthoritativeBassResponse({
    appState,
    frontSubsLive,
    rearSubsLive,
    analysisRequestId: manualAnalysisRequest?.id || null,
    // Pass the GEOMETRY fingerprint to the authoritative hook for the
    // room-physics gate. Room physics is geometry-dependent only — a P14
    // target change does not invalidate room physics. The hook checks
    // analysisRequestFingerprint === fingerprints.geometry, so a P14-only
    // change reuses the cached room response.
    analysisRequestFingerprint: manualAnalysisRequest?.geometryFingerprint || null,
    // Background room-physics preparation: when set, the hook runs the
    // authoritative simulation without a manual calculation request so
    // rspRawCurve / perSourceRspComplexTransfers populate on cold restore.
    backgroundPrepFingerprint,
  });
  const {
    roomDims, seatingPositions, rspPosition, sources, rspRawCurve, perSeatRawCurves,
    designEqSystemLimits, optimisationTransitionHz, requested, fingerprintInputs,
    fingerprints, payload: basePayload, inputsValid: baseInputsValid, includeDiagnostics,
    canonicalRoomResponseCurve,
  } = authoritative;
  const calibrationFingerprint = fingerprints?.calibration ?? null;
  const geometryFingerprint = fingerprints?.geometry ?? null;
  // ── Live drag stores ────────────────────────────────────────────────
  // Transient seat/sub positions during drag, used ONLY for the advisory
  // room-response preview. Never committed to design state until pointer-up.
  const subDragLive = useSyncExternalStore(subscribeSubDragLive, getSubDragLive, getSubDragLive);
  const seatDragLive = useSyncExternalStore(subscribeSeatDragLive, getSeatDragLive, getSeatDragLive);
  const rspDragLive = useSyncExternalStore(subscribeRspDragLive, getRspDragLive, getRspDragLive);
  // Override source/listener positions with draft positions when dragging,
  // so the normalized room-transfer preview follows the drag in real time.
  const previewSources = useMemo(() => {
    if (!subDragLive?.active || !Array.isArray(subDragLive?.subs)) return sources;
    const draftMap = new Map(
      subDragLive.subs
        .filter((s) => s?.id && s?.position && Number.isFinite(Number(s.position.x)) && Number.isFinite(Number(s.position.y)))
        .map((s) => [s.id, s]),
    );
    if (!draftMap.size) return sources;
    return sources.map((src) => {
      const draft = draftMap.get(src.id);
      if (!draft?.position) return src;
      return { ...src, x: Number(draft.position.x), y: Number(draft.position.y) };
    });
  }, [sources, subDragLive]);
  const previewSeatingPositions = useMemo(() => {
    if (!seatDragLive?.active || !Array.isArray(seatDragLive?.seats)) return seatingPositions;
    return seatDragLive.seats;
  }, [seatingPositions, seatDragLive]);
  // Override RSP with the draft coordinate while dragging so the preview follows the marker.
  const previewRspPosition = useMemo(() => (rspDragLive?.active && rspDragLive?.rsp) ? rspDragLive.rsp : rspPosition, [rspPosition, rspDragLive]);
  const normalizedPhysicsOptions = useNormalizedPhysicsOptions(authoritative);
  // PASS 2: Use perSourceRspComplexTransfers from the authoritative simulation.
  // The authoritative engine produces these from a flat 94 dB source (same
  // physics as the normalized engine) reusing the same precomputed mode bank.
  const authoritativeTransferReady = authoritative.status === "ready" && (authoritative.perSourceRspComplexTransfers?.length || 0) > 0;
  const payload = useMemo(() => ({
    ...basePayload,
    perSourceComplexTransfers: authoritativeTransferReady ? authoritative.perSourceRspComplexTransfers || [] : [],
    normalizedTransferFingerprint: authoritativeTransferReady ? fingerprints?.geometry ?? null : null,
    calibrationFingerprint: fingerprints?.calibration ?? null,
  }), [basePayload, authoritativeTransferReady, authoritative.perSourceRspComplexTransfers, fingerprints]);
  const inputsValid = baseInputsValid && authoritativeTransferReady;
  // #1: Real project hydration authority. appState.isProjectHydrationReady is
  // set false at the start of useProjectLoader.loadProject and set true in its
  // finally block — the single existing flag that means the current Project
  // record has been hydrated into AppState and its persisted P14/splConfig
  // selection is authoritative. The foreground P14 owner must not start/cancel
  // a foreground job, restore/promote cached authority, write
  // current_fingerprint, or start the background family scheduler while this
  // is false (P14 target identity may still be in pre-hydration/default/
  // transitional state).
  const isProjectHydrationReady = !!appState?.isProjectHydrationReady;

  const cacheKey = useMemo(() => fingerprints ? buildBassResultCacheKey(calibrationFingerprint) : null, [fingerprints, OPTIMISER_VERSION_SIGNATURE]);
  const requestIdentity = useMemo(() => ({
    fingerprint: cacheKey,
    geometryFingerprint: fingerprints?.geometry ?? null,
    productFingerprint: fingerprints?.product ?? null,
    calibrationFingerprint: fingerprints?.calibration ?? null,
    ...BASS_OPTIMISER_VERSIONS,
    canonicalPriorityMode: "canonical-physics-eq",
    poolId: null,
    selectedP14TargetDb: requested.selectedP14TargetDb,
    p14TargetBasis: requested.p14TargetBasis,
    p14TargetLevel: requested.requestedLevel,
    selectedP14RequiredExtensionHz: requested.selectedP14RequiredExtensionHz,
    p18TargetBasis: requested.p18TargetBasis,
    selectedP18RequiredExtensionHz: requested.selectedP18RequiredExtensionHz,
  }), [cacheKey, fingerprints, OPTIMISER_VERSION_SIGNATURE, requested.selectedP14TargetDb, requested.p14TargetBasis, requested.requestedLevel, requested.selectedP14RequiredExtensionHz, requested.p18TargetBasis, requested.selectedP18RequiredExtensionHz]);

  // ── P14 target cache: base design fingerprint and target key ──────────
  const baseDesignFingerprint = useMemo(() => {
    if (!fingerprintInputs) return null;
    return computeBaseDesignFingerprint(fingerprintInputs);
  }, [fingerprintInputs]);

  const targetKey = useMemo(() => {
    if (!requested?.p14TargetBasis || !requested?.requestedLevel) return null;
    return buildP14TargetKey(requested.p14TargetBasis, requested.requestedLevel);
  }, [requested.p14TargetBasis, requested.requestedLevel]);

  // Identity readiness, identity stability and the bass-authority
  // reconciliation effect all live in useBassAuthorityReconciliation
  // (called below, after the calculation state it depends on is known).

  // The eight-target acoustic family is independent of the P18 grading view.
  // Minimum/Recommended P18 is recomputed from achieved extension at display
  // time, so changing that selector neither rebuilds nor restarts this queue.
  const allTargets = useMemo(() => buildP14TargetCombinations(), [OPTIMISER_VERSION_SIGNATURE]);
  const allTargetKeys = useMemo(() => allTargets.map((target) => target.key), [allTargets]);

  // Reactive cache lookup: returns cached compact contract for the current target, or null
  const bankEntry = useTargetCacheEntry(scopeId, versionId, baseDesignFingerprint, targetKey);
  // Only an admissible hit may suppress dispatch or supply the graph.
  const cachedContract = bankEntry && cacheKey && bankEntry.job?.resultFingerprint === cacheKey
    && bassContractMatchesRequestedP14(bankEntry, requested)
    && (isValidLimitedP14Contract(bankEntry) ||
      (isAuthoritativeBassContract(bankEntry) && bankEntry.graphPayload?.postEqRspCurve?.length))
    ? bankEntry : null;
  const targetFamilyProgress = useTargetCacheProgress(scopeId, versionId, baseDesignFingerprint, allTargetKeys);
  const targetDurationSignature = targetFamilyProgress.completedDurationsMs.join("|");

  // ── Bank identity coherence ───────────────────────────────────────────
  // The prepared P14 family is keyed by the physical design's baseDesign
  // fingerprint. A non-empty bank belonging to a DIFFERENT physical design must
  // never be counted as prepared for the current design — that is what allowed
  // "Performance is current" after a Restore Previous Design while the bank
  // still carried the moved design's fingerprint. An empty or partial bank is
  // legitimate (background preparation is explicitly incomplete) and must not
  // suppress the current status.
  const targetBankIdentity = useTargetBankIdentity(scopeId, versionId);
  // The coherence decision itself is computed below, once the published
  // authority is known: it compares the AUTHORITY identity, the BANK identity
  // and the PHYSICAL design identity (see "Current-status identity coherence").

  // Hydrate target cache from DB on mount / project change
  const [targetCacheHydrated, setTargetCacheHydrated] = useState(false);
  useEffect(() => {
    setTargetCacheHydrated(false);
    hydrateTargetCache(scopeId, versionId).finally(() => setTargetCacheHydrated(true));
  }, [scopeId, versionId]);

  // Clear stale cache after hydration if the design doesn't match.
  // Gate on isProjectHydrationReady so a transient pre-hydration
  // baseDesignFingerprint (computed from default/empty sub state before
  // the project record is hydrated) does NOT wipe the freshly hydrated 8/8
  // bank. Without this gate, clearTargetCacheForDesign fires the instant
  // targetCacheHydrated becomes true, compares the transient fingerprint
  // against the hydrated bank's real baseDesignFingerprint, finds a
  // mismatch, and wipes cache.targets to {} — leaving visibleCachedContract
  // null even though the DB still holds 8/8.
  useEffect(() => {
    if (!isProjectHydrationReady || !targetCacheHydrated || !baseDesignFingerprint) return;
    clearTargetCacheForDesign(scopeId, versionId, baseDesignFingerprint);
  }, [isProjectHydrationReady, targetCacheHydrated, baseDesignFingerprint, scopeId, versionId]);

  // ── Fallback: completed bass store contract ──────────────────────────
  // When the controller is idle (route return, authority-restored skip),
  // use the persisted authoritative contract from completedBassResultStore
  // so the bass graph and compliance UI render immediately without waiting
  // for a redundant optimiser run. Only used when the fingerprint matches
  // the current calibration fingerprint — prevents stale graphs after a
  // design change.
  // Reactive subscription to the completed bass authority store. On a fresh
  // session reopen the persisted authoritative contract hydrates
  // asynchronously; this hook (useSyncExternalStore) re-renders the component
  // when hydration completes so completedContract / completedFingerprint /
  // completedContractMatches / effectiveContract all pick up the hydrated
  // contract without requiring a foreground optimiser run.
  const completedBassAuthority = useCompletedBassAuthority(scopeId, versionId);
  const completedContract = completedBassAuthority?.contract || null;
  const completedFingerprint = completedContract?.job?.resultFingerprint || null;
  // #1: Persisted completed-bass-authority hydration settled flag. While false,
  // the foreground optimiser must not start — the persisted authority may
  // restore (AUTHORITATIVE → skip) or confirm no authority (UNCALCULATED →
  // calculate). Starting before hydration settles wastes a worker that gets
  // cancelled the moment the persisted authority arrives.
  const bassAuthorityHydrationSettled = completedBassAuthority?.hydrationSettled === true;
  // A persisted completed contract may be reused as AUTHORITATIVE only when it
  // is structurally complete AND metricPublication.canonicalMetricPublicationValid
  // === true (isAuthoritativeBassContract). A NOT_VERIFIED contract with a
  // matching fingerprint (e.g. old 360/320 snapshots) must NOT be treated as a
  // matching completed result — it must not block the foreground recalculation
  // or be displayed as COMPLETE.
  // ── Separation of Restoration and Recalculation ──────────────────────
  // The Published Engineering Contract is the engineering truth. Restoration
  // (displaying the published graph, RP22, ADI) uses the contract directly —
  // no live fingerprint comparison required. Recalculation (deciding whether
  // the design changed and a new calculation is needed) uses the live
  // fingerprint. These two responsibilities are intentionally separate.
  //
  // completedContractMatches: DB fingerprint === live fingerprint. Used for
  //   RECALCULATION decisions (success terminal, persistence, foreground
  //   readiness). NOT used to gate restoration.
  const completedContractMatches = isAuthoritativeBassContract(completedContract)
    && completedFingerprint
    && cacheKey
    && completedFingerprint === cacheKey;
  // hasPublishedContract: the contract is structurally authoritative and
  // carries a graph payload. This is the RESTORATION authority — the published
  // contract may be displayed regardless of whether the live fingerprint
  // matches. The live fingerprint determines recalculation, not restoration.
  const hasPublishedContract = isAuthoritativeBassContract(completedContract)
    && !!completedFingerprint
    && hasGraphPayload(completedContract);
  // publishedContractIsStale: the PHYSICAL/base design changed and
  // recalculation is needed. This must NOT fire merely because the P14 target
  // changed — a target-only switch changes the calibration/result fingerprint
  // but not the physical design. The published contract carries its
  // baseDesign fingerprint at publication time; compare that against the
  // current baseDesignFingerprint. Legacy contracts without baseDesign fail
  // safe — no placement preview is inferred from target-specific fingerprints.
  const publishedBaseDesign = completedContract?.fingerprints?.baseDesign || null;
  const publishedContractIsStale = hasPublishedContract
    && !!cacheKey
    && !!publishedBaseDesign
    && !!baseDesignFingerprint
    && publishedBaseDesign !== baseDesignFingerprint;

  // ── Current-status identity coherence (sole gate for COMPLETE) ────────
  // "Performance is current" requires the AUTHORITY, the PHYSICAL design and
  // the prepared target BANK to agree — plus the currently selected target to
  // be present in the bank. The authority and bank identities are both
  // persisted, so they are comparable even while the live physical identity is
  // temporarily unavailable (hydration / reflow). A LIMITED authority publishes
  // its result without a prepared family entry by design, so the selected-target
  // requirement is not applicable to it; with no P14 target selected the
  // requirement is likewise not applicable.
  const selectedTargetAvailableInBank = targetKey
    ? (!!cachedContract || completedBassAuthority?.authorityStatus === BASS_AUTHORITY_STATUS.LIMITED)
    : null;
  const bankIdentityCoherence = resolveBankIdentityCoherence({
    bankBaseDesignFingerprint: targetBankIdentity.baseDesignFingerprint,
    bankPreparedCount: targetBankIdentity.count,
    baseDesignFingerprint,
    authorityBaseDesignFingerprint: completedBassAuthority?.contract?.fingerprints?.baseDesign || null,
    selectedTargetAvailable: selectedTargetAvailableInBank,
  });

  // PASS 2: manualRequestMatchesCurrent no longer depends on the normalized
  // transfer fingerprint. The cacheKey (full calibration fingerprint) captures
  // the complete design identity — geometry, product, target. That is
  // sufficient to confirm the request is still valid.
  const manualRequestMatchesCurrent = !!manualAnalysisRequest
    && manualAnalysisRequest.fingerprint === cacheKey;

  // ── Placement Preview ─────────────────────────────────────────────────
  // When a published bass result exists but the design is stale (subwoofer
  // moved) and no full calculation is running, enter Placement Preview mode.
  // The live normalized room-transfer hook is re-enabled with a non-null
  // analysisRequestId and a geometry-based analysisRequestFingerprint so the
  // designer sees a live room-response preview while dragging subs. The
  // preview is advisory-only — it never writes or publishes any authority.
  const calculationInProgress = !!manualAnalysisRequest
    && manualRequestMatchesCurrent
    && (
      dispatchedManualRequestRef.current !== manualAnalysisRequest.id
      || lifecycle.status === "queued"
      || lifecycle.status === "calculating"
    );

  // ── Bass authority reconciliation — the missing restore step ──────────
  // Once the design is fully hydrated and its identity has been stable across
  // two settled renders, the identity is rebuilt from THAT design and compared
  // against the saved contracts (completed snapshot map first, then every
  // contract in the P14 target bank). A match promotes the saved contract to
  // CURRENT/AUTHORITATIVE and rewrites the row's current_fingerprint, so
  // reports, the Design Rating and the P14/P18/P19/P20 badges read a current
  // authority without calculating anything. No match keeps the authority stale
  // and records which identity inputs moved. A stale decision can no longer be
  // taken from a fingerprint produced before hydration completed.
  const { identityInputsReady } = useBassAuthorityReconciliation({
    scopeId,
    versionId,
    projectHydrationReady: isProjectHydrationReady,
    authorityHydrationSettled: bassAuthorityHydrationSettled,
    targetCacheHydrated,
    reconciliationSource: "room_designer",
    inputsValid,
    cacheKey,
    baseDesignFingerprint,
    fingerprints,
    fingerprintInputs,
    requested,
    targetKey,
    roomDims,
    rspPosition,
    seatingPositions,
    sources,
    usableLfHz: designEqSystemLimits?.usableLfHz,
    optimisationTransitionHz,
    optimiserVersions: BASS_OPTIMISER_VERSIONS,
    authorityStatus: completedBassAuthority?.authorityStatus || null,
    authorityCurrentFingerprint: completedBassAuthority?.currentFingerprint || null,
    manualRequestActive: !!manualAnalysisRequest,
    calculationInProgress,
  });

  const placementPreviewActive = hasPublishedContract
    && publishedContractIsStale
    && !calculationInProgress
    && !manualAnalysisRequest
    && !!geometryFingerprint;

  // ── Room-only preview (default + stale + during full assessment) ─────
  // roomPreviewActive: the advisory room-only preview runs whenever valid
  // geometry exists. It is independent of the authoritative assessment: it is
  // NOT suspended while a manual/automatic calculation is in progress, so the
  // designer keeps near-immediate Room response feedback when adding, moving or
  // selecting subwoofer layouts during the full assessment. It uses the existing
  // lightweight worker only and never writes or publishes any authority.
  // roomPreviewExclusive: graph shows ONLY the room-only preview curve. True when
  // no matching authoritative result exists (never calculated, or the physical
  // design changed). When a matching authoritative result exists, the graph
  // shows the full calculated layers and the room-only curve is retained as a
  // reference layer. Policy lives in roomPreviewEligibility (pure).
  const { roomPreviewActive, roomPreviewExclusive } = resolveRoomPreviewState({
    geometryFingerprint,
    sourceCount: sources.length,
    hasRsp: !!rspPosition,
    completedContractMatches,
  });

  // Bind automatic preview to this render's normalized geometry. The canonical
  // design key stays stable through transient moves, but changes on commit or
  // any engineering/version change, ending intermediate-frame eligibility.
  const previewDragActive = !!(subDragLive.active || seatDragLive.active || rspDragLive.active);

  const normalizedLive = useNormalizedRoomTransferLive({
    roomDims,
    rspPosition: previewRspPosition,
    seatingPositions: previewSeatingPositions,
    subsForSimulation: previewSources,
    physicsOptions: normalizedPhysicsOptions,
    analysisRequestId: roomPreviewActive ? "room-preview" : null,
    followCurrentGeometry: true,
    interactionActive: previewDragActive,
    previewContextKey: JSON.stringify([scopeId, versionId, calibrationFingerprint]),
    isInteractionActive: isRoomPreviewDragActive,
    previewListenerSelection,
  });

  const sharedAuthoritative = useMemo(() => ({
    ...authoritative,
    normalizedLive,
    normalizedPhysicsOptions,
  }), [authoritative, normalizedLive, normalizedPhysicsOptions]);
  // Semantic geometry readiness: proves the geometry feeding the calibration
  // fingerprint is fully resolved and internally consistent. This is NOT a
  // timing heuristic — it checks the mathematical invariant that mlpY_m
  // equals the value the canonical RSP authority would derive from the
  // current screenFrontPlaneM and screen width. When the invariant holds,
  // the MLP effect's setter is a no-op and the entire downstream chain
  // (rspPosition → autoAlignDelays → sources → calibration fingerprint) is
  // stable. Uses the SAME canonical resolvers used by computeEffectiveRsp
  // during hydration — no duplicated maths.
  const bassGeometryReady = (() => {
    const rspMode = appState?.rspMode || "auto_from_screen";

    // SEAT-BOUND: designated seat resolved → rspPosition authoritative.
    // No screen-plane or MLP dependency.
    if (rspMode === "seat_bound") {
      return !!appState?.designatedRspSeatId && !!rspPosition;
    }

    // MANUAL_POSITION: manualRspY_m is the sole authority. MLP effect does
    // not run for this mode.
    if (rspMode === "manual_position") {
      return Number.isFinite(Number(appState?.manualRspY_m));
    }

    // AUTO_FROM_SCREEN and row-derived modes: use the same canonical screen
    // plane resolver as the RSP writer. New rooms can have no LCR model yet,
    // so no screen plane has been published; the resolver supplies the same
    // stable fallback used to position the RSP until LCR geometry is ready.
    const expectedSfp = resolveRspScreenFrontPlaneM(appState?.screenFrontPlaneM, appState?.screen);
    if (!Number.isFinite(expectedSfp) || expectedSfp <= 0) return false;

    const mlpY = Number(appState?.mlpY_m);
    if (!Number.isFinite(mlpY) || mlpY <= 0) return false;

    const screenWidthM = resolveRspScreenWidthM(appState?.screen);
    const idealDistM = distanceFor57_5FromWidth(screenWidthM);
    const expectedMlpY = expectedSfp + idealDistM;

    return Math.abs(mlpY - expectedMlpY) < 0.0005;
  })();

  // PASS 2: canCalculate no longer depends on the normalized room-transfer
  // hook. The authoritative geometry fingerprint (fingerprints.geometry) is the
  // sole geometry-validity gate. The normalized hook stays idle during manual
  // Calculate (analysisRequestId: null) and is not waited on.
  const geometryReflowInProgress = !!appState?.geometryReflowInProgress;
  const clearGeometryReflow = appState?.clearGeometryReflow;

  // ── Geometry-ready state machine ──────────────────────────────────────
  // After a room-dimension Refresh, reflowLayout mutates geometry (subs,
  // projector) and increments roomReflowEpoch. Downstream effects
  // (useSeatingRebuild, MLP recalc, speaker reconciliation) then fire across
  // subsequent renders, each mutating the calibration fingerprint.
  //
  // geometryReadyForCalculation becomes true ONLY when:
  //   1. No reflow is in progress (normal operation), OR
  //   2. A reflow is in progress AND the calibration fingerprint has been
  //      observed unchanged across two consecutive renders — proving all
  //      downstream rebuild effects have completed.
  //
  // This is event-driven and deterministic: no timers, no arbitrary delays.
  // The settle-tick triggers one extra render so the fingerprint can be
  // compared against itself; if it changed (another effect mutated geometry),
  // we store the new value and tick again. Convergence is bounded by the
  // number of geometry-effect chains (typically 3–5 renders).
  const prevCalibrationFingerprintRef = useRef(null);
  const prevReflowInProgressRef = useRef(false);
  const settleAttemptsRef = useRef(0);
  const [settleTick, setSettleTick] = useState(0);
  const MAX_SETTLE_TICKS = 30; // safety bound — not a timer

  useEffect(() => {
    const reflowJustStarted = geometryReflowInProgress && !prevReflowInProgressRef.current;
    prevReflowInProgressRef.current = geometryReflowInProgress;

    if (!geometryReflowInProgress) {
      // Not in reflow — keep ref synced for the next reflow.
      prevCalibrationFingerprintRef.current = calibrationFingerprint;
      settleAttemptsRef.current = 0;
      return;
    }

    if (reflowJustStarted) {
      // Reset the ref so we don't match against the pre-reflow fingerprint.
      // Tick to trigger a second render for the first comparison.
      prevCalibrationFingerprintRef.current = null;
      settleAttemptsRef.current = 1;
      setSettleTick((t) => t + 1);
      return;
    }

    if (!calibrationFingerprint) {
      // Fingerprint not yet computed — wait for it.
      prevCalibrationFingerprintRef.current = null;
      return;
    }

    if (calibrationFingerprint === prevCalibrationFingerprintRef.current) {
      // Fingerprint unchanged across two consecutive renders — all
      // downstream rebuild effects have completed. Clear the reflow flags.
      prevCalibrationFingerprintRef.current = null;
      settleAttemptsRef.current = 0;
      if (typeof clearGeometryReflow === "function") clearGeometryReflow();
    } else {
      // Fingerprint changed (or first observation) — store it and trigger
      // one more render so we can compare again.
      prevCalibrationFingerprintRef.current = calibrationFingerprint;
      settleAttemptsRef.current += 1;
      if (settleAttemptsRef.current < MAX_SETTLE_TICKS) {
        setSettleTick((t) => t + 1);
      } else {
        // Safety valve — geometry should have settled by now.
        prevCalibrationFingerprintRef.current = null;
        settleAttemptsRef.current = 0;
        if (typeof clearGeometryReflow === "function") clearGeometryReflow();
      }
    }
  }, [calibrationFingerprint, geometryReflowInProgress, settleTick, clearGeometryReflow]);

  // geometryReadyForCalculation — the sole geometry gate for canCalculate.
  // True when no reflow is pending or in-progress. During a reflow, it stays
  // false until the fingerprint stabilises (effect above calls
  // clearGeometryReflow, which sets both flags false).
  const geometryReadyForCalculation = !geometryReflowInProgress;

  const canCalculate = getSaveMode(scopeId, editingControl) !== "blocked"
    && isProjectHydrationReady
    && bassAuthorityHydrationSettled
    && bassGeometryReady
    && geometryReadyForCalculation
    && !!fingerprints
    && !!fingerprints?.geometry
    && !!cacheKey
    && !!targetKey
    && sources.length > 0 && allEnabledSubwoofersHaveModels(appState?.subwoofers) /* full assessment needs selected products */
    && seatingPositions.length > 0;

  const lastSettledBassInput = useRef(null);
  const changedBassInput = useRef(null);
  const preparedProductSelection = useRef(null);
  // Only a product substitution in the same editable design can pre-empt
  // speculative placement. A restore, added source or move is not a model edit.
  const productEdit = useRef(null);
  const settledSelection = useRef(null);
  const installedProducts = JSON.stringify(sources.map(s => [s.id, s.modelKey]).sort());
  useEffect(() => {
    if (!manualRequestMatchesCurrent) return;
    return stage2PlacementController.reserveForegroundSlot(scopeId, versionId);
  }, [scopeId, versionId, manualRequestMatchesCurrent]);

  // Observe identity only. This path deliberately has no worker start and no
  // debounce: a design change can cancel/invalidate work, but never schedules
  // an authoritative replacement.
  useEffect(() => {
    // Cancel the background target sweep ONLY when the physical base design
    // actually changed. This effect re-runs on ordinary publication and
    // notification traffic (completed authority updates, fingerprint/cacheKey
    // changes, manual-request state) that does NOT change the design — an
    // unconditional cancel() there emptied the queue mid-batch, cleared the
    // timers and left the bank frozen at N/8 with no failed targets to report.
    cancelP14SweepOnDesignChange(getP14TargetBackgroundScheduler(), baseDesignFingerprint);
    controller.ensureProtocolCompatibility(BASS_OPTIMISER_VERSIONS);
    controller.observeInputs({
      valid: !!fingerprints && !!cacheKey && !!targetKey,
      fingerprint: cacheKey,
      projectId: scopeId,
      versionId,
    });

    const heavyAction = getBassHeavyAction(scopeId, versionId);
    if (heavyAction?.requestId
      && heavyAction.sourceFingerprint
      && heavyAction.sourceFingerprint !== cacheKey) {
      cancelBassHeavyAction(scopeId, versionId, "Design changed — request cancelled.");
    }

    // Physical-stale authority: mark stale ONLY when the physical/base design
    // changed. A P14-only target change must NOT mark the authority stale —
    // the previous result is for a different target but the same physical
    // design. Compare the published contract's baseDesign fingerprint against
    // the current baseDesignFingerprint. Old contracts without baseDesign fall
    // back to the target-specific comparison (preserves existing behaviour).
    // Guardrail: a stale decision is never taken from a fingerprint produced
    // before hydration completed, or from an identity that has not been observed
    // stable across two settled renders. This is what stops a false key being
    // written from unsettled inputs and then restored as permanent "out of date".
    // Eligibility is "the identity is fully resolved", not "observed twice": the
    // two-render latch this replaced could never close (a React effect re-runs
    // only when its dependencies change), which also silently disabled genuine
    // stale-marking after a real design change.
    const identityDecisionEligible = isProjectHydrationReady && identityInputsReady;
    const previousInput = lastSettledBassInput.current;
    const editable = getSaveMode(scopeId, editingControl) !== "blocked";
    const hydrationBaseline = getProjectHydration().identity?.saveBaseline;
    const sameEditableDesign = editable && previousInput?.editable && !!hydrationBaseline
      && previousInput.hydrationBaseline === hydrationBaseline
      && previousInput.projectId === scopeId && previousInput.versionId === versionId;
    if (identityDecisionEligible && bassAuthorityHydrationSettled && baseDesignFingerprint && cacheKey) {
      // Cabinet sizing can invalidate the geometry for one render. Never
      // consume the substitution against the pre-reflow fingerprint.
      if (!sameEditableDesign) {
        productEdit.current = null;
        preparedProductSelection.current = null;
        settledSelection.current = null;
      }
      if (canCalculate) {
        const prior = settledSelection.current;
        if (productEdit.current !== cacheKey) productEdit.current = null;
        if (preparedProductSelection.current?.key !== cacheKey) preparedProductSelection.current = null;
        if (prior && prior.baseDesignFingerprint !== baseDesignFingerprint
            && isProductSubstitution(prior.installedProducts, installedProducts)) productEdit.current = cacheKey;
        settledSelection.current = { installedProducts, baseDesignFingerprint };
      }
      lastSettledBassInput.current = { projectId: scopeId, versionId, baseDesignFingerprint, cacheKey, editable, hydrationBaseline, targetKey };
      if (sameEditableDesign && previousInput.targetKey !== targetKey && previousInput.baseDesignFingerprint === baseDesignFingerprint) {
        changedBassInput.current = lastSettledBassInput.current;
      } else if (!sameEditableDesign || (changedBassInput.current && changedBassInput.current.cacheKey !== cacheKey)) {
        changedBassInput.current = null;
      }
    }
    const observedBaseDesign = completedBassAuthority?.contract?.fingerprints?.baseDesign || null;
    const physicalDesignChanged = identityDecisionEligible
      && bassAuthorityHydrationSettled
      && !!baseDesignFingerprint
      && (observedBaseDesign
        ? observedBaseDesign !== baseDesignFingerprint
        : (!!completedBassAuthority?.currentFingerprint
          && completedBassAuthority.currentFingerprint !== cacheKey));
    if (physicalDesignChanged) {
      if (completedBassAuthority.contract) {
        markBassAuthorityStale(scopeId, versionId, cacheKey, { persist: false });
      } else {
        markBassAuthorityUpdating(scopeId, versionId, null);
      }
    }

    // Cold-reload recovery: if the persisted authority is UPDATING but no
    // active job exists (the worker from the previous session is gone), mark
    // as stale_needs_recalculation — not endless "Calculating…".
    if (
      bassAuthorityHydrationSettled
      && !manualAnalysisRequest
      && completedBassAuthority?.authorityStatus === BASS_AUTHORITY_STATUS.UPDATING
    ) {
      if (completedBassAuthority.contract) {
        // Only write the current key once the identity itself is eligible —
        // this path persists a fingerprint just like the stale path.
        if (identityDecisionEligible) {
          setColdReloadRecovered(true);
          markBassAuthorityStale(scopeId, versionId, cacheKey, { persist: false });
        }
      } else {
        setColdReloadRecovered(true);
        markBassAuthorityBlocked(scopeId, versionId);
      }
    }

    if (manualAnalysisRequest && !manualRequestMatchesCurrent) {
      capturePublicationTrace({
        effectPhase: "request-fingerprint-mismatch",
        firstGuard: "manualAnalysisRequest.fingerprint !== cacheKey",
        cacheKey,
        requestId: manualAnalysisRequest.id,
        manualRequestFingerprint: manualAnalysisRequest.fingerprint,
        dispatchedRef: dispatchedManualRequestRef.current,
        manualRequestMatchesCurrent: false,
        authoritativeStatus: authoritative.status,
        authoritativeReason: authoritative.reason,
        lifecycleStatus: lifecycle.status,
        lifecycleResultFingerprint: lifecycle.resultFingerprint,
        lifecycleCurrentJobFingerprint: lifecycle.currentJobFingerprint,
        calculationInProgress,
        calculationOutcome,
        lastTerminalOutcome: lastTerminalOutcome ? JSON.stringify(lastTerminalOutcome) : null,
        contractJobStatus: contract?.job?.status,
        contractJobResultFingerprint: contract?.job?.resultFingerprint,
        contractJobCurrentJobFingerprint: contract?.job?.currentJobFingerprint,
        publishRan: false,
      });
      dispatchedManualRequestRef.current = null;
      // FIX 3: Design changed during calculation — terminal "cancelled" state.
      setLastTerminalOutcome({ outcome: "cancelled", fingerprint: manualAnalysisRequest.fingerprint });
      setManualAnalysisRequest(null);
    }
  }, [
    controller,
    scopeId,
    cacheKey,
    targetKey,
    fingerprints,
    baseDesignFingerprint,
    bassAuthorityHydrationSettled,
    completedBassAuthority,
    manualAnalysisRequest,
    manualRequestMatchesCurrent,
    OPTIMISER_VERSION_SIGNATURE,
    isProjectHydrationReady,
    identityInputsReady, installedProducts, canCalculate,
    editingControl.status,
    editingControl.session,
  ]);

  // FIX 2: Restore lock release — when coherence is observed after a restore
  // (baseDesign matches, completed authority is authoritative, effectiveContract
  // fingerprint matches, target bank count matches the lock), release the lock
  // so normal cache operations resume. This is a read-only gate: it only clears
  // the lock; it never touches bass calculations or authority validation.
  const restoreLock = useRestoreLock(scopeId, versionId);
  useEffect(() => {
    if (!restoreLock) return;
    const lockBaseDesign = restoreLock.baseDesignFingerprint;
    const lockTargetCount = restoreLock.targetCount || 0;
    const lockBassFp = restoreLock.bassFingerprint || null;
    const baseDesignMatches = !!baseDesignFingerprint && lockBaseDesign === baseDesignFingerprint;
    const authorityMatches = !!completedBassAuthority?.authoritative
      && completedBassAuthority?.contract?.job?.resultFingerprint === lockBassFp;
    const targetCount = targetFamilyProgress?.ready || 0;
    const targetCountMatches = lockTargetCount === 0 || targetCount >= lockTargetCount;
    if (baseDesignMatches && authorityMatches && targetCountMatches) {
      clearRestoreLock(scopeId, versionId);
    }
  }, [restoreLock, baseDesignFingerprint, completedBassAuthority, targetFamilyProgress, scopeId, versionId]);

  // PASS 1 — Preparation watchdog: covers the entire preparation phase
  // (authoritative simulation) from request acceptance to optimiser dispatch.
  // Bounded at 90 seconds — generous for development/debugging, but finite.
  // When it fires: terminate the request, mark failed, clear calculating state,
  // and prevent stale workers from publishing. Fingerprint-specific so an old
  // timeout cannot kill a newer calculation.
  const PREPARATION_WATCHDOG_MS = 90000;
  const preparationWatchdogRef = useRef(null);
  const timingTraceRef = useRef(null);

  useEffect(() => {
    if (!manualAnalysisRequest) {
      // No active manual request — clear any stale watchdog.
      if (preparationWatchdogRef.current) {
        clearTimeout(preparationWatchdogRef.current);
        preparationWatchdogRef.current = null;
      }
      return;
    }
    // Start watchdog when a new manual request is accepted.
    if (preparationWatchdogRef.current) {
      clearTimeout(preparationWatchdogRef.current);
    }
    const requestFingerprint = manualAnalysisRequest.fingerprint;
    const requestId = manualAnalysisRequest.id;
    preparationWatchdogRef.current = setTimeout(() => {
      // Guard: only fire if this exact request is still pending.
      if (!manualAnalysisRequest || manualAnalysisRequest.id !== requestId || manualAnalysisRequest.fingerprint !== requestFingerprint) return;
      if (dispatchedManualRequestRef.current === requestId) return; // Already dispatched to optimiser.
      const isDev = typeof import.meta !== "undefined" && import.meta.env && import.meta.env.DEV === true;
      if (isDev) console.log("[bass-prep-watchdog]", "TIMEOUT", { requestId, requestFingerprint });
      if (timingTraceRef.current) timingTraceRef.current.mark("preparationTimeoutMs");
      markBassAuthorityFailed(scopeId, versionId, requestFingerprint, "Bass preparation timed out — please retry.");
      dispatchedManualRequestRef.current = null;
      // FIX 3: Watchdog timeout — terminal "timeout" state, distinct from error.
      setLastTerminalOutcome({ outcome: "timeout", fingerprint: requestFingerprint });
      setManualAnalysisRequest(null);
    }, PREPARATION_WATCHDOG_MS);
    return () => {
      if (preparationWatchdogRef.current) {
        clearTimeout(preparationWatchdogRef.current);
        preparationWatchdogRef.current = null;
      }
    };
  }, [manualAnalysisRequest?.id, manualAnalysisRequest?.fingerprint, scopeId]);

  // Worker-phase watchdog: covers the optimiser worker phase from dispatch
  // to completion. Bounded at 120 seconds — generous for real calculations,
  // but finite. When it fires: terminate the worker, mark timed_out (not
  // error), clear calculating state, and surface a plain-language message.
  // This ensures the primary action never remains disabled indefinitely.
  const WORKER_WATCHDOG_MS = 120000;
  const workerWatchdogRef = useRef(null);

  useEffect(() => {
    if (!manualAnalysisRequest || !manualRequestMatchesCurrent) {
      if (workerWatchdogRef.current) {
        clearTimeout(workerWatchdogRef.current);
        workerWatchdogRef.current = null;
      }
      return;
    }
    // Only start the worker watchdog once the request is dispatched to the
    // optimiser. Before dispatch, the preparation watchdog covers the phase.
    if (dispatchedManualRequestRef.current !== manualAnalysisRequest.id) return;
    if (workerWatchdogRef.current) return; // Already armed for this request

    const requestId = manualAnalysisRequest.id;
    const requestFingerprint = manualAnalysisRequest.fingerprint;
    workerWatchdogRef.current = setTimeout(() => {
      // Guard: only fire if this exact request is still active and dispatched.
      if (!manualAnalysisRequest || manualAnalysisRequest.id !== requestId || manualAnalysisRequest.fingerprint !== requestFingerprint) return;
      if (dispatchedManualRequestRef.current !== requestId) return;
      const isDev = typeof import.meta !== "undefined" && import.meta.env && import.meta.env.DEV === true;
      if (isDev) console.log("[bass-worker-watchdog]", "TIMEOUT", { requestId, requestFingerprint });
      controller.cancelActive("timed_out");
      dispatchedManualRequestRef.current = null;
      markBassAuthorityFailed(scopeId, versionId, requestFingerprint, "Bass calculation timed out \u2014 please retry.");
      setLastTerminalOutcome({ outcome: "timeout", fingerprint: requestFingerprint });
      setManualAnalysisRequest(null);
    }, WORKER_WATCHDOG_MS);
    return () => {
      if (workerWatchdogRef.current) {
        clearTimeout(workerWatchdogRef.current);
        workerWatchdogRef.current = null;
      }
    };
  }, [manualAnalysisRequest?.id, manualAnalysisRequest?.fingerprint, manualRequestMatchesCurrent, controller, scopeId, versionId]);

  // Once the authoritative raw response preparation has completed for the exact
  // submitted fingerprint, dispatch exactly one existing full optimiser run.
  // Geometry changes cannot reach this branch because they invalidate the
  // submitted identity above.
  useEffect(() => {
    if (!manualRequestMatchesCurrent || !manualAnalysisRequest) return;
    // PASS 1 — Problem A: Authoritative preparation failure must be terminal.
    // The authoritative engine is the sole preparation path on the manual
    // workflow. Its failure must immediately terminate the request, clear
    // calculating state, and surface a concise error. No stranded spinner.
    if (authoritative.status === "error") {
      capturePublicationTrace({
        effectPhase: "preparation-error",
        firstGuard: "authoritative.status === error before optimiser dispatch",
        cacheKey,
        requestId: manualAnalysisRequest.id,
        manualRequestFingerprint: manualAnalysisRequest.fingerprint,
        dispatchedRef: dispatchedManualRequestRef.current,
        manualRequestMatchesCurrent,
        authoritativeStatus: authoritative.status,
        authoritativeReason: authoritative.reason,
        lifecycleStatus: lifecycle.status,
        lifecycleResultFingerprint: lifecycle.resultFingerprint,
        lifecycleCurrentJobFingerprint: lifecycle.currentJobFingerprint,
        contractJobStatus: contract?.job?.status,
        publishRan: false,
      });
      if (timingTraceRef.current) timingTraceRef.current.mark("preparationFailMs");
      markBassAuthorityFailed(scopeId, versionId, cacheKey, authoritative.reason || "Bass analysis preparation failed");
      dispatchedManualRequestRef.current = null;
      // FIX 3: Authoritative preparation failure — terminal "error" state.
      setLastTerminalOutcome({ outcome: "error", fingerprint: cacheKey, message: authoritative.reason || "Bass analysis preparation failed" });
      setManualAnalysisRequest(null);
      return;
    }
    // Fingerprint mismatch: the calibration fingerprint changed between the
    // Calculate click and the simulation start (e.g. post-reflow seating or
    // source mutation). The authoritative simulation will never run for this
    // request — terminate immediately instead of sitting in "Preparing" until
    // the 90-second watchdog fires.
    if (authoritative.status === "idle") {
      capturePublicationTrace({
        effectPhase: "preparation-idle",
        firstGuard: "authoritative.status === idle before optimiser dispatch",
        cacheKey,
        requestId: manualAnalysisRequest.id,
        manualRequestFingerprint: manualAnalysisRequest.fingerprint,
        dispatchedRef: dispatchedManualRequestRef.current,
        manualRequestMatchesCurrent,
        authoritativeStatus: authoritative.status,
        authoritativeReason: authoritative.reason,
        lifecycleStatus: lifecycle.status,
        lifecycleResultFingerprint: lifecycle.resultFingerprint,
        lifecycleCurrentJobFingerprint: lifecycle.currentJobFingerprint,
        contractJobStatus: contract?.job?.status,
        publishRan: false,
      });
      if (timingTraceRef.current) timingTraceRef.current.mark("preparationFingerprintMismatchMs");
      markBassAuthorityFailed(scopeId, versionId, cacheKey, "Design changed during calculation. Recalculate to analyse the current layout.");
      dispatchedManualRequestRef.current = null;
      setLastTerminalOutcome({ outcome: "cancelled", fingerprint: cacheKey });
      setManualAnalysisRequest(null);
      return;
    }
    if (!inputsValid) return;
    if (dispatchedManualRequestRef.current === manualAnalysisRequest.id) return;

    // Clear the preparation watchdog — preparation is complete.
    if (preparationWatchdogRef.current) {
      clearTimeout(preparationWatchdogRef.current);
      preparationWatchdogRef.current = null;
    }
    if (timingTraceRef.current) timingTraceRef.current.mark("optimiserStartMs");
    dispatchedManualRequestRef.current = manualAnalysisRequest.id;
    if (manualAnalysisRequest.assessmentOnly) publishBassReconciliationStatus(scopeId, versionId, { recoveryDispatchAt: Date.now(), recoveryKey: cacheKey });
    const requestResult = controller.requestManual({
      fingerprint: cacheKey,
      payload,
      identity: requestIdentity,
      collectDiagnostics: manualAnalysisRequest.collectDiagnostics === true,
      force: true,
      diagnosticToken: manualAnalysisRequest.diagnosticToken || null,
      projectId: scopeId,
      versionId,
    });
    const workerSnapshot = controller.getSnapshot();
    capturePublicationTrace({
      effectPhase: "optimiser-request-returned",
      firstGuard: null,
      cacheKey,
      requestId: manualAnalysisRequest.id,
      manualRequestFingerprint: manualAnalysisRequest.fingerprint,
      dispatchedRef: dispatchedManualRequestRef.current,
      manualRequestMatchesCurrent,
      authoritativeStatus: authoritative.status,
      authoritativeReason: authoritative.reason,
      requestManualAction: requestResult?.action,
      workerFactoryAvailable: !!controller.workerFactory,
      workerStatus: workerSnapshot?.workerStatus,
      activeJobId: workerSnapshot?.activeJobId,
      lifecycleStatus: workerSnapshot?.status,
      lifecycleResultFingerprint: workerSnapshot?.resultFingerprint,
      lifecycleCurrentJobFingerprint: workerSnapshot?.currentJobFingerprint,
      contractJobStatus: contract?.job?.status,
      publishRan: false,
    });
  }, [
    controller,
    scopeId,
    manualAnalysisRequest,
    manualRequestMatchesCurrent,
    authoritative.status,
    authoritative.reason,
    inputsValid,
    cacheKey,
    payload,
    requestIdentity,
  ]);
  useEffect(() => () => {
    getP14TargetBackgroundScheduler().cancel();
    flushTargetCachePersistence(scopeId, versionId);
    controller.dispose();
    scopeRef.current?.clear();
  }, [controller, scopeId, versionId]);

  const detailedStatus = LEGACY_STATUS[lifecycle.status] || "IDLE";
  const matchingResult = lifecycle.status === "ready" && lifecycle.resultFingerprint === cacheKey ? lifecycle.result : null;
  const selectionAttempt = useMemo(() => {
    if (!matchingResult?.pool) return { result: null, error: null };
    try {
      return { result: selectCandidateFromPool(matchingResult.pool), error: null };
    } catch (error) {
      return { result: null, error };
    }
  }, [matchingResult, selectedPriorityMode]);
  useEffect(() => {
    if (selectionAttempt.error) controller.reportMainThreadError(selectionAttempt.error, "Canonical EQ selection");
  }, [controller, selectionAttempt.error]);
  const optimisationResult = useMemo(() => {
    const selected = selectionAttempt.result;
    if (!selected) return null;
    const heavyPoolReused = lifecycle.cacheStatus === "hit";
    const baseResult = {
      ...selected,
      protocolVersion: matchingResult.protocolVersion,
      poolVersion: matchingResult.poolVersion,
      engineVersion: matchingResult.engineVersion,
      resultSchemaVersion: matchingResult.resultSchemaVersion,
      metricSchemaVersion: matchingResult.metricSchemaVersion,
      cacheKey,
      cacheSource: lifecycle.cacheRejectionReason ? "rejected-stale" : lifecycle.cacheStatus === "hit" ? "restored" : "fresh",
      cacheRejectionReason: lifecycle.cacheRejectionReason || null,
      calibrationFingerprint: calibrationFingerprint,
      heavyPoolReused,
      selectionDiagnostics: selected.selectionDiagnostics
        ? { ...selected.selectionDiagnostics, heavyPoolReused }
        : selected.selectionDiagnostics,
    };
    const canonicalResult = buildFinalOptimisedBassResponse({ optimisationResult: baseResult, selectedLayout: sources, roomResponseCurve: canonicalRoomResponseCurve, perSeatRawCurves });
    const authority = evaluateCanonicalBassAuthority({
      canonicalResult,
      activeSubs: sources,
      usableLfHz: designEqSystemLimits.usableLfHz,
      p14TargetBasis: requested.p14TargetBasis,
      p18TargetBasis: requested.p18TargetBasis,
      requestedLevel: requested.requestedLevel,
    });
    const selectedCandidate = authority ? { ...selected.selectedCandidate, ...authority } : selected.selectedCandidate;
    const result = {
      ...baseResult,
      ...authority,
      selectedCandidate,
      selectedByMode: { ...baseResult.selectedByMode, balanced: selectedCandidate },
      primaryLimitation: authority?.limitation || null,
    };
    // Compact diagnostic identity object — only captured run identity fields.
    // No candidate, filter, curve, or P19 diagnostic content in Stage B.
    const diagnosticIdentity = matchingResult ? {
      diagnosticToken: matchingResult.diagnosticToken || null,
      collectDiagnostics: matchingResult.collectDiagnostics === true,
      workerRequestId: matchingResult.workerRequestId || null,
      startedAtMs: Number.isFinite(matchingResult.startedAtMs) ? matchingResult.startedAtMs : null,
      completedAtMs: Number.isFinite(matchingResult.completedAtMs) ? matchingResult.completedAtMs : null,
      inputFingerprint: matchingResult.fingerprint || null,
      cacheKey: cacheKey || null,
      protocolVersion: matchingResult.protocolVersion || null,
      poolVersion: matchingResult.poolVersion || null,
      engineVersion: matchingResult.engineVersion || null,
      resultSchemaVersion: matchingResult.resultSchemaVersion || null,
      metricSchemaVersion: matchingResult.metricSchemaVersion || null,
    } : null;
    const finalOptimisedBassResponse = applyAuthorityToCanonicalResult(canonicalResult, selectedCandidate); // aligned graph/P19 authority
    // C6.1B2 Gap 1: completedContractFingerprint MUST come from the completed
    // contract/store, NOT from the current request cacheKey.
    //   activeRequestFingerprint    = cacheKey (the current request fingerprint)
    //   returnedWorkerFingerprint   = matchingResult.fingerprint (returned by the worker)
    //   completedContractFingerprint = lifecycle.resultFingerprint (the fingerprint on the
    //                                  COMPLETED RESULT in the lifecycle store — this is the
    //                                  same value that contract.job.resultFingerprint will get)
    //   persistedCompletedFingerprint = from the persisted completed authority store
    //   calibrationFingerprint      = calibrationFingerprint (embedded calibration identity)
    //
    // We do NOT use result.cacheKey — that is the current request cacheKey, not
    // the completed contract fingerprint. Using it would derive completed
    // identity from the current request, which is exactly what C6.1B2 prohibits.
    const returnedWorkerFingerprint = matchingResult?.fingerprint || null;
    const completedContractFingerprint = lifecycle?.resultFingerprint || null;
    // C6.2A1: Only compare persistedCompletedFingerprint when the persisted
    // record claims to represent the same result identity (same completed
    // fingerprint). For fresh runtime publication, pass null so an older
    // stored result does not invalidate a legitimate fresh replacement.
    // Restored persisted results still validate their own persisted
    // fingerprint because it matches their completedContractFingerprint.
    const rawPersistedFingerprint = completedFingerprint;
    const persistedCompletedFingerprint = rawPersistedFingerprint === completedContractFingerprint
      ? rawPersistedFingerprint
      : null;
    const resolvedCandidateId = result?.selectedCandidate?.candidateId || null;
    // C6.1B2 Gap 2: Candidate-result identity receipt. The candidate must be
    // explicitly linked to the completed result — presence alone is insufficient.
    const candidateResultIdentity = {
      candidateId: resolvedCandidateId,
      completedResultFingerprint: completedContractFingerprint,
    };
    const canonicalMetricAuthorityResult = buildCanonicalCompletedBassMetricAuthority({
      finalOptimisedBassResponse,
      activeRequestFingerprint: cacheKey,
      returnedWorkerFingerprint,
      completedContractFingerprint,
      persistedCompletedFingerprint,
      calibrationFingerprint,
      candidateId: resolvedCandidateId,
      candidateResultIdentity,
      // C6.1B2 Gap 3: graphMetricParityValid is not yet known at authority build
      // time — it is computed in BassResponse after the graph series are rendered.
      // Pass null so canonicalMetricPublicationValid starts false and is only set
      // true after the graph parity check completes via computeCanonicalMetricPublication.
      graphMetricParityValid: null,
      completedResultP14Identity: {
        selectedP14TargetDb: Number.isFinite(result?.selectedP14TargetDb) ? result.selectedP14TargetDb : null,
        p14TargetBasis: result?.p14TargetBasis ?? null,
        selectedP14Level: Number.isFinite(result?.selectedP14Level) ? result.selectedP14Level : null,
        selectedP14RequiredExtensionHz: Number.isFinite(result?.selectedP14RequiredExtensionHz) ? result.selectedP14RequiredExtensionHz : null,
        p18TargetBasis: result?.p18TargetBasis ?? null,
      },
      requestedP14Identity: {
        selectedP14TargetDb: requested.selectedP14TargetDb,
        p14TargetBasis: requested.p14TargetBasis,
        p14TargetLevel: requested.requestedLevel,
        selectedP14RequiredExtensionHz: requested.selectedP14RequiredExtensionHz,
        p18TargetBasis: requested.p18TargetBasis,
        selectedP18RequiredExtensionHz: requested.selectedP18RequiredExtensionHz,
      },
    });
    return {
      ...result,
      diagnosticIdentity,
      finalOptimisedBassResponse,
      // Expose completedContractFingerprint so graph series can carry it as
      // sourceFingerprint (C6.1B2: graph must carry completed-contract identity,
      // not current-request identity).
      completedContractFingerprint,
      canonicalMetricAuthority: canonicalMetricAuthorityResult.authority,
      canonicalMetricDiagnostics: canonicalMetricAuthorityResult.diagnostics,
    };
  }, [canonicalRoomResponseCurve, perSeatRawCurves, selectionAttempt.result, cacheKey, lifecycle.resultFingerprint, lifecycle.cacheStatus, lifecycle.cacheRejectionReason, calibrationFingerprint, sources, designEqSystemLimits.usableLfHz, requested.p14TargetBasis, requested.p18TargetBasis, requested.requestedLevel, requested.selectedP14TargetDb, requested.selectedP14RequiredExtensionHz, requested.selectedP18RequiredExtensionHz, scopeId, completedFingerprint]);
  // Record candidate-selection-accepted only after the pool contains a valid
  // selectable result. Guard with a Set so unrelated React renders do not
  // overwrite or duplicate the stage for the same token.
  const candidateAcceptedTokensRef = useRef(new Set());
  useEffect(() => {
    if (!optimisationResult?.selectedCandidate) return;
    const token = lifecycle?.result?.diagnosticToken || null;
    if (!token) return;
    if (candidateAcceptedTokensRef.current.has(token)) return;
    candidateAcceptedTokensRef.current.add(token);
    recordDiagStage(token, "candidate-selection-accepted", { workerRequestId: lifecycle?.result?.workerRequestId || null, selectedCandidateId: optimisationResult.selectedCandidateId || null });
  }, [optimisationResult, lifecycle?.result?.diagnosticToken, lifecycle?.result?.workerRequestId]);
  // C6.2A: Compute the metric publication receipt from the optimisation result
  // before publishCompletedBassContract(). This receipt is attached to the
  // completed contract and is the sole authoritative publication receipt.
  // BassResponse reads it from the contract rather than owning the only copy.
  const metricPublication = useMemo(() => buildMetricPublicationReceipt(optimisationResult), [optimisationResult]);
  const contract = useBassAnalysisContract({
    ...fingerprintInputs, subsForSimulation: sources, designEqSystemLimits, optimisationResult,
    detailedStatus, detailedProgress: lifecycle.progress, detailedElapsedMs: lifecycle.elapsedMs,
    rspRawCurve, perSeatRawCurves, optimiserPriorityMode: selectedPriorityMode, ...requested,
    fingerprintsOverride: fingerprints, backgroundLifecycle: lifecycle,
    collectDiagnostics: includeDiagnostics,
    metricPublication,
  });
  // TEMPORARY TRACE: observe the worker-to-contract handoff for the active request.
  useEffect(() => {
    if (!manualAnalysisRequest || !manualRequestMatchesCurrent) return;
    const jobStatus = contract?.job?.status;
    const jobFinished = jobStatus === "ready" || jobStatus === "complete";
    const p19Param = contract?.productAnalysis?.parameters?.p19;
    const p20Param = contract?.productAnalysis?.parameters?.p20;
    capturePublicationTrace({
      effectPhase: `worker-${lifecycle.status}-contract-${jobStatus || "missing"}`,
      firstGuard: null,
      cacheKey,
      requestId: manualAnalysisRequest.id,
      manualRequestFingerprint: manualAnalysisRequest.fingerprint,
      dispatchedRef: dispatchedManualRequestRef.current,
      manualRequestMatchesCurrent,
      authoritativeStatus: authoritative.status,
      authoritativeReason: authoritative.reason,
      lifecycleStatus: lifecycle.status,
      lifecycleResultFingerprint: lifecycle.resultFingerprint,
      lifecycleCurrentJobFingerprint: lifecycle.currentJobFingerprint,
      workerStatus: lifecycle.workerStatus,
      activeJobId: lifecycle.activeJobId,
      calculationInProgress,
      calculationOutcome,
      lastTerminalOutcome: lastTerminalOutcome ? JSON.stringify(lastTerminalOutcome) : null,
      contractJobStatus: jobStatus,
      contractJobResultFingerprint: contract?.job?.resultFingerprint,
      contractJobCurrentJobFingerprint: contract?.job?.currentJobFingerprint,
      contractJobMetricSchemaVersion: contract?.job?.metricSchemaVersion,
      contractVersion: contract?.version,
      contractMetricSchemaVersion: contract?.metricSchemaVersion,
      hasSelectedCandidate: !!contract?.selectedCandidate,
      hasSelectedCandidateId: !!contract?.selectedCandidateId,
      hasGraphPayload: hasGraphPayload(contract),
      hasP14Parameter: !!contract?.productAnalysis?.parameters?.p14,
      hasP18Parameter: !!contract?.productAnalysis?.parameters?.p18,
      p19Status: p19Param?.status ?? null,
      p19Level: p19Param?.level ?? null,
      p19Value: p19Param?.value ?? null,
      p19NotAssessable: p19Param?.notAssessable ?? null,
      p19Reason: p19Param?.notAssessableReason || p19Param?.reason || null,
      p20Status: p20Param?.status ?? null,
      p20Level: p20Param?.level ?? null,
      p20Value: p20Param?.value ?? null,
      p20NotAssessable: p20Param?.notAssessable ?? null,
      p20Reason: p20Param?.notAssessableReason || p20Param?.reason || null,
      structuralComplete: jobFinished ? isStructurallyCompleteBassContract(contract) : null,
      structuralDiagnosis: jobFinished ? diagnoseStructuralCompleteness(contract) : null,
      authoritative: jobFinished ? isAuthoritativeBassContract(contract) : null,
      authoritativeDiagnosis: jobFinished ? diagnoseAuthoritative(contract) : null,
      publishRan: false,
      syncRan: false,
    });
  }, [manualAnalysisRequest?.id, manualRequestMatchesCurrent, lifecycle.status, lifecycle.resultFingerprint, lifecycle.currentJobFingerprint, contract?.job?.status, contract?.job?.resultFingerprint, contract?.selectedCandidateId]);
  // PASS 1: Mark authoritative preparation completion for timing diagnostics.
  useEffect(() => {
    if (!manualAnalysisRequest || !manualRequestMatchesCurrent) return;
    if (authoritative.status === "ready" && timingTraceRef.current && timingTraceRef.current.trace.authoritativeCompleteMs === null) {
      timingTraceRef.current.mark("authoritativeCompleteMs");
    }
  }, [authoritative.status, manualAnalysisRequest, manualRequestMatchesCurrent]);

  // FIX 7: Mark authoritativeStartMs when the authoritative simulation worker
  // actually starts (status transitions to "calculating"), not at button click.
  useEffect(() => {
    if (!manualAnalysisRequest || !manualRequestMatchesCurrent) return;
    if (authoritative.status === "calculating" && timingTraceRef.current && timingTraceRef.current.trace.authoritativeStartMs === null) {
      timingTraceRef.current.mark("authoritativeStartMs");
    }
  }, [authoritative.status, manualAnalysisRequest, manualRequestMatchesCurrent]);

  // PASS 1: Mark optimiser completion for timing diagnostics.
  useEffect(() => {
    if (!manualAnalysisRequest || !manualRequestMatchesCurrent) return;
    if (lifecycle.status === "ready" && lifecycle.resultFingerprint === cacheKey && timingTraceRef.current && timingTraceRef.current.trace.optimiserCompleteMs === null) {
      timingTraceRef.current.mark("optimiserCompleteMs");
    }
  }, [lifecycle.status, lifecycle.resultFingerprint, cacheKey, manualAnalysisRequest, manualRequestMatchesCurrent]);

  const publishedContractTokensRef = useRef(new Set());
  useEffect(() => {
    // #1: Do not publish/promote/sync while the project record is still
    // hydrating. A transient hydration target must not become current.
    // Also gate on targetKey: no P14 target selected → no optimisation, no
    // publish, no authority marking, no cache seeding.
    if (!isProjectHydrationReady || !targetKey) return;
    // [VR-CAPTURE] PRODUCER — temporary diagnostic, remove after verdict
    console.info("[VR-CAPTURE] PRODUCER", {
      projectId: scopeId,
      versionId: versionId,
      activeVersionId: appState?.activeVersionId ?? null,
      cacheKey: cacheKey,
      fingerprint: calibrationFingerprint,
    });
    // ── Cache hit: publish cached compact contract directly, skip optimiser ──
    // Two cases:
    // 1. Manual calculate for current target (manualRequestMatchesCurrent) —
    //    publish cache hit instead of running the optimiser.
    // 2. P14 target switch with no manual request (!manualAnalysisRequest) —
    //    hydrate the cached contract immediately so the UI shows the prepared
    //    result without recalculation. publishCachedCompactBassContract
    //    validates fingerprint + P14 identity, so a stale/wrong contract is
    //    never published.
    if (cachedContract && (manualRequestMatchesCurrent || !manualAnalysisRequest)) {
      // LIMITED cache hit: the requested P14 dBC is physically unattainable.
      // Publish as a LIMITED authority (not AUTHORITATIVE) so the UI can show
      // the P14 capability shortfall without running the optimiser again.
      if (isValidLimitedP14Contract(cachedContract)) {
        const cachePublished = publishCachedLimitedBassContract(scopeId, versionId, cachedContract, cacheKey, requested);
        capturePublicationTrace({
          effectPhase: "cached-limited-short-circuit",
          firstGuard: cachePublished ? null : "cached LIMITED contract rejected before fresh publication",
          cacheKey,
          manualRequestFingerprint: manualAnalysisRequest?.fingerprint || null,
          dispatchedRef: dispatchedManualRequestRef.current,
          manualRequestMatchesCurrent,
          lifecycleStatus: lifecycle.status,
          lifecycleResultFingerprint: lifecycle.resultFingerprint,
          contractJobStatus: contract?.job?.status,
          cachedContractFingerprint: cachedContract?.job?.resultFingerprint,
          cachedFingerprintMatchesCurrent: cachedContract?.job?.resultFingerprint === cacheKey,
          cachePublishReturned: cachePublished,
          publishRan: false,
        });
        return;
      }
      // Stage 4: publish cached compact contract with full safety guards.
      // cacheKey = buildBassResultCacheKey(calibrationFingerprint) — the
      // expected full result fingerprint. requested = the selected P14 target
      // identity. publishCachedCompactBassContract rejects any contract that
      // doesn't match both, or lacks the graph payload, or isn't AUTHORITATIVE.
      // Restoring a prediction from another model is a real foreground
      // selection only after a settled, editable product substitution.
      // Never write on initial hydration or on a fresh worker completion.
      const changed = changedBassInput.current;
      const promoted = preparedProductSelection.current;
      const persistPrepared = selectedPreparedProduct(promoted, scopeId, versionId, cacheKey,
        productEdit.current, getSaveMode(scopeId, editingControl) !== "blocked");
      const persist = manualRequestMatchesCurrent || persistPrepared || (changed?.projectId === scopeId
        && changed?.versionId === versionId && changed?.cacheKey === cacheKey);
      const cachePublished = publishCachedCompactBassContract(scopeId, versionId, cachedContract, cacheKey, requested, { persist });
      if (cachePublished && persist) changedBassInput.current = null;
      if (cachePublished) preparedProductSelection.current = null;
      if (cachePublished) {
        captureBassIdentity({
          projectId: scopeId,
          versionId,
          stage: BASS_IDENTITY_STAGE.PUBLISHED,
          fingerprintInputs,
          fingerprints,
          requested,
        });
      }
      capturePublicationTrace({
        effectPhase: "cached-compact-short-circuit",
        firstGuard: cachePublished ? null : "cached compact contract rejected before fresh publication",
        cacheKey,
        manualRequestFingerprint: manualAnalysisRequest?.fingerprint || null,
        dispatchedRef: dispatchedManualRequestRef.current,
        manualRequestMatchesCurrent,
        lifecycleStatus: lifecycle.status,
        lifecycleResultFingerprint: lifecycle.resultFingerprint,
        lifecycleCurrentJobFingerprint: lifecycle.currentJobFingerprint,
        workerStatus: lifecycle.workerStatus,
        activeJobId: lifecycle.activeJobId,
        contractJobStatus: contract?.job?.status,
        contractJobResultFingerprint: contract?.job?.resultFingerprint,
        contractJobCurrentJobFingerprint: contract?.job?.currentJobFingerprint,
        freshContractStructural: isStructurallyCompleteBassContract(contract),
        freshContractAuthoritative: isAuthoritativeBassContract(contract),
        cachedContractFingerprint: cachedContract?.job?.resultFingerprint,
        cachedContractAuthoritative: isAuthoritativeBassContract(cachedContract),
        cachedGraphPayload: hasGraphPayload(cachedContract),
        cachedFingerprintMatchesCurrent: cachedContract?.job?.resultFingerprint === cacheKey,
        cachedP14MatchesCurrent: bassContractMatchesRequestedP14(cachedContract, requested),
        cachePublishReturned: cachePublished,
        publishRan: false,
      });
      // A stale cache entry must not block publication of the fresh worker result.
      if (cachePublished) return;
    }
    // ── Authority already restored: no publish, no sync, no recalculation ──
    // When returning from a report route, the completed bass store already
    // holds the authoritative contract for this fingerprint. The controller
    // is skipped (authority-restored guard above), so no foreground optimiser
    // has run and contract.selectedCandidate is null. The shell contract object
    // itself is still non-null (useBassAnalysisContract always returns one),
    // so the active-result test is !contract?.selectedCandidate, not !contract.
    // Don't call syncPersistentBassAuthority with a shell contract — it would
    // needlessly rewrite the DB. The authority is already live.
    if (!contract?.selectedCandidate && fingerprints && hasAuthoritativeResult(scopeId, versionId, cacheKey)) {
      // ── Bridge restored authority into P14 target cache ────────────────
      // On a fresh reopen, the completed authority hydrates from DB but the
      // target cache may be empty (e.g. after a base-design fingerprint change
      // cleared it). Without the foreground target in the cache,
      // foregroundReadyPathA is false (cachedContract null) and
      // foregroundReadyPathB is false (controller skipped → no
      // optimisationResult). The scheduler cancels and 0/8 persists.
      //
      // The restored contract is already authoritative, graph-complete, and
      // P19-ready. Seed it into the target cache so cachedContract becomes
      // non-null on the next render, foregroundReadyPathA becomes true, and
      // the scheduler fills the remaining seven targets. Idempotent: after
      // seeding, cachedContract is non-null and the cache-hit branch above
      // handles subsequent renders, so this branch is never reached again.
      if (
        baseDesignFingerprint
        && targetKey
        && bassAuthorityHydrationSettled
        && completedBassAuthority?.authoritative
        && completedBassAuthority?.currentFingerprint === cacheKey
        && completedBassAuthority?.contract?.fingerprints?.baseDesign === baseDesignFingerprint
        && !placementPreviewActive
        && !publishedContractIsStale
      ) {
        // FIX 2: Restore lock — do NOT seed a single foreground target over a
        // restored 8/8 bank. When a restore lock is active, the restored bank
        // is the authority; cachedContract may be transiently null during
        // hydration/baseDesign settlement, but that is NOT permission to wipe
        // the restored bank to 1/8. setTargetCacheEntry would wipe all targets
        // if the cache's baseDesign differs from the current one, persisting
        // 1/8 and destroying the restored 8/8.
        const activeRestoreLock = getRestoreLock(scopeId, versionId);
        if (!activeRestoreLock) {
          const restoredContract = getCompletedBassContract(scopeId, versionId);
          if (
            restoredContract
            && isAuthoritativeBassContract(restoredContract)
            && bassContractMatchesRequestedP14(restoredContract, requested)
          ) {
            // FIX 1: Do not downgrade a non-empty bank for a different baseDesign.
            // The bridge promotes an already-valid current authority into the
            // target cache so cachedContract becomes non-null and the background
            // scheduler starts. If the cache already holds a non-empty bank for a
            // DIFFERENT baseDesign, seeding a single foreground target would
            // wipe the entire bank (schema/version reset inside
            // setTargetCacheEntry) and persist 1/8 — a downgrade. Let the normal
            // foreground/background path handle the transition instead.
            const bankSnapshot = getTargetBankSnapshot(scopeId, versionId);
            // FIX 4 — narrowed no-downgrade guard: only a bank belonging to the
            // currently published authority's design is protected (it can still
            // become current). A bank belonging to neither the current physical
            // design nor the published authority is orphan/foreign and is
            // replaceable by the verified foreground target — otherwise a
            // restored design stays stuck behind the moved design's bank.
            const protectsPublishedAuthority = shouldProtectBankFromSeed({
              bankBaseDesignFingerprint: bankSnapshot?.baseDesignFingerprint || null,
              bankPreparedCount: bankSnapshot?.count || 0,
              baseDesignFingerprint,
              publishedAuthorityBaseDesignFingerprint: completedBassAuthority?.contract?.fingerprints?.baseDesign || null,
            });
            if (!protectsPublishedAuthority) {
              setTargetCacheEntry(scopeId, versionId, baseDesignFingerprint, targetKey, restoredContract, { persist: false });
            }
          }
        }
      }
      return;
    }
    if (!fingerprints) {
      // Subwoofer instances / project inputs may still be hydrating. Don't wipe
      // a valid hydrated authoritative result until the live fingerprint can be
      // evaluated and a mismatch confirmed.
      if (!hasAuthoritativeResult(scopeId, versionId)) {
        markBassAuthorityBlocked(scopeId, versionId);
      }
      return;
    }
    // #2: For error/updating state transitions, use cacheKey (the current
    // request fingerprint). Do NOT use contract.job.currentJobFingerprint —
    // that is the controller's in-flight fingerprint and may be stale/zombie.
    if (contract?.job?.status === "error") {
      const message =
        contract?.job?.errorMessage
        || lifecycle?.errorMessage
        || "Bass calculation could not be completed. Please try again.";
      markBassAuthorityFailed(scopeId, versionId, cacheKey, message);
      setLastTerminalOutcome({ outcome: "error", fingerprint: cacheKey, message });
      dispatchedManualRequestRef.current = null;
      setManualAnalysisRequest(null);
      return;
    }
    const jobComplete = contract?.job?.status === "complete" || contract?.job?.status === "ready";
    // Publication gate: structural completeness, not acoustic success.
    // A failed P14/P18/P19/P20 is a completed engineering outcome that must
    // publish. Only structural incompleteness (worker not finished, missing
    // result, fingerprint mismatch, missing contract) blocks publication.
    if (jobComplete && !isStructurallyCompleteBassContract(contract)) {
      // TEMPORARY TRACE: capture exact failure reason for the structural
      // completeness guard. Does not change publication behaviour.
      const structuralDiagnosis = diagnoseStructuralCompleteness(contract);
      const authoritativeDiagnosis = diagnoseAuthoritative(contract);
      const p19Param = contract?.productAnalysis?.parameters?.p19;
      const p20Param = contract?.productAnalysis?.parameters?.p20;
      capturePublicationTrace({
        effectPhase: "structural-completeness-guard-return",
        firstGuard: "jobComplete && !isStructurallyCompleteBassContract",
        cacheKey,
        manualRequestFingerprint: manualAnalysisRequest?.fingerprint || null,
        dispatchedRef: dispatchedManualRequestRef.current,
        manualRequestMatchesCurrent,
        lifecycleStatus: lifecycle?.status,
        lifecycleResultFingerprint: lifecycle?.resultFingerprint,
        lifecycleCurrentJobFingerprint: lifecycle?.currentJobFingerprint,
        calculationInProgress,
        calculationOutcome,
        lastTerminalOutcome: lastTerminalOutcome ? JSON.stringify(lastTerminalOutcome) : null,
        contractJobStatus: contract?.job?.status,
        contractJobResultFingerprint: contract?.job?.resultFingerprint,
        contractJobCurrentJobFingerprint: contract?.job?.currentJobFingerprint,
        contractJobMetricSchemaVersion: contract?.job?.metricSchemaVersion,
        contractVersion: contract?.version,
        contractMetricSchemaVersion: contract?.metricSchemaVersion,
        hasSelectedCandidate: !!contract?.selectedCandidate,
        hasSelectedCandidateId: !!contract?.selectedCandidateId,
        hasGraphPayload: hasGraphPayload(contract),
        hasP14Parameter: !!contract?.productAnalysis?.parameters?.p14,
        hasP18Parameter: !!contract?.productAnalysis?.parameters?.p18,
        p19Status: p19Param?.status ?? null,
        p19Level: p19Param?.level ?? null,
        p19Value: p19Param?.value ?? null,
        p19NotAssessable: p19Param?.notAssessable ?? null,
        p19Reason: p19Param?.notAssessableReason || p19Param?.reason || null,
        p20Status: p20Param?.status ?? null,
        p20Level: p20Param?.level ?? null,
        p20Value: p20Param?.value ?? null,
        p20NotAssessable: p20Param?.notAssessable ?? null,
        p20Reason: p20Param?.notAssessableReason || p20Param?.reason || null,
        structuralComplete: false,
        structuralDiagnosis,
        authoritative: false,
        authoritativeDiagnosis,
        publishRan: false,
        publishedFingerprint: null,
        syncRan: false,
        canPersistCurrent: false,
        completedResultFingerprint: null,
      });
      // FIX 3: Structural completeness guard rejected the contract. Set a
      // terminal rejected outcome immediately so waitForCurrentPublication
      // sees calculationOutcome = "rejected" and throws the real reason
      // instead of waiting 30 seconds for the generic publication-wait timeout.
      const rejectionReason = structuralDiagnosis?.reason
        || authoritativeDiagnosis?.reason
        || "Bass calculation could not be verified — the result was structurally incomplete.";
      setLastTerminalOutcome({ outcome: "rejected", fingerprint: cacheKey, message: rejectionReason });
      dispatchedManualRequestRef.current = null;
      setManualAnalysisRequest(null);
      if (!hasAuthoritativeResult(scopeId, versionId, cacheKey)) {
        markBassAuthorityUpdating(scopeId, versionId, cacheKey);
      }
      return;
    }
    // FIX 4: publishCompletedBassContract returns true ONLY for authoritative
    // acceptance. A structurally complete but NOT_VERIFIED contract returns
    // false — treat that as a terminal rejected state, not success.
    const published = publishCompletedBassContract(scopeId, versionId, contract);
    // Observability: capture the exact normalized identity at successful
    // publication so it can be diffed against the reopened identity later.
    // Never affects the fingerprint, the authority or the maths.
    if (published) {
      captureBassIdentity({
        projectId: scopeId,
        versionId,
        stage: BASS_IDENTITY_STAGE.PUBLISHED,
        fingerprintInputs,
        fingerprints,
        requested,
      });
    }
    if (published && timingTraceRef.current && timingTraceRef.current.trace.publicationMs === null) {
      timingTraceRef.current.mark("publicationMs");
    }
    // TEMPORARY TRACE: capture publication result and persistence state.
    {
      const completedContract = getCompletedBassContract(scopeId, versionId);
      const completedResultFp = completedContract?.job?.resultFingerprint || null;
      const canPersist = published && manualRequestMatchesCurrent && jobComplete
        && isAuthoritativeBassContract(completedContract)
        && bassContractMatchesRequestedP14(completedContract, requested)
        && !!completedResultFp
        && !!cacheKey
        && completedResultFp === cacheKey
        && hasGraphPayload(completedContract);
      const p19Param = contract?.productAnalysis?.parameters?.p19;
      const p20Param = contract?.productAnalysis?.parameters?.p20;
      capturePublicationTrace({
        effectPhase: published ? "publish-completed" : "publish-rejected",
        firstGuard: published ? null : (jobComplete && isStructurallyCompleteBassContract(contract) ? "publishCompletedBassContract-returned-false" : "post-publish-non-authoritative"),
        cacheKey,
        manualRequestFingerprint: manualAnalysisRequest?.fingerprint || null,
        dispatchedRef: dispatchedManualRequestRef.current,
        manualRequestMatchesCurrent,
        lifecycleStatus: lifecycle?.status,
        lifecycleResultFingerprint: lifecycle?.resultFingerprint,
        lifecycleCurrentJobFingerprint: lifecycle?.currentJobFingerprint,
        calculationInProgress,
        calculationOutcome,
        lastTerminalOutcome: lastTerminalOutcome ? JSON.stringify(lastTerminalOutcome) : null,
        contractJobStatus: contract?.job?.status,
        contractJobResultFingerprint: contract?.job?.resultFingerprint,
        contractJobCurrentJobFingerprint: contract?.job?.currentJobFingerprint,
        contractJobMetricSchemaVersion: contract?.job?.metricSchemaVersion,
        contractVersion: contract?.version,
        contractMetricSchemaVersion: contract?.metricSchemaVersion,
        hasSelectedCandidate: !!contract?.selectedCandidate,
        hasSelectedCandidateId: !!contract?.selectedCandidateId,
        hasGraphPayload: hasGraphPayload(contract),
        hasP14Parameter: !!contract?.productAnalysis?.parameters?.p14,
        hasP18Parameter: !!contract?.productAnalysis?.parameters?.p18,
        p19Status: p19Param?.status ?? null,
        p19Level: p19Param?.level ?? null,
        p19Value: p19Param?.value ?? null,
        p19NotAssessable: p19Param?.notAssessable ?? null,
        p19Reason: p19Param?.notAssessableReason || p19Param?.reason || null,
        p20Status: p20Param?.status ?? null,
        p20Level: p20Param?.level ?? null,
        p20Value: p20Param?.value ?? null,
        p20NotAssessable: p20Param?.notAssessable ?? null,
        p20Reason: p20Param?.notAssessableReason || p20Param?.reason || null,
        structuralComplete: isStructurallyCompleteBassContract(contract),
        structuralDiagnosis: diagnoseStructuralCompleteness(contract),
        authoritative: isAuthoritativeBassContract(contract),
        authoritativeDiagnosis: diagnoseAuthoritative(contract),
        publishRan: true,
        publishedFingerprint: published ? (contract?.job?.resultFingerprint || null) : null,
        syncRan: canPersist,
        canPersistCurrent: canPersist,
        completedResultFingerprint: completedResultFp,
      });
    }
    if (!published) {
      // If the contract was structurally complete but publication returned
      // false, it is NOT_VERIFIED — terminal rejected.
      if (jobComplete && isStructurallyCompleteBassContract(contract)) {
        // DIAGNOSTIC: log the exact foreground publication rejection reason.
        // The existing p14-cache-reject diagnostic only fires inside
        // setTargetCacheEntry, which is never reached when publication fails
        // before cache insertion. This diagnostic captures the rejection at
        // the publication point. Diagnostic ONLY — does not bypass the
        // rejection, does not change the publication result.
        try {
          const pub = contract?.metricPublication;
          const envelopeResult = validateAssessmentEnvelopeAuthority(contract);
          const canonicalResult = validateCanonicalBassResult(contract);
          safeConsole.warn("p14-publish-reject", JSON.stringify({
            projectId: scopeId,
            versionId,
            targetKey,
            baseDesignFingerprint,
            requestedP14Basis: requested.p14TargetBasis,
            requestedP14Level: requested.requestedLevel,
            requestedP14TargetDb: requested.selectedP14TargetDb,
            mpValid: pub?.canonicalMetricPublicationValid ?? null,
            mpAuthorityValid: pub?.canonicalMetricAuthorityValid ?? null,
            mpGraphParityValid: pub?.graphMetricParityValid ?? null,
            mpRejectionReason: pub?.publicationRejectionReason || null,
            canonicalDiagRejectionReason: contract?.canonicalMetricDiagnostics?.rejectionReason || null,
            workerFingerprint: matchingResult?.fingerprint || null,
            calibrationFingerprint,
            resultFingerprint: contract?.job?.resultFingerprint || null,
            sub_1_structural: isStructurallyCompleteBassContract(contract),
            sub_2_seatMetric: hasCanonicalSeatMetricAuthority(contract),
            sub_3_envelope_valid: envelopeResult?.valid ?? null,
            sub_3_envelope_reason: envelopeResult?.reason || null,
            sub_4_canonical_valid: canonicalResult?.valid ?? null,
            sub_4_canonical_reason: canonicalResult?.reason || null,
            sub_5_metricPub_valid: !!pub?.canonicalMetricPublicationValid,
          }));
        } catch { /* diagnostic must never break the rejection path */ }
        if (timingTraceRef.current && timingTraceRef.current.trace.publicationMs === null) {
          timingTraceRef.current.mark("publicationMs");
        }
        setLastTerminalOutcome({ outcome: "rejected", fingerprint: cacheKey, message: "Bass calculation could not be verified." });
        dispatchedManualRequestRef.current = null;
        setManualAnalysisRequest(null);
      } else if (!hasAuthoritativeResult(scopeId, versionId, cacheKey)) {
        markBassAuthorityUpdating(scopeId, versionId, cacheKey);
      }
    }
    // ── #2: Current authority persistence invariant ──────────────────────
    // A contract may update persisted CURRENT completed authority ONLY when
    // ALL are true:
    //   - contract exists and job is complete;
    //   - contract is structurally complete (isAuthoritativeBassContract);
    //   - contract is AUTHORITATIVE (canonical publication valid);
    //   - contract matches CURRENT requested P14 identity;
    //   - contract result fingerprint exactly equals CURRENT full cacheKey;
    //   - Stage 3 graph payload is complete.
    // Only then persist the verified contract.job.resultFingerprint as current.
    // Never persist a controller currentJobFingerprint from a calculating/zombie
    // lifecycle, a transient hydration target, a background target the user did
    // not select, or cacheKey without first proving the completed contract
    // equals it.
    const completedContract = getCompletedBassContract(scopeId, versionId);
    const resultFingerprint = completedContract?.job?.resultFingerprint || null;
    const canPersistCurrent = published && manualRequestMatchesCurrent && jobComplete
      && isAuthoritativeBassContract(completedContract)
      && bassContractMatchesRequestedP14(completedContract, requested)
      && !!resultFingerprint
      && !!cacheKey
      && resultFingerprint === cacheKey
      && hasGraphPayload(completedContract);
    if (canPersistCurrent) {
      syncPersistentBassAuthority(scopeId, versionId, resultFingerprint, completedContract);
    }
    // ── Stage 4 / #5: Foreground target enters family first ─────────────
    // After foreground publication succeeds, write the authoritative compact
    // contract to the 8-target family cache so the foreground target is also
    // a member of target_cache. The scheduler excludes the foreground target
    // from its background queue, so without this bridge the family would
    // contain only 7 targets. Gated on canPersistCurrent so only a fully
    // verified current foreground contract enters the family.
    if (published && baseDesignFingerprint && targetKey && canPersistCurrent) {
      // The same version's verified foreground write also stores this seed.
      // The sweep, navigation and retry paths still flush any unwritten bank.
      setTargetCacheEntry(scopeId, versionId, baseDesignFingerprint, targetKey, completedContract, { deferPersistence: true });
    }
    // Record contract-published ONLY when publishCompletedBassContract returned
    // true — not when authority is merely marked updating.
    const publishedToken = lifecycle?.result?.diagnosticToken || null;
    if (published && publishedToken && !publishedContractTokensRef.current.has(publishedToken)) {
      publishedContractTokensRef.current.add(publishedToken);
      recordDiagStage(publishedToken, "contract-published", { contractAnalysisId: contract?.analysisId || null, contractFingerprint: resultFingerprint });
    }
  }, [scopeId, versionId, cacheKey, contract, fingerprints, cachedContract, manualRequestMatchesCurrent, isProjectHydrationReady, baseDesignFingerprint, targetKey, bassAuthorityHydrationSettled, placementPreviewActive, publishedContractIsStale]);

  const publishedStagesRef = useRef(new Set());
  useEffect(() => {
    const resultFingerprint = lifecycle.resultFingerprint;
    if (!resultFingerprint || !optimisationResult) return;
    for (const stage of ["Canonical EQ selection created", "Contract adapted", "Authoritative result published"]) {
      const key = `${resultFingerprint}:${stage}`;
      if (!publishedStagesRef.current.has(key)) {
        publishedStagesRef.current.add(key);
        controller.stage(stage, { jobId: lifecycle.activeJobId, poolId: optimisationResult.poolId });
      }
    }
  }, [controller, lifecycle.resultFingerprint, lifecycle.activeJobId, optimisationResult]);
  const onCalculate = useCallback(
    ({ collectDiagnostics = false, layoutSelection = false, assessmentOnly = false } = {}) => {
      if (!canCalculate || getSaveMode(scopeId) === "blocked") return { action: "blocked" };
      setTargetSweepArmed(true);
      // A settled layout returning to an exact prepared target still needs
      // the normal guarded foreground persistence. Avoid a second forced solve.
      if (layoutSelection && targetCacheHydrated && cachedContract
          && cachedContract.job?.resultFingerprint === cacheKey
          && cachedContract.fingerprints?.baseDesign === baseDesignFingerprint
          && bassContractMatchesRequestedP14(cachedContract, requested)
          && isAuthoritativeBassContract(cachedContract) && hasGraphPayload(cachedContract)
          && publishCachedCompactBassContract(scopeId, versionId, cachedContract, cacheKey, requested, { persist: true })) {
        return { action: "cached", fingerprint: cacheKey };
      }
      clearPublicationTrace();
      setColdReloadRecovered(false);
      const diagnosticToken = collectDiagnostics ? createDiagToken("manual-authoritative") : null;
      if (diagnosticToken) recordDiagStage(diagnosticToken, "token-created", { origin: "manual-authoritative", collectDiagnostics: true });

      // FIX 5: Foreground manual Calculate has priority. Pause the background
      // sweep WITHOUT destroying the batch — the queue and remaining targets
      // are preserved. After the manual calculation completes, the owner
      // calls resumeAfterForegroundCalculate() to restart the background sweep
      // from the remaining missing targets.
      getP14TargetBackgroundScheduler().pauseForForegroundCalculate();
      controller.cancelActive("manual-replaced");
      dispatchedManualRequestRef.current = null;
      markBassAuthorityUpdating(scopeId, versionId, cacheKey);
      const id = `manual-bass-${++manualRequestSequenceRef.current}`;
      // PASS 2: normalizedFingerprint removed — the authoritative simulation
      // now provides perSourceRspComplexTransfers directly. The cacheKey
      // (full calibration fingerprint) is the sole identity check.
      // Start the exact settled layout in the warmed slot before the
      // designer renders the accepted request. No authority changes here.
      if (layoutSelection) authoritative.beginLayoutPhysics(id, geometryFingerprint);
      setManualAnalysisRequest({
        assessmentOnly,
        id,
        // fingerprint = full result/cache fingerprint for authority
        // and cache identity checks (manualRequestMatchesCurrent, watchdog,
        // controller.requestManual). This is calibration-based — the
        // optimiser correctly depends on P14 target identity.
        fingerprint: cacheKey,
        // calibrationFingerprint = BARE calibration fingerprint, retained
        // for diagnostic/identity purposes.
        calibrationFingerprint,
        // geometryFingerprint = BARE geometry fingerprint for the
        // authoritative room-physics hook (analysisRequestFingerprint).
        // Room physics is geometry-dependent only — a P14-only change
        // reuses the cached room response.
        geometryFingerprint,
        collectDiagnostics: collectDiagnostics === true,
        diagnosticToken,
      });
      // PASS 1: Start timing trace for this manual request.
      timingTraceRef.current = createManualBassTimingTrace(id, cacheKey);
      timingTraceRef.current.mark("acceptedAtMs");
      // FIX 7: authoritativeStartMs is marked when the authoritative worker
      // actually starts (see the effect below), not at button-click time.
      return { action: "queued", requestId: id, fingerprint: cacheKey };
    },
    [controller, scopeId, versionId, canCalculate, cacheKey, calibrationFingerprint, geometryFingerprint, targetCacheHydrated, cachedContract, baseDesignFingerprint, requested, authoritative.beginLayoutPhysics]
  );
  const onRetry = onCalculate;
  // Cancel handler: visible whenever a real active job exists. Terminates
  // the background controller's worker, clears the manual request, and sets
  // the terminal outcome to "cancelled". Does NOT mutate the design.
  const onCancel = useCallback(() => {
    if (!manualAnalysisRequest) return;
    controller.cancelActive("cancelled");
    dispatchedManualRequestRef.current = null;
    setLastTerminalOutcome({ outcome: "cancelled", fingerprint: manualAnalysisRequest.fingerprint });
    setManualAnalysisRequest(null);
  }, [controller, manualAnalysisRequest, scopeId, versionId, cacheKey]);
  // Clear terminal: clears the last terminal outcome and cold-reload flag so
  // the UI returns to a clean idle/complete state. Used by Retry/Clear buttons.
  const onClearTerminal = useCallback(() => {
    setLastTerminalOutcome(null);
    setColdReloadRecovered(false);
  }, []);
  // ── P14 target background scheduler ──────────────────────────────────
  // After the foreground result is complete (cached or fresh), quietly
  // precompute remaining P14 targets one at a time. The scheduler's schedule()
  // method handles same-design updates (just changes foreground target) and
  // design changes (cancels and restarts). Background results are cache-only
  // and NEVER published to the live UI.
  // ── #3: Strict foregroundReady ────────────────────────────────────────
  // The P14 background family may start ONLY after the CURRENT selected
  // foreground target is fully reusable. An old completed contract that
  // merely matches some transient hydration fingerprint is insufficient.
  //
  // PATH A — EXISTING CACHED CURRENT TARGET:
  //   project hydration complete; target_cache[currentTargetKey] exists;
  //   correct current baseDesignFingerprint; full result fingerprint matches
  //   CURRENT cacheKey; P14 identity matches CURRENT selection; AUTHORITATIVE;
  //   canonical publication valid; Stage 3 graph payload complete; that same
  //   contract has been promoted as current completed authority.
  //
  // PATH B — FRESH CURRENT FOREGROUND RESULT:
  //   project hydration complete; foreground calculation completed for CURRENT
  //   selected target; result fingerprint = CURRENT cacheKey; P14 identity =
  //   CURRENT selection; AUTHORITATIVE; canonical publication valid; Stage 3
  //   graph payload complete; foreground contract written successfully to
  //   target_cache[currentTargetKey]; same fingerprint is current completed
  //   authority.
  //
  // Both paths converge on the same invariant: the current foreground target
  // must be present in target_cache as an authoritative, graph-complete
  // contract whose fingerprint equals the current cacheKey and whose P14
  // identity matches the current selection, AND that same contract must be
  // the current completed authority (currentFingerprint === cacheKey).
  // PATH A — EXISTING CACHED CURRENT TARGET:
  //   The cached contract itself is the proof that the foreground target is
  //   ready. We do NOT require completedBassAuthority.currentFingerprint ===
  //   cacheKey here because the publish effect promotes the cached contract
  //   asynchronously — requiring the store to already match would prevent
  //   the background scheduler from starting on the first render after a P14
  //   target switch (chicken-and-egg: scheduler needs foregroundReady, but
  //   foregroundReady needs the store to match, but the store is only updated
  //   by the publish effect which runs after render).
  const foregroundReadyPathA = isProjectHydrationReady
    && targetCacheHydrated
    && !!cachedContract
    && bassContractMatchesRequestedP14(cachedContract, requested)
    && !!cachedContract?.job?.resultFingerprint
    && cachedContract.job.resultFingerprint === cacheKey
    && (
      (isAuthoritativeBassContract(cachedContract)
        && hasGraphPayload(cachedContract))
      || isValidLimitedP14Contract(cachedContract)
    );
  const foregroundReadyPathB = isProjectHydrationReady
    && targetCacheHydrated
    && !cachedContract
    && !!optimisationResult
    && !!matchingResult
    && (contract?.job?.status === "complete" || contract?.job?.status === "ready")
    && isAuthoritativeBassContract(completedContract)
    && hasGraphPayload(completedContract)
    && bassContractMatchesRequestedP14(completedContract, requested)
    && !!completedContract?.job?.resultFingerprint
    && completedContract.job.resultFingerprint === cacheKey
    && !!completedBassAuthority?.authoritative
    && completedBassAuthority?.currentFingerprint === cacheKey;
  // PATH C — RESTORED / PUBLISHED AUTHORITY REBUILD:
  //   a coherent restored/published authority for the CURRENT design AND the
  //   CURRENT selected target already proves the foreground target is reusable.
  //   When the prepared bank is missing, empty, foreign or incomplete, that
  //   authority alone is sufficient to rebuild the bank through the EXISTING
  //   bridge seed + background scheduler — no fresh optimiser run and no manual
  //   Update is required. Policy lives in restoreRecoveryAuthority (pure).
  const restoredAuthorityRebuild = resolveRestoredAuthorityRebuild({
    projectHydrationReady: isProjectHydrationReady,
    authorityHydrationSettled: bassAuthorityHydrationSettled,
    manualRequestActive: !!manualAnalysisRequest,
    placementPreviewActive,
    baseDesignFingerprint,
    cacheKey,
    contractAuthoritative: isAuthoritativeBassContract(completedContract),
    contractGraphComplete: hasGraphPayload(completedContract),
    contractResultFingerprint: completedContract?.job?.resultFingerprint || null,
    contractBaseDesignFingerprint: completedContract?.fingerprints?.baseDesign || null,
    contractMatchesRequestedTarget: !!completedContract && bassContractMatchesRequestedP14(completedContract, requested),
    authorityAuthoritative: !!completedBassAuthority?.authoritative,
    authorityCurrentFingerprint: completedBassAuthority?.currentFingerprint || null,
    selectedTargetInBank: !!cachedContract,
    bankCoherent: bankIdentityCoherence.coherent,
    familyResolved: targetFamilyProgress.resolved,
    familyTotal: targetFamilyProgress.total,
  });
  const foregroundReadyPathC = restoredAuthorityRebuild.eligible;
  const foregroundReady = foregroundReadyPathA || foregroundReadyPathB || foregroundReadyPathC;

  // ── Path C bridge seed — rebuild the bank from the restored authority ──
  // When Path C is eligible the current target is NOT in the prepared bank, and
  // the background scheduler skips the foreground target — so the verified
  // target must be written into the bank first, exactly like the existing
  // bridge seed. Same protection policy: a bank owned by the published
  // authority's design is never downgraded. No maths, no fingerprint change.
  useEffect(() => {
    if (!targetSweepArmed || !restoredAuthorityRebuild.eligible) return;
    const restoredContract = getCompletedBassContract(scopeId, versionId);
    if (!restoredContract
      || !isAuthoritativeBassContract(restoredContract)
      || !hasGraphPayload(restoredContract)
      || !bassContractMatchesRequestedP14(restoredContract, requested)) return;
    if (restoredContract?.job?.resultFingerprint !== cacheKey) return;
    if (restoredContract?.fingerprints?.baseDesign !== baseDesignFingerprint) return;
    const bankSnapshot = getTargetBankSnapshot(scopeId, versionId);
    const protectsPublishedAuthority = shouldProtectBankFromSeed({
      bankBaseDesignFingerprint: bankSnapshot?.baseDesignFingerprint || null,
      bankPreparedCount: bankSnapshot?.count || 0,
      baseDesignFingerprint,
      publishedAuthorityBaseDesignFingerprint: completedBassAuthority?.contract?.fingerprints?.baseDesign || null,
    });
    if (protectsPublishedAuthority) return;
    setTargetCacheEntry(scopeId, versionId, baseDesignFingerprint, targetKey, restoredContract, { immediate: true });
  }, [targetSweepArmed, restoredAuthorityRebuild.eligible, scopeId, versionId, cacheKey, targetKey, baseDesignFingerprint, completedBassAuthority]);

  // ── Background room-physics preparation ──────────────────────────────
  // On cold restore, rspRawCurve is empty because the authoritative
  // simulation only runs for a manual calculation request. The background
  // scheduler needs rspRawCurve to start (backgroundInputsReady gate), so
  // without preparation the scheduler never resumes and the target bank
  // stays partial (e.g. 2/8).
  //
  // This effect requests background room-physics preparation from the
  // authoritative hook when:
  //   - the foreground target is ready (restored/cached result is valid)
  //   - no manual calculation is in progress
  //   - no higher-priority work is active (drag, heavy action, stage2, recs)
  //   - the target bank is incomplete (missing targets exist)
  //   - the design is not in placement preview (physical move)
  //
  // The hook reuses the existing room-physics cache and worker path — no
  // second solver. The prepared rspRawCurve populates backgroundInputsReady
  // and the existing background scheduler auto-starts for missing targets.
  // One-render delay: backgroundPrepFingerprint is fed back to the hook on
  // the next render (same pattern as placementPreviewFp). The hook compares
  // it to its own fingerprints.geometry and runs the simulation if they match.
  useEffect(() => {
    const shouldPrep = targetSweepArmed
      && foregroundReady
      && !manualAnalysisRequest
      && !isDragging
      && !placementPreviewActive
      && !heavyActionRunning
      && !stage2Updating
      && !stage1Updating
      && !!geometryFingerprint
      && sources.length > 0
      && targetFamilyProgress.total > 0
      && targetFamilyProgress.resolved < targetFamilyProgress.total;

    if (!shouldPrep) {
      setBackgroundPrepFingerprint(null);
      return undefined;
    }

    // Preparing the cold-restored room transfer is useful but not part of the
    // interactive project-open path. Keep a full first-use window clear, then
    // require the shared user-interaction quiet period before asking the
    // authoritative hook to prepare room physics. Any click, key, wheel or
    // drag cancels and reschedules this timer.
    let cancelled = false;
    let timeoutId = null;
    const scheduleWhenQuiet = () => {
      if (cancelled) return;
      const quietAt = Math.max(
        backgroundPrepReadyAfterRef.current,
        getIdleResumeDeadline()
      );
      const waitMs = Math.max(0, quietAt - Date.now());
      if (waitMs > 0 || isUserInteracting()) {
        timeoutId = window.setTimeout(scheduleWhenQuiet, Math.max(40, waitMs + 20));
        return;
      }
      setBackgroundPrepFingerprint(geometryFingerprint);
    };

    // Only the timer consumes interaction time. Recheck the actual
    // deadline on wake instead of rendering the designer on every wheel tick.
    scheduleWhenQuiet();
    return () => {
      cancelled = true;
      if (timeoutId != null) window.clearTimeout(timeoutId);
    };
  }, [
    targetSweepArmed,
    foregroundReady,
    manualAnalysisRequest,
    isDragging,
    placementPreviewActive,
    heavyActionRunning,
    stage2Updating,
    stage1Updating,
    geometryFingerprint,
    sources.length,
    targetFamilyProgress.total,
    targetFamilyProgress.resolved,
  ]);

  // Publish one shared, non-acoustic lifecycle snapshot for the P14 selector
  // and Stage 2 gate. Counts come only from verified target-cache entries.
  // Timing evidence comes from completed real jobs; no countdown is invented.
  useEffect(() => {
    // FIX 1: "calculating" must mean real scheduler ownership. A partial
    // hydrated cache (e.g. 1/8) with no active scheduler work and no
    // foreground calculation must report "idle", not "calculating". Cache
    // incompleteness is not active calculation.
    const hydrationGated = !targetCacheHydrated || !baseDesignFingerprint || !bassAuthorityHydrationSettled;
    const basePatch = {
      baseDesignFingerprint,
      completed: targetFamilyProgress.resolved,
      total: targetFamilyProgress.total,
      completedDurationsMs: targetFamilyProgress.completedDurationsMs,
    };
    if (targetFamilyProgress.total > 0 && targetFamilyProgress.resolved >= targetFamilyProgress.total) {
      publishP14AnalysisProgress(scopeId, versionId, { ...basePatch, status: "complete", activeTargetKey: null, activeStartedAtMs: null });
      return;
    }
    if (hydrationGated) {
      publishP14AnalysisProgress(scopeId, versionId, { ...basePatch, status: "idle", activeTargetKey: null, activeStartedAtMs: null });
      return;
    }
    if ((lifecycle.status === "queued" || lifecycle.status === "calculating") && targetKey) {
      beginP14AnalysisJob(scopeId, versionId, { ...basePatch, targetKey });
      return;
    }
    // FIX 1: Fallthrough — partial cache with no foreground calculation.
    // Only preserve "calculating" if the scheduler genuinely owns a batch.
    // Preserve "retryable-partial" and "paused" statuses from the scheduler.
    // Otherwise publish "idle" — cache incompleteness is NOT active work.
    const scheduler = getP14TargetBackgroundScheduler();
    const currentProgress = getP14AnalysisProgress(scopeId, versionId);
    const currentStatus = currentProgress?.status;
    if (scheduler.hasActiveBatchWork()
      || currentStatus === "retryable-partial"
      || currentStatus === "paused") {
      // Scheduler owns the status or a terminal/paused status exists —
      // update counts only, preserve the scheduler's published status.
      publishP14AnalysisProgress(scopeId, versionId, basePatch);
    } else {
      publishP14AnalysisProgress(scopeId, versionId, { ...basePatch, status: "idle", activeTargetKey: null, activeStartedAtMs: null });
    }
  }, [scopeId, baseDesignFingerprint, targetKey, targetCacheHydrated, bassAuthorityHydrationSettled, targetFamilyProgress.resolved, targetFamilyProgress.total, targetDurationSignature, lifecycle.status]);

  // ── Live background worker-input readiness ──────────────────────────
  // Reflects the ACTUAL live payload needed by the background worker, NOT the
  // completed foreground authority. On cold restore, foregroundReadyPathA can
  // be true (restored authoritative Minimum L2) while the live rspRawCurve is
  // still []. Scheduling the background family with that premature designContext
  // sends rawCurve=[] to the worker, which correctly returns
  // generationStatus=invalid-inputs, missingInputs=["rawCurve"].
  // backgroundInputsReady gates scheduling until the live curve hydrates.
  const backgroundInputsReady = useMemo(
    () => isBackgroundInputsReady({ rspRawCurve, sources }),
    [rspRawCurve, sources],
  );
  const designContextRef = useRef(null);
  designContextRef.current = useMemo(() => ({
    payload, sources, usableLfHz: designEqSystemLimits?.usableLfHz,
    rspRawCurve, perSeatRawCurves,
    primarySeatIds: getScopedSeatIds(seatingPositions).primarySeatIds,
    fingerprints, fingerprintInputs,
  }), [payload, sources, designEqSystemLimits, rspRawCurve, perSeatRawCurves, seatingPositions, fingerprints, fingerprintInputs]);

  useEffect(() => {
    // FIX 2-5: Automatic P18 target preparation. The background P14 target
    // scheduler auto-starts when the foreground target is ready and missing
    // targets exist. It yields to higher-priority work (manual Calculate,
    // Improve Bass Response / Stage 2, recommendation) and resumes when
    // that work reaches a terminal state. Only missing targets run —
    // schedule() skips already-cached targets.
    const scheduler = getP14TargetBackgroundScheduler();

    // Explicit Retry request — bypass the retryable-partial guard.
    if (calcAllTargetsRequest?.requested && backgroundInputsReady && baseDesignFingerprint && scopeId !== "free") {
      setTargetSweepArmed(true);
      consumeCalculateAllTargetsRequest();
      scheduler.schedule({
        projectId: scopeId,
        versionId,
        baseDesignFingerprint,
        foregroundTargetKey: targetKey,
        allTargets,
        designContext: designContextRef.current,
      });
      return;
    }

    // Opening/restoring is read-only. Missing targets are prepared only after
    // an explicit calculation has armed this project/version.
    if (!targetSweepArmed) {
      if (scheduler.hasActiveBatchWork()) scheduler.cancel();
      return;
    }

    // Don't start during hydration or when inputs aren't ready.
    if (!foregroundReady || !backgroundInputsReady || !baseDesignFingerprint || scopeId === "free") {
      if (!scheduler.hasActiveBatchWork()) scheduler.cancel();
      return;
    }

    // Selection drives order: re-order a live same-design batch in place (no cancel).
    if (scheduler.hasActiveBatchWork() && scheduler.currentBaseDesignFingerprint === baseDesignFingerprint) scheduler.reprioritise(targetKey);
    // FIX 5: Higher-priority work gate: soft-pause the sweep while manual
    // Calculate, Stage 2 or recommendation work is active; resume afterwards.
    const higherPriorityActive = !!manualAnalysisRequest
      || heavyActionRunning
      || stage2Updating
      || stage1Updating;

    if (higherPriorityActive) {
      if (scheduler.hasActiveBatchWork() && !scheduler.foregroundCalculateInProgress) {
        scheduler.pauseForForegroundCalculate();
      }
      return;
    }

    // Resume after higher-priority work ends.
    if (scheduler.foregroundCalculateInProgress) {
      scheduler.resumeAfterForegroundCalculate();
      return;
    }

    // FIX 6: Don't auto-start if retryable-partial — user must press Retry.
    const currentProgress = getP14AnalysisProgress(scopeId, versionId);
    if (currentProgress?.status === "retryable-partial") {
      return;
    }

    // FIX 3/H: All targets prepared — no scheduler work needed.
    if (targetFamilyProgress.total > 0 && targetFamilyProgress.resolved >= targetFamilyProgress.total) {
      if (scheduler.hasActiveBatchWork()) scheduler.cancel();
      return;
    }

    // FIX 2: Missing targets exist — auto-start the scheduler if not already
    // running for this fingerprint. schedule() skips cached targets, so only
    // missing targets run.
    if (scheduler.hasActiveBatchWork() && scheduler.currentBaseDesignFingerprint === baseDesignFingerprint) {
      return;
    }

    scheduler.schedule({
      projectId: scopeId,
      versionId,
      baseDesignFingerprint,
      foregroundTargetKey: targetKey,
      allTargets,
      designContext: designContextRef.current,
    });
  }, [scopeId, versionId, baseDesignFingerprint, targetKey, targetSweepArmed, foregroundReady, backgroundInputsReady, manualAnalysisRequest, heavyActionRunning, stage1Updating, stage2Updating, targetFamilyProgress.resolved, targetFamilyProgress.total, calcAllTargetsRequest, allTargets]);

  // ── Automatic calculation of the selected target (foreground priority) ──
  // At most one calculation per base fingerprint + target; a target the
  // scheduler is already calculating is reused, never duplicated.
  // Stage B: the automatic-calculation effect lives in useAutomaticBassCalculation
  // (same onCalculate entry, once per target + base design).
  // ADI Stage C: reuse a prepared alternative for exactly this design, and work
  // ahead on other products/objectives while everything else is idle.
  const { preparedAlternative, equivalentInFlight } = useAlternativeProductPreparation({
    preparedProductSelection,
    scopeId, versionId, baseDesignFingerprint, targetKey, cacheKey, requested, cachedContract,
    isProjectHydrationReady, targetCacheHydrated, manualAnalysisRequest, targetSweepArmed, foregroundReady,
    backgroundInputsReady, targetFamilyProgress, allTargets, designContextRef, authoritative,
    subItems: [...frontSubsLive, ...rearSubsLive],
    holdWork: !!manualAnalysisRequest || calculationInProgress || isDragging || heavyActionRunning
      || stage2Updating || stage1Updating || placementPreviewActive || !!restoreLock,
  });
  // Restored + outdated = checked against THIS design and no saved result matched.
  const restoredOutdated = useRestoredOutdatedVerdict(scopeId, versionId, cacheKey);
  const restorationUnavailable=useBassReadState(scopeId,versionId)==="unavailable";
  const { designChangedThisSession, assessmentStalled } = useAutomaticBassCalculation({
    scopeId, versionId, targetSweepArmed, isProjectHydrationReady, targetKey, canCalculate,
    manualAnalysisRequest, calculationInProgress, cachedContract: cachedContract || (preparedAlternative?.contract?.job?.resultFingerprint === cacheKey ? preparedAlternative?.contract : null), completedContractMatches,
    hasPublishedContract, publishedBaseDesign, baseDesignFingerprint, cacheKey,
    targetFamilyProgress, onCalculate, isDragging, heavyActionRunning, stage2Updating, equivalentInFlight,
    targetCacheHydrated, restoredOutdated, restorationUnavailable, productEdit, stage2Owner,
    selectionBlocked: !!restoreLock || !identityInputsReady,
  });

  // #1: While the project record is still hydrating, do not present a
  // transitional completed contract as the effective contract — P14 target
  // identity may still be in pre-hydration/default/transitional state.
  // Show cached contract on BOTH manual calculate (manualRequestMatchesCurrent)
  // AND P14 target switch (!manualAnalysisRequest). This gives the UI the
  // cached contract on the FIRST render after a target switch — before the
  // publish effect has promoted it to the live authority store.
  const visibleCachedContract = (manualRequestMatchesCurrent || !manualAnalysisRequest) ? cachedContract : null;
  // ── Published Engineering Contract lifecycle ──────────────────────────
  // The graph must obey the SAME lifecycle as RP22, ADI, and Design Rating:
  // it must never leave the Published Engineering Contract while it remains
  // the published authority. The live `contract` from useBassAnalysisContract
  // is always a non-null object (even during calculation), so the previous
  // `|| contract ||` fallback prevented the published `completedContract`
  // from ever being selected. This left the graph as the only consumer that
  // abandoned the published contract during UPDATE/CANCEL/REFRESH/REOPEN.
  //
  // Priority: visibleCachedContract (P14 cache hit) → authoritative live
  // contract (fresh calculation complete) → published contract (previous
  // result, remains visible during UPDATE) → non-authoritative live contract
  // (final fallback for lifecycle status only).
  const authoritativeLiveContract = isAuthoritativeBassContract(contract) ? contract : null;
  // FIX 2: Only allow authoritativeLiveContract to win when it belongs to the
  // current active calculation/request. When no calculation is in progress
  // (e.g. after a Restore Previous Design), prefer the completed/restored
  // contract over a stale live contract. This prevents the graph and P19
  // from showing the moved design while the status says "Performance is current".
  const liveContractEligible = (manualRequestMatchesCurrent || calculationInProgress)
    ? authoritativeLiveContract
    : null;
  const effectiveContract = isProjectHydrationReady
    ? (visibleCachedContract || liveContractEligible || (hasPublishedContract ? completedContract : null) || contract)
    : null;
  // Restoration status: when the published contract is the effective contract
  // (no cached/live authoritative contract), show COMPLETE if the published
  // contract is current (fingerprint matches), or UPDATING if the design
  // changed (fingerprint mismatch). The published result remains visible in
  // both cases — only the status reflects whether recalculation is needed.
  const showingPublishedContract = isProjectHydrationReady
    && !!effectiveContract
    && !visibleCachedContract
    && !liveContractEligible
    && hasPublishedContract;
  const effectiveDetailedStatus = showingPublishedContract
    ? (publishedContractIsStale ? "UPDATING" : "COMPLETE")
    : detailedStatus;
  // ── Stage 3: Finished graph restore from published contract ──────────
  // Restoration: the finished graph is restored from the published contract's
  // graphPayload whenever no live optimisation result exists. No live
  // fingerprint comparison — the published contract is the engineering truth
  // and may be displayed regardless of whether the design has changed. The
  // live fingerprint determines recalculation, not graph restoration.
  const cachedGraphOptimisationResult = useMemo(() => {
    if (!isProjectHydrationReady || !effectiveContract || !isAuthoritativeBassContract(effectiveContract) || !hasGraphPayload(effectiveContract)) return null;
    return buildFinishedGraphOptimisationResult(effectiveContract);
  }, [isProjectHydrationReady, effectiveContract]);
  // The published contract is the engineering truth. Prefer its finished graph
  // payload over any leftover live optimiser object; the latter may belong to a
  // previously selected target and must not suppress the current published graph.
  const effectiveOptimisationResult = cachedGraphOptimisationResult || optimisationResult;
  // PASS 1: User-facing phase states. Replaces the single ambiguous
  // long-running message with a small number of useful phases:
  //   "Preparing bass response…"  — authoritative simulation running
  //   "Optimising bass performance…" — optimiser worker running
  //   "Finalising results…" — publication/fingerprint validation
  // No worker names, calculation counts, frequency samples, or implementation
  // detail. The designer remains interactive throughout.
  const calculationPhase = !calculationInProgress ? null
    : dispatchedManualRequestRef.current !== manualAnalysisRequest.id
      ? "preparing"   // Authoritative simulation in flight
      : lifecycle.status === "queued" || lifecycle.status === "calculating"
        ? "optimising" // Optimiser worker in flight
        : "finalising"; // Publication / fingerprint validation
  const calculationPhaseLabel = calculationPhase === "preparing"
    ? BASS_LIFECYCLE_COPY[BASS_LIFECYCLE_STATE.PREPARING]
    : calculationPhase === "optimising"
      ? BASS_LIFECYCLE_COPY[BASS_LIFECYCLE_STATE.SEARCHING]
      : calculationPhase === "finalising"
        ? BASS_LIFECYCLE_COPY[BASS_LIFECYCLE_STATE.VALIDATING]
        : null;

  // PASS 1: When calculation is no longer in progress, mark the timing trace
  // as complete and clear the trace ref. This fires on every terminal path:
  // complete, error, cancelled, stale, or timeout.
  useEffect(() => {
    if (!manualAnalysisRequest && timingTraceRef.current) {
      if (timingTraceRef.current.trace.calculatingClearedMs === null) {
        timingTraceRef.current.mark("calculatingClearedMs");
        timingTraceRef.current.finish();
      }
      timingTraceRef.current = null;
    }
  }, [manualAnalysisRequest]);
  const hasCurrentResult = hasCurrentBassResult(completedBassAuthority, cacheKey);
  const hasPublishedCurrentDesign = completedBassAuthority?.authorityStatus === BASS_AUTHORITY_STATUS.AUTHORITATIVE
    && completedBassAuthority?.contract?.job?.resultFingerprint === cacheKey;
  // One scalar transition per outcome, in the existing in-memory diagnostic record.
  useEffect(() => {
    if (!isProjectHydrationReady || !cacheKey || !versionId || !scopeId) return;
    const outcome = restorationUnavailable ? "read-unavailable" : hasPublishedCurrentDesign ? "matched"
      : calculationInProgress ? "assessing" : assessmentStalled ? "recovery-available"
      : restoredOutdated ? "reassessment-required" : null;
    if (outcome) publishBassReconciliationStatus(scopeId, versionId, {
      recoveryOutcome: outcome, recoveryIdentity: cacheKey, recoveryObservedAt: Date.now(),
      recoveryPublishedBass: engineeringPublication?.bassFingerprint || null,
    });
  }, [scopeId, versionId, cacheKey, isProjectHydrationReady, hasPublishedCurrentDesign,
    restorationUnavailable, calculationInProgress, assessmentStalled, restoredOutdated, engineeringPublication?.bassFingerprint]);
  // Stage B: arm the existing P14 sweep once the selected result is current.
  useAutomaticSweepArming({
    scopeId, versionId, baseDesignFingerprint, canCalculate, hasPublishedCurrentDesign,
    manualAnalysisRequest, calculationInProgress, targetSweepArmed, setTargetSweepArmed,
    isDragging, designChangedThisSession,
  });

  // FIX 3: Explicit success terminal — clear the manual request only after
  // the completed contract becomes the current authoritative result and the
  // calculation is no longer in progress. Do not derive "finished" merely
  // because the optimiser became ready.
  useEffect(() => {
    if (!manualAnalysisRequest || !manualRequestMatchesCurrent) return;
    if (hasPublishedCurrentDesign && !calculationInProgress) {
      if (timingTraceRef.current && timingTraceRef.current.trace.publicationAcceptedMs === null) {
        timingTraceRef.current.mark("publicationAcceptedMs");
      }
      setLastTerminalOutcome({ outcome: "success", fingerprint: cacheKey });
      setManualAnalysisRequest(null);
    }
  }, [manualAnalysisRequest, manualRequestMatchesCurrent, hasPublishedCurrentDesign, calculationInProgress, cacheKey]);

  // FIX 5: After the foreground manual Calculate completes (manualAnalysisRequest
  // cleared), resume the background P14 sweep if it was paused for the manual
  // calculation. The background scheduler's queue and remaining targets were
  // preserved by pauseForForegroundCalculate() — this restarts the sweep from
  // the missing targets without recalculating verified ones.
  useEffect(() => {
    if (manualAnalysisRequest) return;
    const scheduler = getP14TargetBackgroundScheduler();
    if (scheduler.foregroundCalculateInProgress) {
      scheduler.resumeAfterForegroundCalculate();
    }
  }, [manualAnalysisRequest]);

  // FIX 2: Explicit terminal calculation outcome. Distinguishes success,
  // error, timeout, cancelled, stale, and rejected — never implies success
  // merely because the button returned to idle.
  // When a valid cached contract exists for the current target (P14 target
  // switch with no manual request), the outcome is "success" immediately —
  // do not wait for the publish effect to promote the cached contract to the
  // live authority store. This prevents a transient "stale" / "idle" flash
  // when switching to a prepared target.
  // FIX 2: restoringActive is computed BEFORE calculationOutcome so the
  // status source (not only the displayed lifecycle) reflects the restore
  // transaction. When restoringActive is true, calculationOutcome must not
  // resolve to "success" — any component reading calculationOutcome sees
  // "restoring" until restorePreviousDesign completes and all authorities
  // are coherent.
  const restoringActive = useIsRestoring(scopeId, versionId);
  const hasValidCachedContractForOutcome = !calculationInProgress
    && !!cachedContract
    && !manualAnalysisRequest
    && bassContractMatchesRequestedP14(cachedContract, requested)
    && cachedContract?.job?.resultFingerprint === cacheKey
    && (isAuthoritativeBassContract(cachedContract) || isValidLimitedP14Contract(cachedContract));
  const calculationOutcome = calculationInProgress
    ? calculationPhase  // "preparing" | "optimising" | "finalising"
    : (restoringActive ? "restoring"
      : (hasValidCachedContractForOutcome ? "success"
        : (completedBassAuthority?.authorityStatus === "STALE" ? "stale"
          : (lastTerminalOutcome?.outcome
            || (completedBassAuthority?.authorityStatus === "AUTHORITATIVE" ? "success"
              : completedBassAuthority?.authorityStatus === "LIMITED" ? "success"
              : completedBassAuthority?.authorityStatus === "ERROR" ? "error"
              : completedBassAuthority?.authorityStatus === "NOT_VERIFIED" ? "rejected"
              : "idle")))));
  // Unified lifecycle state — the single lifecycle consumed by all visible
  // Bass surfaces. Maps the existing split-state model into one canonical
  // state with plain-language copy.
  // Workflow status from optimiseWorkflowStore — feeds the PUBLISHING state
  // into the unified lifecycle so bassCalculationLifecycle owns it.
  const workflowStatus = useOptimiseWorkflowState(scopeId, versionId)?.status || "idle";
  const bassLifecycleStateRaw = resolveBassLifecycleState({
    calculationInProgress,
    calculationPhase,
    calculationOutcome,
    authorityStatus: completedBassAuthority?.authorityStatus,
    workflowStatus,
  });
  // FIX 3: Coherence check — the visible graph/result authority must agree
  // with the completed authority before showing "Performance is current".
  // If effectiveContract's fingerprint differs from completedBassAuthority's
  // contract fingerprint, the graph is showing a different design than the
  // authority — show "Restoring previous design" instead of "Performance is current".
  const effectiveContractFp = effectiveContract?.job?.resultFingerprint || null;
  const completedContractFp = completedBassAuthority?.contract?.job?.resultFingerprint || null;
  const authoritiesCoherent = !effectiveContractFp || !completedContractFp
    || effectiveContractFp === completedContractFp;
  // FIX 3: Shared restoring flag — RestorePreviousDesignBar sets this via
  // restoreStateStore so the lifecycle suppresses "Performance is current"
  // for the entire restore transaction, even if the authorities briefly
  // appear coherent mid-restore (e.g. after physical commit but before the
  // cached contract is promoted).
  // Bank identity gate: a bank belonging to another physical design must never
  // allow COMPLETE ("Performance is current"). Only the false COMPLETE is
  // replaced (with the existing needs-recalculation state); active calculation
  // states and genuine failures stay truthful.
  const bassLifecycleState = restoringActive
    ? BASS_LIFECYCLE_STATE.RESTORING
    : resolveLifecycleWithBankIdentity(bassLifecycleStateRaw, bankIdentityCoherence);

  // FIX 4 — current-status identity diagnostic. One concise line, emitted only
  // when the decision inputs change. Temporary; removable.
  const statusAuthorityDiagRef = useRef(null);
  useEffect(() => {
    const signature = JSON.stringify({
      physicalBaseDesign: baseDesignFingerprint || null,
      authorityBaseDesign: completedBassAuthority?.contract?.fingerprints?.baseDesign || null,
      bankBaseDesign: targetBankIdentity.baseDesignFingerprint || null,
      bankPreparedCount: targetBankIdentity.count || 0,
      familyProgress: `${targetFamilyProgress.resolved}/${targetFamilyProgress.total}`,
      selectedTargetInBank: !!cachedContract,
      ownerScopeId: scopeId,
      ownerVersionId: versionId,
      bankCoherent: bankIdentityCoherence.coherent,
      coherenceReason: bankIdentityCoherence.reason,
      rebuiltFromRestoredAuthority: restoredAuthorityRebuild.eligible,
      lifecycleState: bassLifecycleState,
    });
    if (statusAuthorityDiagRef.current === signature) return;
    statusAuthorityDiagRef.current = signature;
    safeConsole.log("bass-status-authority", signature);
  }, [baseDesignFingerprint, completedBassAuthority, targetBankIdentity.baseDesignFingerprint, targetBankIdentity.count, targetFamilyProgress.resolved, targetFamilyProgress.total, cachedContract, scopeId, versionId, bankIdentityCoherence.coherent, bankIdentityCoherence.reason, restoredAuthorityRebuild.eligible, bassLifecycleState]);

  // FIX 2 — The restoring state is released by the restore transaction owner
  // (RestorePreviousDesignBar.handleRestore) the moment restorePreviousDesign
  // returns, whatever its outcome: cache-miss, unprovable/empty bank, promotion
  // failure or physical failure. Restoring therefore ALWAYS has a terminal exit
  // and can never outlive the transaction it represents. The lifecycle then
  // reports Current (authority + bank + physical coherent) or the actionable
  // "needs update / preparing target results" state from the restore bar.
  // The bank-identity gate keeps the lifecycle off "Performance is current"
  // while the prepared family does not belong to the restored design, and
  // Path C (restoredAuthorityRebuild) lets the existing bridge seed +
  // background scheduler rebuild the bank without a manual Update.
  const terminalMessage = coldReloadRecovered && !calculationInProgress
    ? BASS_COLD_RELOAD_RECOVERY_COPY
    : bassLifecycleState === BASS_LIFECYCLE_STATE.TIMED_OUT
      ? BASS_LIFECYCLE_COPY[BASS_LIFECYCLE_STATE.TIMED_OUT]
      : bassLifecycleState === BASS_LIFECYCLE_STATE.FAILED
        ? (lastTerminalOutcome?.message || BASS_LIFECYCLE_COPY[BASS_LIFECYCLE_STATE.FAILED])
        : bassLifecycleState === BASS_LIFECYCLE_STATE.CANCELLED
          ? BASS_LIFECYCLE_COPY[BASS_LIFECYCLE_STATE.CANCELLED]
          : bassLifecycleState === BASS_LIFECYCLE_STATE.STALE_NEEDS_RECALCULATION
            ? BASS_LIFECYCLE_COPY[BASS_LIFECYCLE_STATE.STALE_NEEDS_RECALCULATION]
            : null;

  // Single P19 seat authority instance for every Room Designer consumer.
  const p19SeatAuthority = useMemo(() => {
    const { primarySeatIds, secondarySeatIds } = getScopedSeatIds(seatingPositions);
    return summariseAuthoritativeP19Seats({
      authoritativeSeatResults: completedBassAuthority?.contract?.bassResult?.seatResults?.P19 || [],
      primarySeatIds,
      secondarySeatIds,
      seatingPositions,
    });
  }, [completedBassAuthority?.contract?.bassResult?.seatResults?.P19, seatingPositions]);

  // Keep the last valid preview curve visible while another calculation is
  // running. The hook retains the last accepted result in `result` across a
  // "calculating" status, so the green curve stays on the graph instead of
  // disappearing when a newer geometry triggers a recompute. `roomPreviewUpdating`
  // signals that the visible curve is for a previous geometry snapshot and a
  // newer one is in flight — the graph shows a subtle updating indication
  // rather than removing or obscuring the curve.
  // The plotted response corresponds to the selected listener position (RSP or
  // focused seat) via resolvePreviewCurve; when seats move but the RSP stays
  // fixed, the RSP curve is unchanged, so retaining it creates no false
  // expectation of an RSP response change.
  const roomPreviewResult = roomPreviewActive && normalizedLive.result
    ? normalizedLive.result
    : null;
  const roomPreviewUpdating = roomPreviewActive && normalizedLive.isUpdating === true;
  const placementPreviewResult = roomPreviewResult;
  // ── Presentation-only display authority overlay ──────────────────────
  // On a cached P14 target switch, visibleCachedContract (and thus
  // effectiveContract / the graph) updates synchronously, but
  // completedBassAuthority.contract is updated asynchronously by the publish
  // effect (publishCachedCompactBassContract). On the first render after the
  // switch, completedBassAuthority can still hold the PREVIOUS target's
  // contract, so the result strip (BassPerformanceStrip / BassHeadlinePills)
  // lags behind the graph by one render. This overlay promotes the cached
  // contract to the display authority used by live UI consumers so the result
  // strip and graph update together. The persisted authority store is NOT
  // changed — publishCachedCompactBassContract still runs in the effect and
  // updates completedBassAuthority normally; reports / Design Rating read the
  // persisted store, not this overlay.
  // ── Capture eligibility from valid cached contract ──────────────────
  // A valid cached authoritative contract for the current physical design
  // proves the current design is checkpoint-capturable, even when the raw
  // completedBassAuthority is STALE or transiently non-authoritative (e.g.
  // cold open from a previous session). This is a UI/capture overlay only —
  // it does not write to DB or change the persisted authority store.
  const cachedContractCaptureEligible = !!visibleCachedContract
    && isAuthoritativeBassContract(visibleCachedContract)
    && visibleCachedContract.job?.resultFingerprint === cacheKey
    && visibleCachedContract.fingerprints?.baseDesign === baseDesignFingerprint
    && !calculationInProgress
    && !manualAnalysisRequest
    && !placementPreviewActive;
  const captureEligible = cachedContractCaptureEligible || !!completedBassAuthority?.authoritative;
  // TEMP DIAG (CAPTURE-DIAG) — diagnostic only, no logic change. Remove after diagnosis.
  const captureEligibilityDebug = buildCaptureEligibilityDebug({
    visibleCachedContract, cacheKey, baseDesignFingerprint, calculationInProgress, manualAnalysisRequest,
    placementPreviewActive, publishedContractIsStale, publishedBaseDesign, completedBassAuthority,
    cachedContractCaptureEligible, captureEligible,
  });
  // When capture eligibility is proven by the cached contract, supply the
  // matching contract and fingerprint so captureBeforeApply has a valid
  // resultFingerprint to checkpoint against — even if the raw authority is
  // STALE and did not trigger the P14 target-switch overlay above.
  const captureOverlay = cachedContractCaptureEligible
    ? {
        contract: visibleCachedContract,
        currentFingerprint: visibleCachedContract.job?.resultFingerprint || null,
      }
    : {};
  // The verified electronics have their own acknowledged save before the
  // final plan finishes. Only expose their matching values, never change
  // the workflow, publication state or report authority.
  const verifiedPrediction = workflowStatus === "recalculating"
    && !calculationInProgress && !placementPreviewActive && !restoringActive
    && bankIdentityCoherence.coherent && effectiveContractFp === cacheKey
    && canDisplayVerifiedTuning(completedBassAuthority, cacheKey, appState?.splConfig?.bassAdiReceipt,
      scopeId, versionId, getLatestOptimiserRun(scopeId, versionId)?.runId);
  // Optimisation must not blank the already calculated, installed-system
  // result. This is the existing design, never an unconfirmed candidate.
  const showInstalled = workflowStatus === "optimising" && !calculationInProgress
    && !placementPreviewActive && !restoringActive && bankIdentityCoherence.coherent
    && effectiveContractFp === cacheKey && completedContractMatches && hasCurrentResult
    && completedBassAuthority.currentFingerprint === cacheKey;
  const effectiveBassAuthority = (visibleCachedContract
    && isAuthoritativeBassContract(visibleCachedContract)
    && (!completedBassAuthority?.contract
      || completedBassAuthority.contract.job?.resultFingerprint !== visibleCachedContract.job?.resultFingerprint))
    ? {
        ...completedBassAuthority,
        contract: visibleCachedContract,
        status: "complete",
        authorityStatus: BASS_AUTHORITY_STATUS.AUTHORITATIVE,
        currentFingerprint: visibleCachedContract.job?.resultFingerprint || null,
        authoritative: true,
        structurallyComplete: true,
        exportable: true,
        captureEligible,
        captureEligibilityDebug,
      }
    : {
        ...completedBassAuthority,
        ...captureOverlay,
        verifiedPrediction, showInstalled,
        captureEligible,
        captureEligibilityDebug,
      };
  // Assessment on opening an installed design grants no permission to tune it.
  const opened = getProjectHydration();
  const assessmentOnly = !designChangedThisSession && opened.projectId === scopeId
    && opened.identity?.activeVersionId === versionId
    && (opened.identity?.installedBassOnOpen === true || manualAnalysisRequest?.assessmentOnly === true);
  const value = scopeRef.current.replace({ scopeId, versionId, assessmentOnly, baseDesignFingerprint, targetKey, engineeringPublication, contract: effectiveContract, lifecycle, selectedPriorityMode, optimisationResult: effectiveOptimisationResult, fingerprint: calibrationFingerprint, cacheKey, payload, inputsValid, detailedStatus: effectiveDetailedStatus, detailedError: lifecycle.errorMessage, onPriorityChange: null, onCalculate, onRetry, onCancel, onClearTerminal, canCalculate, assessmentStalled, calculationInProgress, editingBlocked: getSaveMode(scopeId, editingControl) === "blocked", calculationPhaseLabel, calculationOutcome, bassLifecycleState, terminalMessage, hasCurrentResult, authoritative: sharedAuthoritative, completedBassAuthority: effectiveBassAuthority, seatingPositions, p19SeatAuthority, p14FamilyProgress: targetFamilyProgress, bankIdentityCoherent: bankIdentityCoherence.coherent, bankBaseDesignFingerprint: targetBankIdentity.baseDesignFingerprint, placementPreviewActive, placementPreviewResult, roomPreviewActive, roomPreviewExclusive, roomPreviewResult, roomPreviewUpdating, onRoomPreviewSelection });
  return <BassResultsProvider value={value}>{children}</BassResultsProvider>;
}