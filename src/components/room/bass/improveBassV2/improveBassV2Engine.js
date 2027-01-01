import { beginForegroundSearch } from "../foregroundSearchPriority.js";
import { buildStage2Sources } from '../stage2/stage2CanonicalEvaluation.js';
import { electronicContext, stable } from "../optimiseWorkflow/electronicApplication.js";
import { validateConfirmedCandidate, validatePublishedBaseline, effectiveConfigurationKey, validateCandidateForRun } from "./confirmedCandidateValidity.js";
import { currentPlacementFailure, findCurrentRawTransfer } from "./currentPlacementEvidence.js";
import { deriveCentreZ } from "@/components/utils/subwooferInstanceMigration";
import { extractAuthorityForComparison } from "./currentAuthorityComparison.js";
import { selectConfirmedRecommendations } from "./confirmedRecommendationSelection.js";
import { bindTuningToSourceIds } from "./improveBassV2ApplyCalibration.js";
import { buildAuthoritativeAutoAlignDelays } from "../useAuthoritativeBassResponse.js";
// improveBassV2Engine.js
// Core V2 Improve Bass Response engine.
//
// Workflow:
//   1. Snapshot current design (ALL instances + ACTIVE optimisation subset)
//   2. Check if existing production authority is non-stale → reuse as Current control
//   3. Gather placement candidates (Stage 2 finalists only — Current excluded)
//   4. Compute raw transfers per candidate (worker — modal simulation)
//   5. Search delay + polarity + trim per CHALLENGER candidate (main thread)
//   6. Promote up to five challengers (existing three + two seat-informed)
//   7. Canonical confirmation on promoted challengers (worker — EQ, P14/P18/P19/P20)
//   8. If no valid authority existed, confirm Current with INSTALLED tuning (no search)
//   9. Primary-seat protection (reject candidates that damage primary seats)
//   10. Winner selection or "No verified material automatic improvement found."
//
// BLOCKER 2: Current is a FIXED CONTROL. It NEVER enters the delay/polarity/trim
// search. If a valid non-stale authority exists, it is reused as-is. If not,
// Current is canonically recalculated with the EXACT installed tuning.
//
// BLOCKER 4: Null/empty worker results resolve as NO_WINNER, never blank complete.
//
// BLOCKER 6: Snapshot retains ALL instances (including disabled) separately from
// the ACTIVE optimisation subset. Disabled instances are never destroyed.
//
// BLOCKER 7: Cancelled jobs can never publish, apply, or replace Current.

import { searchDelayOnly, searchPolarity, searchGainOnly, searchDelayPolarityTrim, resumWithTuning } from "../stage2/stage2TuningSearch.js";
import { selectAuthoritativeFinalist, hasPrimarySeatRegression, detectMutedSubs } from "../best-layout/authoritativeFinalistSelection.js";
import { fullTransferReuseCache } from "../stage2/stage2FullTransferReuse.js";
import { getCachedRawTransfersForFingerprint } from "../stage2/stage2RawTransferCache.js";
import { normaliseModelKey } from "../../../utils/modelKeyNormaliser.js";
import { computeV2DesignFingerprint, isCurrentAuthorityNonStale } from "./improveBassV2Fingerprint.js";
import { runInWorker, isFatalLifecycleError, V2RunTimeoutError } from "./improveBassV2WorkerLifecycle.js";
import { createConfirmationPool } from "./v2ConfirmationPool.js";
import { runBoundedConfirmations } from "./runBoundedConfirmations.js";
import { createConfirmationRunFn } from "./createConfirmationRunFn.js";
import { V2RuntimeMetrics } from "./improveBassV2RuntimeMetrics.js";
import { subscribeImproveBassV2, getImproveBassV2State } from "./improveBassV2Store.js";
import { isMaterialImprovement } from "./materialityGate.js";
import { getSpeakerModelMeta } from "@/components/models/speakers/registry";
import { setPositionSearchPhase, setPositionExhaustion, setStageVerdict } from "./improveBassV2Store.js";
import { runPositionScreenPhase, tagGlobalCandidates, checkPhaseMateriality, buildPositionOptimisationState } from "./improveBassV2Escalation.js";
import { classifyPlacementPracticality, describeTheoreticalCandidate, PLACEMENT_PRACTICALITY } from "../best-layout/practicalPlacementAuthority.js";
import { generateSeatingCandidates, describeSeatingChange } from "./seatingPositionSearch.js";
import { createSeatingProfiler } from "./seatingStageProfiler.js";
import { selectSeatingShortlist, selectSeatingWinner, SEATING_SHORTLIST_SIZE } from "./seatingShortlistPolicy.js";
import {
  readEscalationLevels,
  isPhysicalPlacementEligible,
  isSeatingEligible,
  physicalEligibilityReason,
  electronicsCompleted,
  isPhysicalRecommendationAcceptable,
  isPhysicalCandidate,
  filterPhysicalForSignificance,
} from "./nonIntrusiveHierarchyGate.js";

import { attachCurrentCanonicalValidation } from "./currentAuthorityValidation.js";
import {
  BASELINE_PARITY_COPY,
  BASELINE_PARITY_STATUS,
  buildPersistedBaselineParity,
  buildPublishedBaseline,
  resolveBaselineParity,
} from "../optimiserPlan/optimiserBaselineAuthority.js";
import { buildOptimisationDiagnosticsReport, logOptimisationDiagnosticsReport } from "./optimisationDiagnosticsReport.js";
import { runCombinedOptimisation, identifyBestPositionCandidate } from "./combinedOptimisationSearch.js";
import { runCoordinatedPhysicalSearch } from "./coordinatedPhysicalSearch.js";
import { allowsAutomaticPlacement, automaticPositionPhases, requiresLateralSymmetry } from './lateralPlacementPolicy.js';
import { eligibleCrossQuantityPlacements } from './eligibleCrossQuantityPlacements.js';
import { enrichCoordinatedDiagnosticsWithEvaluations } from "./coordinatedDiagnosticsEnrichment.js";
import { setCombinedResult } from "./improveBassV2Store.js";
import { computeProxyCandidateMetrics, promoteSeatInformedChallengers } from "./proxyCandidateMetrics.js";
import { selectCanonicalObjectives, explainFinalSelection, dedupeCandidates } from "./canonicalObjectiveSelection.js";
import { buildCandidateLedger, buildProxyIndex } from "./candidateLedger.js";
import {
  buildCandidateDesignContext,
  validationContextForCandidate,
} from "./candidateDesignContext.js";
import { createCrossQuantityAuditTrail } from "./crossQuantityAuditTrail.js";
import { V2_ENGINE_REVISION } from "./v2EngineRevision.js";
import { buildElectronicConfirmationLedger } from "./electronicConfirmationLedger.js";

const MAX_CHALLENGERS = 5;

// Bounded concurrency for INDEPENDENT canonical confirmations. The V2
// engine's search phases stay sequential on one worker; only confirmation
// batches (phase / delay / gain / position-escalation) run on a pool of this
// many workers. Conservative start — enough to prove parallelism helps.
const V2_CONFIRMATION_CONCURRENCY = 3;

// TODO: replace with measured production threshold after Room B/C browser
// runtime validation. 5 min is a deliberately generous provisional ceiling
// that should not interfere with normal browser measurements.
const V2_WHOLE_RUN_TIMEOUT_MS_PROVISIONAL = 300000;
const YIELD_DELAY_MS = 0;

// Proxy scoring band and metric names live in ./proxyCandidateMetrics.js.

// ---------------------------------------------------------------------------
// Snapshot (BLOCKER 6: ALL instances + ACTIVE optimisation subset)
// ---------------------------------------------------------------------------

/**
 * Snapshot the current design state.
 *
 * BLOCKER 6: Maintains ALL instances (including disabled) separately from the
 * ACTIVE optimisation subset. Disabled instances are preserved in allInstances
 * so Apply can restore them. Only enabled instances enter activeInstances for
 * acoustic optimisation.
 *
 * @returns {object} snapshot with allInstances, activeInstances, positions, tuning, etc.
 */
export function snapshotCurrentDesign({
  subwooferInstances,
  roomDims,
  selectedSubModel,
  currentAuthority,
  p14TargetBasis,
  p14TargetLevel,
  p14TargetDb,
  p18TargetBasis,
}) {
  const allInstances = Array.isArray(subwooferInstances) ? subwooferInstances : [];
  const activeInstances = allInstances.filter((s) => s.enabled !== false);

  const positions = activeInstances.map((inst) => ({
    x: Number(inst.position?.x) || 0,
    y: Number(inst.position?.y) || 0,
  }));
  const tuning = activeInstances.map((inst) => ({
    delayMs: Number(inst.delayMs) || 0,
    gainDb: Number(inst.gainDb) || 0,
    polarity: Number(inst.polarity) || 0,
    phaseControlDeg: Number(inst.phaseControlDeg ?? inst.phaseAdjust) || 0,
  }));
  const mutedInfo = detectMutedSubs(
    activeInstances.map((inst) => ({
      id: inst.id,
      tuning: { gainDb: Number(inst.gainDb) || 0 },
    })),
  );

  return {
    // BLOCKER 6: ALL instances (including disabled) — preserved for Apply
    allInstances: allInstances.map((inst) => ({
      id: inst.id,
      model: inst.model,
      enabled: inst.enabled !== false,
      position: {
        x: Number(inst.position?.x) || 0,
        y: Number(inst.position?.y) || 0,
        z: Number(inst.position?.z) || 0,
      },
      bottomHeightM: Number(inst.bottomHeightM) || 0,
      rotationDeg: Number(inst.rotationDeg) || 0,
      delayMs: Number(inst.delayMs) || 0,
      gainDb: Number(inst.gainDb) || 0,
      polarity: Number(inst.polarity) || 0,
      phaseControlDeg: Number(inst.phaseControlDeg ?? inst.phaseAdjust) || 0,
      positionSource: inst.positionSource || null,
      legacyGroup: inst.legacyGroup || null,
      symmetryLinkId: inst.symmetryLinkId || null,
    })),
    // ACTIVE optimisation subset — only enabled instances
    instanceIds: activeInstances.map((inst) => inst.id),
    models: activeInstances.map((inst) => normaliseModelKey(inst.model || selectedSubModel)),
    positions,
    rotation: activeInstances.map((inst) => Number(inst.rotationDeg) || 0),
    bottomHeightM: activeInstances.map((inst) => Number(inst.bottomHeightM) || 0),
    tuning,
    eqSignature: currentAuthority?.canonicalAuthorityReceipt?.filterBankSignature || null,
    currentP14: currentAuthority?.p14AchievedLevel
      || currentAuthority?.contract?.productAnalysis?.parameters?.p14?.achievedLevel
      || null,
    currentP18: currentAuthority?.p18AchievedLevel || null,
    currentP19: currentAuthority?.achievedP19Level || null,
    currentP20: currentAuthority?.achievedP20Level || null,
    perSeatP19: currentAuthority?.perSeatP19 || [],
    perSeatP20: currentAuthority?.perSeatP20 || [],
    p14TargetBasis,
    p14TargetLevel,
    p14TargetDb,
    p18TargetBasis,
    mutedInfo,
    fingerprint: currentAuthority?.canonicalAuthorityReceipt?.filterBankSignature || null,
  };
}

// ---------------------------------------------------------------------------
// Candidate gathering (BLOCKER 2: Current excluded from search candidates)
// ---------------------------------------------------------------------------

function buildCurrentFinalist(subwooferInstances, roomDims) {
  const W = Number(roomDims?.widthM) || 0;
  const L = Number(roomDims?.lengthM) || 0;
  if (W <= 0 || L <= 0) return null;

  const instances = (Array.isArray(subwooferInstances) ? subwooferInstances : [])
    .filter((s) => s.enabled !== false);
  if (!instances.length) return null;

  return {
    id: "current-design",
    familyId: "current",
    sources: instances.map((inst) => ({
      xNorm: (Number(inst.position?.x) || 0) / W,
      yNorm: (Number(inst.position?.y) || 0) / L,
      // Installed positions are ALREADY physical cabinet centres — they must
      // pass through Stage 2 unchanged, not be re-converted as wall references.
      coordinateSpace: "cabinet_centre",
      // Carry the installed source identity into the canonical evaluator.
      // Preview and Apply must use the same per-instance model and height.
      sourceId: inst.id,
      modelKey: inst.model,
      bottomHeightM: inst.bottomHeightM,
      orientation: inst.orientation,
    })),
  };
}

/**
 * Gather CHALLENGER candidates from Stage 2 finalists.
 * BLOCKER 2: Current is NOT included in the search candidates. It is handled
 * separately as a fixed control — either reused from existing authority or
 * canonically recalculated with installed tuning.
 */
export function gatherCandidates({
  projectId,
  versionId,
  subwooferInstances,
  roomDims,
  stage2Result,
  placementFingerprint,
  crossQuantityQuantities = [],
  selectedSubModel,
  subwooferBottomHeightM,
  frontOrientation,
  rearOrientation,
  seatingPositions,
  rspPosition,
  crossover,
  autoAlignEnabled,
}) {
  const candidates = [];
  const currentFinalist = buildCurrentFinalist(subwooferInstances, roomDims);
  const quantity = currentFinalist?.sources?.length;

  const stage2Finalists = extractStage2Finalists(stage2Result, quantity, roomDims);
  // FIX 1: Use the P14-independent placementFingerprint (stage2-place:v3:) for
  // raw-transfer cache retrieval — NOT the P14-dependent combined stage2
  // fingerprint. The cache is keyed by projectId::versionId::placementFingerprint;
  // omitting the (projectId, versionId) prefix produces a 100% cache miss even
  // when valid entries exist for this version.
  const cachedTransfers = placementFingerprint
    ? getCachedRawTransfersForFingerprint(projectId, versionId, placementFingerprint)
    : new Map();

  const groups = activeInstanceGroups(subwooferInstances);

  for (const finalist of stage2Finalists) {
    if (!allowsAutomaticPlacement(finalist.coordinates, roomDims, quantity) ||
        isSamePlacement(finalist, currentFinalist, roomDims)) continue;
    // PRACTICAL PLACEMENT CONSTRAINT: only positions a cinema installer would
    // build enter the default search pool — each subwoofer on its own front or
    // rear wall. Theoretical positions (mid-room, side-wall midpoints, the
    // four-wall midpoint arrangement, wall crossings) are never searched; they
    // are recorded as labelled options by collectExcludedTheoreticalCandidates.
    const practicality = classifyPlacementPracticality({
      coordinates: finalist.coordinates,
      roomDims,
      groups,
    });
    if (!practicality.practical) continue;
    // Moved subwoofers keep their own heights on Apply, so an earlier calculation
    // is reused only when it stood them at those heights.
    const installed = (subwooferInstances || []).filter((i) => i?.enabled !== false);
    const cached = cachedTransfers.get(finalist.id);
    const atInstalledHeights = cached?.sources?.every((source, i) =>
      Math.abs(Number(source.z) - deriveCentreZ(installed[i])) <= 1e-6);
    candidates.push({
      id: finalist.id,
      finalist,
      isCurrent: false,
      rawTransfer: atInstalledHeights ? cached : null,
      practicality: PLACEMENT_PRACTICALITY.PRACTICAL,
    });
  }

  // ── Cross-quantity candidates ────────────────────────────────────────
  // Physically valid Stage 2 finalists whose subwoofer quantity differs from
  // the installed design. Each carries its own design context so the V2
  // evaluation binds tuning and evidence to the candidate's own source
  // identities, never to the installed instances. The Stage 2 worker already
  // evaluates any source count; this is the identity layer that lets the
  // main-thread binding and validation work with a different quantity.
  for (const crossQty of crossQuantityQuantities) {
    if (!Number.isFinite(Number(crossQty)) || crossQty <= 0 || crossQty === quantity) continue;
    const bounded = eligibleCrossQuantityPlacements({ finalists: extractStage2Finalists(stage2Result, crossQty, roomDims),
      quantity: crossQty, roomDims, selectedSubModel, subwooferBottomHeightM, seatingPositions, rspPosition,
      frontOrientation, rearOrientation });
    for (const finalist of bounded) {
      const designContext = buildCandidateDesignContext({
        finalistId: finalist.id,
        quantity: crossQty,
        coordinates: finalist.coordinates,
        selectedSubModel,
        subwooferBottomHeightM,
        seatingPositions,
        rspPosition,
        crossover,
        autoAlignEnabled,
      });
      const cached = cachedTransfers.get(finalist.id);
      candidates.push({
        id: finalist.id,
        finalist,
        isCurrent: false,
        rawTransfer: requiresLateralSymmetry(crossQty) ? null : cached || null,
        practicality: PLACEMENT_PRACTICALITY.PRACTICAL,
        designContext,
      });
    }
  }

  return candidates;
}

/** Active instance groups, in the order the engine pairs positions. */
function activeInstanceGroups(subwooferInstances) {
  return (Array.isArray(subwooferInstances) ? subwooferInstances : [])
    .filter((instance) => instance?.enabled !== false)
    .map((instance) => instance?.legacyGroup || null);
}

/**
 * Stage 2 finalists that the default search REJECTS because they are not
 * practical placements. Retained for Engineer Details only, labelled with
 * THEORETICAL_PLACEMENT_LABEL — never searchable, never recommendable.
 */
export function collectExcludedTheoreticalCandidates({ subwooferInstances, roomDims, stage2Result }) {
  const currentFinalist = buildCurrentFinalist(subwooferInstances, roomDims);
  const quantity = currentFinalist?.sources?.length;
  const groups = activeInstanceGroups(subwooferInstances);
  const excluded = [];
  for (const finalist of extractStage2Finalists(stage2Result, quantity, roomDims)) {
    if (isSamePlacement(finalist, currentFinalist, roomDims)) continue;
    const verdict = classifyPlacementPracticality({
      coordinates: finalist.coordinates,
      roomDims,
      groups,
    });
    if (verdict.practical) continue;
    excluded.push({
      ...describeTheoreticalCandidate(finalist, verdict),
      source: "stage2-global",
    });
  }
  return excluded;
}

function extractStage2Finalists(stage2Result, quantity, roomDims) {
  if (!stage2Result) return [];
  const result = quantity === 1
    ? stage2Result.one_sub_result
    : quantity === 2
      ? stage2Result.two_sub_result
      : quantity === 3
        ? stage2Result.three_sub_result
        : quantity === 4
          ? stage2Result.four_sub_result
          : null;
  // FIX: Stage 2 publishes `evaluatedFinalists` (canonical confirmation results),
  // not `finalists`. Reading `finalists` produced zero global challengers reaching
  // final optimisation. Map evaluatedFinalists to the {id, sources} format that
  // gatherCandidates expects, reconstructing normalised sources from coordinates.
  if (!result?.evaluatedFinalists) return [];
  const W = Number(roomDims?.widthM) || 0;
  const L = Number(roomDims?.lengthM) || 0;
  const seen = new Set();
  const mapped = [];
  for (const f of result.evaluatedFinalists) {
    if (!f) continue;
    const id = f.finalistId || f.id;
    if (!id || seen.has(id)) continue;
    const coords = Array.isArray(f.coordinates) ? f.coordinates : null;
    if (!coords || coords.length !== quantity) continue;
    seen.add(id);
    // Re-evaluated Stage 2 finalists already carry RESOLVED cabinet centres
    // (the coordinates were produced by evaluateStage2Placement). They are
    // cabinet-centre coordinates, not wall references — tag them so Stage 2
    // uses them directly instead of re-applying a wall offset.
    const sources = (W > 0 && L > 0)
      ? coords.map((c) => ({ xNorm: Number(c.x) / W, yNorm: Number(c.y) / L, coordinateSpace: "cabinet_centre" }))
      : coords.map(() => ({ xNorm: 0, yNorm: 0, coordinateSpace: "cabinet_centre" }));
    mapped.push({ ...f, id, sources });
  }
  return mapped;
}

export function isSamePlacement(finalist, currentFinalist, roomDims) {
  if (!currentFinalist?.sources?.length || !finalist?.sources?.length) return false;
  if (finalist.sources.length !== currentFinalist.sources.length) return false;
  const W = Number(roomDims?.widthM) || 0;
  const L = Number(roomDims?.lengthM) || 0;
  const tolerance = 0.01;
  for (let i = 0; i < finalist.sources.length; i++) {
    const fx = finalist.sources[i].xNorm * W;
    const fy = finalist.sources[i].yNorm * L;
    const cx = currentFinalist.sources[i].xNorm * W;
    const cy = currentFinalist.sources[i].yNorm * L;
    if (Math.abs(fx - cx) > tolerance || Math.abs(fy - cy) > tolerance) return false;
  }
  return true;
}

// ---------------------------------------------------------------------------
// Worker helper
// ---------------------------------------------------------------------------

// runInWorker is imported from improveBassV2WorkerLifecycle.js — it provides
// cancellation, per-call watchdog, and single-settlement guarantee.

function yieldToUI() {
  return new Promise((resolve) => setTimeout(resolve, YIELD_DELAY_MS));
}

// ---------------------------------------------------------------------------
// Proxy search (delay + polarity + trim) — CHALLENGERS ONLY
// ---------------------------------------------------------------------------

function runProxySearch(candidate) {
  const rawTransfer = candidate.rawTransfer;
  if (!rawTransfer?.perSourcePerSeatComplexTransfers?.length) return null;

  const rspTransfers = rawTransfer.perSourcePerSeatComplexTransfers.filter((t) => t.seatId === "rsp");
  if (!rspTransfers.length) return null;

  const sources = rawTransfer.sources || [];
  const sourceCount = sources.length;
  if (sourceCount <= 1) {
    const tuning = [{ delayMs: 0, gainDb: 0, polarity: 0 }];
    // Keep the original single-source legacy ranking; new slots can still
    // compare actual seat-to-RSP differences without searching electronics.
    const { proxySeatDeviations } = computeProxyCandidateMetrics(rawTransfer, tuning, { includeSeatDeviations: true });
    return {
      tuning,
      delays: [0], gains: [0], polarities: [0], score: Infinity,
      proxySeatDeviations,
    };
  }

  // Polarity-first combined search: polarity → delay → trim → re-optimise delay.
  // This respects the actuator priority (polarity/phase first, then delay,
  // then gain) and produces a better-optimised proxy tuning than the old
  // sequential delay→polarity→gain approach.
  const searchResult = searchDelayPolarityTrim(rspTransfers, sources);
  const best = searchResult.finalists?.[0];
  if (!best?.tuning) return null;

  const tuning = best.tuning;
  const proxyMetrics = computeProxyCandidateMetrics(rawTransfer, tuning, { includeSeatDeviations: true });

  return {
    tuning, delays: best.delays, gains: best.gains, polarities: best.polarities,
    score: best.score ?? Infinity,
    alternatives: searchResult.finalists.slice(1),
    proxyRspRange: proxyMetrics.proxyRspRange,
    proxyWorstSeatRange: proxyMetrics.proxyWorstSeatRange,
    proxyAllSeatRange: proxyMetrics.proxyAllSeatRange,
    proxyBalancedRange: proxyMetrics.proxyBalancedRange,
    proxySeatDeviations: proxyMetrics.proxySeatDeviations,
  };
}

// Proxy metrics live in ./proxyCandidateMetrics.js under names that state what
// each one measures: RSP range, worst-seat range, all-seat range and balanced
// range. None of them is a P19/P20 grade.

// ---------------------------------------------------------------------------
// Promotion (CHALLENGERS ONLY — Current is never promoted/searched)
// ---------------------------------------------------------------------------

// Promotion lives in ./proxyCandidateMetrics.js — each objective is promoted by
// its OWN proxy metric (RSP range for P19, worst-seat range for P20).

// ---------------------------------------------------------------------------
// Winner selection with primary-seat protection
// ---------------------------------------------------------------------------

export function selectWinnerWithProtection(confirmedResults, snapshot, existingAuthority) {
  const current = existingAuthority || confirmedResults.find(r=>r.candidateKind === "current" || r.candidateId === "current");
  return selectConfirmedRecommendations(confirmedResults,snapshot,current);
}

// ---------------------------------------------------------------------------
// Stage 11B: Iterative position escalation is now in improveBassV2Escalation.js
// The engine calls runPositionScreenPhase per phase, with canonical
// confirmation and materiality testing between each phase.
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Main engine
// ---------------------------------------------------------------------------


/** Current records are manual unless explicitly marked as evaluated effective tuning. */
export function resolveInstalledEffectiveTuning(rawTransfer, instances, rspPosition) {
  const active = (instances || []).filter((inst) => inst.enabled !== false);
  if (active.length !== rawTransfer?.sources?.length) {
    throw new Error("Current source identities do not match captured transfers");
  }
  const live = rawTransfer.sources.map((source, i) => ({
    id: active[i].id,
    position: { x: source.x, y: source.y, z: source.z },
    delay: Number(active[i].delayMs) || 0,
    tuningSource: active[i].tuningSource,
  }));
  const auto = buildAuthoritativeAutoAlignDelays({
    enabled: true, rspPosition, frontSubsLive: live, rearSubsLive: [],
  });
  return live.map((source, i) => ({
    sourceId: source.id,
    delayMs: source.delay + (auto[source.id] || 0),
    gainDb: Number(active[i].gainDb) || 0,
    polarity: Number(active[i].polarity) < 0 || Number(active[i].polarity) === 180 ? -1 : 0,
    phaseControlDeg: Number(active[i].phaseControlDeg ?? active[i].phaseAdjust) || 0,
  }));
}

export async function runImproveBassV2(projectId, versionId, params, callbacks) {
  const { onProgress, isCancelled, onBestSoFar, getCurrentFingerprint } = callbacks;
  const {
    subwooferInstances, roomDims, seatingPositions, rspPosition,
    selectedSubModel, amplifierPowerPerSubW, subwooferBottomHeightM,
    frontOrientation, rearOrientation,
    p14TargetBasis, p14TargetLevel, p14TargetDb, p18TargetBasis,
    currentAuthority, currentCanonicalResult, currentSources, liveCacheKey, stage2Result, placementFingerprint,
    correctabilityAssessment, integrationContext,
    crossQuantityQuantities = [],
    rspMode = null,
    designatedRspSeatId = null,
  } = params;

  const worker = new Worker(new URL("./improveBassV2.worker.js", import.meta.url), { type: "module" });

  // ── Confirmation pool (parallel canonical confirmations) ─────────────
  // Created alongside the single worker but left UNINITIALISED until the
  // integration context is available. Each pool worker receives the same
  // integration context so any confirmation job can run on any pool worker.
  // The pool is only used for INDEPENDENT confirmation batches — search
  // phases stay on the single worker.
  let confirmationPool = null;

  // ── Run-owned AbortController (interruption mechanism) ──────────────────
  // The store remains the write authority for cancellation. The AbortController
  // is only the run-local interruption mechanism — it provides immediate worker
  // termination when the user cancels or the whole-run deadline expires.
  // Stale detection remains completely separate (isStale does NOT check signal).
  const controller = new AbortController();
  // ONE RUN IDENTITY: the id minted when the designer started this run, so every
  // timing recorded here reconciles with the Stage 2 wait, the plan save and the
  // publication as one run.
  const metrics = new V2RuntimeMetrics(projectId, { runId: params.runId || null, versionId });
  metrics.recordCounts({ roomSimulationCalls: 0, batchedReceiverEvaluations: 0 });
  worker.onRuntimeDiagnostics = counts => metrics.recordCounts(counts);
  // Run-scoped audit trail for cross-quantity candidates. Lightweight identity
  // and outcome receipts so a completed run can be diagnosed from retained
  // evidence. Not a result authority; no response arrays are retained.
  const crossQtyAudit = createCrossQuantityAuditTrail(params.runId || null);
  crossQtyAudit.recordScope(params.crossQuantityQuantities || []);
  // The wait BEFORE this engine began (acquiring or waiting for Stage 2). It is
  // measured by the orchestrator on the same run identity, so the interval
  // between the run's verdict and its evaluation figure is never unaccounted.
  if (Number.isFinite(Number(params.stage2WaitMs)) && Number(params.stage2WaitMs) >= 0) {
    metrics.addStage("stage2-wait", Number(params.stage2WaitMs));
  }

  // Subscribe to the V2 store for this project. When cancelRequested becomes
  // true, abort the controller immediately (synchronous — same call stack as
  // the user's click). Unsubscribe in finally.
  const storeListener = () => {
    const st = getImproveBassV2State(projectId, versionId);
    if (st?.cancelRequested === true && !controller.signal.aborted) {
      controller.abort();
    }
  };
  const unsubscribe = subscribeImproveBassV2(storeListener);

  // Whole-run elapsed timer. Uses the same AbortController as the interruption
  // mechanism, but with a distinct V2RunTimeoutError reason so the engine can
  // classify it as canonical error, not cancelled.
  // TODO: replace with measured production threshold after Room B/C browser
  // runtime validation.
  let wholeRunTimer = setTimeout(() => {
    if (!controller.signal.aborted) {
      controller.abort(new V2RunTimeoutError(
        `V2 whole-run exceeded ${V2_WHOLE_RUN_TIMEOUT_MS_PROVISIONAL}ms provisional limit`,
      ));
    }
  }, V2_WHOLE_RUN_TIMEOUT_MS_PROVISIONAL);

  const confirmedElectronicContext = electronicContext(params);
  const startFingerprint = computeV2DesignFingerprint({
    subwooferInstances, roomDims, seatingPositions, rspPosition,
    selectedSubModel, p14TargetBasis, p14TargetLevel, p14TargetDb,
    p18TargetBasis, amplifierPowerPerSubW, integrationContext,
  });

  function isStale() {
    if (!getCurrentFingerprint) return false;
    const current = getCurrentFingerprint();
    if (!current) return false;
    return current !== startFingerprint;
  }

  // Completed untuned acoustics only. Every consumer still runs its existing
  // proxy/tuning/promotion/canonical checks using this request's targets.
  const transferRunId = {};
  // Cross-quantity candidates carry their own source identities, geometry and
  // per-source model/height/orientation in a candidate-owned design context.
  // The installed subwoofer instances MUST NOT be used to fill source
  // identities for a different-quantity candidate: that would assign installed
  // IDs to the first sources and leave the rest null, breaking the
  // candidate-owned authority the confirmation and audit trail rely on. The
  // worker's source builder (buildStage2Sources) does not propagate sourceId
  // today, so this is the identity authority layer, not an acoustic change.
  async function prepareFullTransfer(finalist, candidateId, consumer, candidateDesignContext = null) {
    const activeInstances = (subwooferInstances || []).filter((instance) => instance.enabled !== false);
    const contextSourceIds = candidateDesignContext?.sourceIds || null;
    const contextInstances = candidateDesignContext?.instances || null;
    const isCrossQuantity = candidateDesignContext?.isCrossQuantity === true;
    const authoritativeFinalist = {
      ...finalist,
      sources: (finalist?.sources || []).map((source, index) => {
        if (isCrossQuantity && contextSourceIds && contextInstances) {
          // Candidate-owned identity authority for a cross-quantity candidate.
          const ctxInst = contextInstances[index] || null;
          return {
            ...source,
            sourceId: contextSourceIds[index] || null,
            modelKey: ctxInst?.model || source.modelKey || selectedSubModel,
            bottomHeightM: Number.isFinite(Number(source.bottomHeightM))
              ? Number(source.bottomHeightM)
              : Number.isFinite(Number(ctxInst?.bottomHeightM))
                ? Number(ctxInst.bottomHeightM)
                : subwooferBottomHeightM,
            orientation: source.orientation || ctxInst?.orientation || null,
          };
        }
        // Same-quantity: installed instances supply identity (existing behaviour).
        const instance = activeInstances[index] || null;
        return {
          ...source,
          sourceId: source.sourceId || instance?.id || null,
          modelKey: source.modelKey || instance?.model || selectedSubModel,
          bottomHeightM: Number.isFinite(Number(source.bottomHeightM))
            ? Number(source.bottomHeightM)
            : Number.isFinite(Number(instance?.bottomHeightM))
              ? Number(instance.bottomHeightM)
              : subwooferBottomHeightM,
          orientation: source.orientation || instance?.orientation || null,
        };
      }),
    };
    // Identity integrity guard for cross-quantity candidates: reject
    // incomplete, null or duplicate source identities rather than silently
    // falling back to installed IDs. One unique source identity per source.
    if (isCrossQuantity) {
      const ids = authoritativeFinalist.sources.map((s) => s?.sourceId);
      const expected = contextSourceIds?.length || 0;
      if (ids.length !== expected || ids.some((id) => !id) || new Set(ids).size !== ids.length) {
        throw new Error(`Cross-quantity candidate ${candidateId} has inconsistent source identities`);
      }
    }
    // TRANSFER ACQUISITION: the cache lookup and, on a miss, the modal simulation.
    // Measured around the single authority every caller goes through, so the
    // figure covers exactly the work this run did to obtain its transfers.
    const acquisitionStarted = performance.now();
    metrics.count("transfersRequested", 1);
    try {
      return await fullTransferReuseCache.getOrCompute({
        projectId, runId: transferRunId, signal: controller.signal, isStale,
        params: { finalist: authoritativeFinalist, roomDims, rspPosition, seatingPositions,
          selectedSubModel, amplifierPowerPerSubW, subwooferBottomHeightM,
          frontOrientation, rearOrientation },
        compute: () => runInWorker(worker, "placement", {
          finalist: authoritativeFinalist, roomDims, rspPosition, seatingPositions,
          selectedSubModel, amplifierPowerPerSubW, subwooferBottomHeightM,
          frontOrientation, rearOrientation,
        }, controller.signal),
        onOperation: operation => {
          metrics.recordTransferOperation({ ...operation, logicalCandidateId: candidateId,
            consumer, decisionIdentity: { p14TargetBasis, p14TargetLevel, p14TargetDb, p18TargetBasis,
              priorities: seatingPositions.map(s => [s.id, s.priority]) } });
          if (operation.computationEnd != null) metrics.recordWorkerCall("placement", candidateId,
            operation.computationEnd - operation.computationStart, false, {
              startedAt: operation.computationStart, endedAt: operation.computationEnd,
            });
        },
      });
    } finally {
      metrics.addStage("transfer-acquisition", performance.now() - acquisitionStarted);
    }
  }

  function findCachedCurrent(finalist) {
    if (!placementFingerprint) return null;
    const cached = getCachedRawTransfersForFingerprint(projectId, versionId, placementFingerprint);
    if (!cached.size) return null;
    const expected = buildStage2Sources(finalist, roomDims, selectedSubModel, amplifierPowerPerSubW,
      subwooferBottomHeightM, rspPosition, true, frontOrientation, rearOrientation);
    return findCurrentRawTransfer(cached, expected, normaliseModelKey(selectedSubModel));
  }

  let runResult = null;
  const resumePlacement = beginForegroundSearch();

  try {
    if (integrationContext) {
      await runInWorker(worker, "integration-context", { context: integrationContext }, controller.signal);
    }
    // Initialise the confirmation pool now that the integration context is
    // available. Require startup acknowledgement before searching so a failed
    // module cannot silently consume repeated confirmation watchdogs.
    confirmationPool = createConfirmationPool({
      size: V2_CONFIRMATION_CONCURRENCY,
      integrationContext,
      signal: controller.signal,
    });
    await confirmationPool.ensureReady();
    // Phase 1: Reviewing current design
    onProgress("reviewing", "Reviewing current design", 0, 1);
    const snapshot = snapshotCurrentDesign({
      subwooferInstances, roomDims, selectedSubModel, currentAuthority,
      p14TargetBasis, p14TargetLevel, p14TargetDb, p18TargetBasis,
    });

    // BLOCKER 1 + BLOCKER 2: Check if the existing production authority is
    // non-stale. If so, reuse it as the Current control — do NOT recalculate
    // or retune Current. The existing authority is the REAL current design's
    // canonical result with actual positions, tuning, and metrics.
    // FIX 2: Consume the production-resolved live authority condition.
    // The production path (BassBackgroundAnalysisOwner) already compares
    // completedBassAuthority.currentFingerprint against the live cacheKey
    // (buildBassResultCacheKey(calibrationFingerprint)) via its stale-detection
    // effect. When authoritative === true AND currentFingerprint === liveCacheKey,
    // the persisted authority belongs to the live design. V2 must NOT
    // reconstruct a partial calibration fingerprint — it consumes the
    // production-resolved condition directly.
    // ── The ONE canonical current bass authority ─────────────────────────
    // The optimiser's baseline IS the published result: the same design
    // fingerprint, target identity, seat set and assessment band, with its own
    // P19/P20/P14/P18 values. A missing or mismatched authority STOPS the run —
    // the optimiser never presents a re-derived Current as the designer-facing
    // baseline. The parity outcome is recorded either way, so a future mismatch
    // is diagnosable from saved evidence.
    // BASELINE EVALUATION: resolving, validating and (only when it is missing)
    // re-confirming the published Current. Measured, never recomputed.
    metrics.beginStage("current-baseline");
    const liveSeatIds = (seatingPositions || []).map((seat) => seat?.id).filter(Boolean);
    const baselineTargetIdentity = { p14TargetBasis, p14TargetLevel, p14TargetDb, p18TargetBasis };
    let baselineParity = resolveBaselineParity({
      currentAuthority, liveCacheKey,
      targetIdentity: baselineTargetIdentity,
      seatIds: liveSeatIds,
    });
    let baselineBlocked = false;
    if (baselineParity.status === BASELINE_PARITY_STATUS.MISSING
      || baselineParity.status === BASELINE_PARITY_STATUS.MISMATCH) {
      return {
        status: "blocked",
        code: baselineParity.status === BASELINE_PARITY_STATUS.MISSING
          ? "CURRENT_AUTHORITY_MISSING"
          : "CURRENT_AUTHORITY_MISMATCH",
        error: baselineParity.status === BASELINE_PARITY_STATUS.MISSING
          ? BASELINE_PARITY_COPY.MISSING_MESSAGE
          : BASELINE_PARITY_COPY.MISMATCH_MESSAGE,
        baselineParity: buildPersistedBaselineParity(baselineParity),
        snapshot,
      };
    }

    const authorityNonStale = isCurrentAuthorityNonStale(currentAuthority, liveCacheKey);
    let existingAuthority = authorityNonStale
      ? attachCurrentCanonicalValidation(extractAuthorityForComparison(currentAuthority), {
          authority: currentAuthority, canonical: currentCanonicalResult, sources: currentSources,
          liveCacheKey, sourceIds: snapshot.instanceIds,
        })
      : null;
    const validationContext = {seats:seatingPositions,sourceIds:snapshot.instanceIds,inputIdentity:startFingerprint};
    snapshot.validationContext = validationContext;
    if (existingAuthority) {
      existingAuthority.inputIdentity=startFingerprint;
      // The Current design is the PUBLISHED baseline, not a candidate: it is
      // read by the published-baseline rules. Requiring it to carry the
      // candidate-confirmation contract is what threw away a Current the
      // optimiser had just displayed, and with it every comparison against it.
      const check=validatePublishedBaseline(existingAuthority,validationContext);
      existingAuthority=check.valid?check.result:null;
    }
    if (!existingAuthority) {
      // The canonical receipt could not be re-attached — a cold load does not
      // persist every signature. The PUBLISHED values themselves are the
      // baseline: read straight from the completed contract, never recomputed.
      existingAuthority = buildPublishedBaseline({
        currentAuthority, sources: currentSources, sourceIds: snapshot.instanceIds,
        startFingerprint,
      });
    }
    metrics.recordCurrentReuse(!!existingAuthority);
    metrics.recordPlacementFingerprint(placementFingerprint);
    metrics.endStage("current-baseline");

    await yieldToUI();
    if (isCancelled()) return { status: "cancelled", snapshot };
    if (isStale()) return { status: "stale", snapshot, message: "Design changed — optimisation result discarded" };

    // ── Phase 1.5: Calibration-only search on Current positions (Stage 11A) ─
    // Search delay/polarity/trim on the CURRENT installed positions before any
    // physical movement. Produces the "Recommended Calibration" tier (B).
    let phaseResult = null;
    let phaseMaterial = null;
    const phaseCandidates = [];
    const phaseDiagnostics = {status:"incomplete",tested:0,retained:0,confirmed:0,valid:0,invalid:0,options:[]};
    let calibrationResult = null;
    let calibrationMaterial = null;
    let calibrationTuning = null;
    const calibrationCandidates = [];
    const evaluationIssues = [];
    // NON_ASSESSABLE candidates (P18 F3 at/above the room transition → no valid
    // P19/P20 band) are terminal candidate rejections, not missing evidence.
    // They are recorded here for diagnostics/history and NEVER pushed into
    // evaluationIssues, so they cannot make the whole run incomplete.
    const nonAssessableRecords = [];
    const recordNonAssessable = (stage, candidate, check) => {
      nonAssessableRecords.push({
        stage,
        candidateId: candidate?.candidateId ?? candidate?.id ?? null,
        candidateKind: candidate?.candidateKind ?? null,
        status: "non-assessable",
        reason: check?.reason ?? null,
        achievedP18Hz: check?.achievedP18Hz ?? null,
        transitionHz: check?.transitionHz ?? null,
        // P14 operating-point rejection evidence (null for a band rejection):
        // the requested and achieved P14 dB and the explicit reason, so the
        // run evidence and Engineering Mode can state them. P18/P19/P20 are
        // never fabricated for this rejection.
        p14AchievedDb: check?.p14AchievedDb ?? null,
        p14TargetDb: check?.p14TargetDb ?? null,
        p14NotAchievedReason: check?.p14NotAchievedReason ?? null,
      });
    };
    const calibrationDiagnostics = {status:"incomplete",retained:0,confirmed:0,valid:0,invalid:0,shortlistComplete:false,options:[]};
    // Gain search state (Stage 11A-gain)
    let gainResult = null;
    let gainMaterial = null;
    let gainDiagnostics = {status:"incomplete",retained:0,confirmed:0,valid:0,invalid:0,options:[]};
    let savedCurrentRawTransfer = null;
    let savedEffectiveBaseline = null;
    // Every canonically confirmed candidate of this run, in confirmation order.
    // Feeds the objective winners and the diagnostic ledger — read-only.
    const funnelCandidates = [];
    /** The best evaluated gain attempt: lowest P20 variation, then lowest P19. */
    function pickBestGainAttempt(pairs) {
      const ranked = (pairs || [])
        .filter(pair => pair?.result)
        .map(pair => ({
          pair,
          p20: Number.isFinite(Number(pair.result.achievedP20VariationDb))
            ? Math.abs(Number(pair.result.achievedP20VariationDb)) : Infinity,
          p19: Number.isFinite(Number(pair.result.achievedP19VariationDb))
            ? Math.abs(Number(pair.result.achievedP19VariationDb)) : Infinity,
        }))
        .sort((a, b) => (a.p20 - b.p20) || (a.p19 - b.p19));
      return ranked.length ? ranked[0].pair : null;
    }
    function bindConfirmation(result, tuning, candidate, kind) {
      const designContext=candidate?.designContext || null;
      const bindingSourceIds=designContext?.sourceIds || snapshot.instanceIds;
      const appliedTuning=bindTuningToSourceIds(tuning,bindingSourceIds);
      const positions=candidate.coordinates || result.coordinates || snapshot.positions;
      const baseInstances=designContext
        ? designContext.instances
        : snapshot.allInstances.filter(s=>s.enabled!==false);
      const instances=baseInstances.map((s,i)=>({...s,position:{...s.position,...(positions[i]||{})}}));
      const configurationKey=effectiveConfigurationKey(instances,appliedTuning) + (result.crossover ? "|xo:"+JSON.stringify(result.crossover) : "");
      let hash=2166136261;for(const ch of configurationKey)hash=Math.imul(hash^ch.charCodeAt(0),16777619);
      const bound={...result,confirmationCorrectability:correctabilityAssessment,baselineCacheKey:liveCacheKey,appliedTuning,configurationKey,inputIdentity:startFingerprint,candidateKind:kind,
        candidateId:kind==="current"?"current":kind==="phase"?(candidate.groupedPhase?.id || "phase:"+(hash>>>0).toString(16)):kind==="calibration"?(candidate.groupedDelay?.id || "calibration:"+(hash>>>0).toString(16)):candidate.id,
        groupedDelay:candidate.groupedDelay || null,
        groupedPhase:candidate.groupedPhase || null,
        isCurrent:kind==="current",candidateOrigin:kind==="phase"?"phase-only":kind==="calibration"?"calibration-only":candidate.candidateOrigin};
      if (!designContext && ["current","phase","calibration"].includes(kind) &&
          stable(instances.map(s=>s.position)) === stable(snapshot.allInstances.filter(s=>s.enabled!==false).map(s=>s.position))) {
        bound.electronicContext = confirmedElectronicContext;
      }
      if(designContext){bound.designContext=designContext;bound.isCrossQuantity=true;}
      return bound;
    }

    try {
      // A stage verdict is published only once that stage's own search has
      // reported its outcome. Pre-seeding "skipped" here published a terminal
      // "not applicable" claim for levers that had not run yet.
      onProgress("calibrating", "Preparing grouped phase search", 0, 1);
      const currentFinalist = buildCurrentFinalist(subwooferInstances, roomDims);
      if (currentFinalist) {
        // Get or compute Current's raw transfers (zero tuning)
        let currentRawTransfer = findCachedCurrent(currentFinalist);

        if (!currentRawTransfer) {
          currentRawTransfer = await prepareFullTransfer(currentFinalist, "calibration-current", "grouped phase, delay and canonical confirmation");
        } else {
          metrics.recordStage2TransferReused();
        }

        if (isStale()) return { status: "stale", snapshot, message: "Design changed — optimisation result discarded" };

        // A terminal physical rejection is not a transfer payload. Current is
        // the comparison baseline: stop with its real placement limitation,
        // rather than asking grouped searches to consume absent acoustic data.
        const placementFailure = currentPlacementFailure(currentRawTransfer);
        if (placementFailure) return {
          ...placementFailure, snapshot,
          baselineParity: buildPersistedBaselineParity(baselineParity),
        };

        // Freeze installed EFFECTIVE tuning; grouped trials add an adjustment
        // once. All recombination and canonical confirmation run in the worker.
        const effectiveBaseline=existingAuthority?.appliedTuning || bindTuningToSourceIds(
          resolveInstalledEffectiveTuning(currentRawTransfer,subwooferInstances,rspPosition),snapshot.instanceIds);
        savedCurrentRawTransfer = currentRawTransfer;
        savedEffectiveBaseline = effectiveBaseline;

        // The published assessment remains the subwoofer-system result. ADI's
        // crossover search needs a separate, measured combined-system control
        // with the installed tuning. Never compare combined candidates against
        // a sub-only baseline or replace the published subwoofer evidence.
        if (integrationContext) {
          const integrated = await runInWorker(worker, "confirmation", {
            rawTransfer: currentRawTransfer, tuning: effectiveBaseline,
            tuningVariant: "delay-polarity-trim", crossover: integrationContext.crossover,
            p14TargetBasis, p14TargetLevel, p14TargetDb, p18TargetBasis, correctabilityAssessment,
          }, controller.signal);
          if (isStale()) return { status: "stale", snapshot };
          const current = integrated && bindConfirmation(integrated, effectiveBaseline, currentFinalist, "current");
          const checked = current && validateCandidateForRun(current, validationContext);
          if (!checked?.valid || integrated.responseBasis !== "combined-lcr-sub") {
            return { status: "blocked", code: "ADI_INTEGRATION_BASELINE_UNAVAILABLE",
              error: "ADI could not verify the current speaker/subwoofer integration. Your saved subwoofer results are unchanged. Check the crossover settings.",
              baselineParity: buildPersistedBaselineParity(baselineParity), snapshot };
          }
          existingAuthority = checked.result;
          snapshot.responseBasis = "combined-lcr-sub";
          snapshot.publishedSubwooferBaseline = extractAuthorityForComparison(currentAuthority);
          snapshot.integrationIdentity = integrationContext.identity;
        }


        // PHASE: search a physical unity-gain first-order all-pass control in
        // 5-degree steps at 80 Hz. Each retained proxy minimum is confirmed
        // through the same canonical EQ/P18/P19/P20 chain as every other lever.
        try {
          onProgress("calibrating", "Testing grouped all-pass phase settings", 0, 71);
          const phaseStarted = performance.now();
          const phaseSearch = await runInWorker(worker, "grouped-phase", {
            rawTransfer: currentRawTransfer,
            instances: subwooferInstances,
            roomDims,
            effectiveBaseline,
          }, controller.signal);
          metrics.recordWorkerCall("grouped-phase", "phase-current", performance.now() - phaseStarted, false,
            { startedAt: phaseStarted, endedAt: performance.now() });
          if (isStale()) return {status:"stale",snapshot};
          const retainedPhase = phaseSearch?.candidates || [];
          Object.assign(phaseDiagnostics, {
            grouping: phaseSearch?.grouping,
            optionCount: phaseSearch?.optionCount,
            tested: phaseSearch?.optionCount || 0,
            retained: retainedPhase.length,
            ledger: phaseSearch?.ledger,
            timings: phaseSearch?.timings,
            phaseReferenceHz: phaseSearch?.phaseReferenceHz,
            phaseModel: phaseSearch?.phaseModel,
            searchStatus: phaseSearch?.status,
          });
          if (phaseSearch?.status === "ambiguous") {
            evaluationIssues.push({stage:"phase",error:phaseSearch.grouping?.reason});
          }
          phaseDiagnostics.options = retainedPhase.map((candidate) => ({
            candidateId: candidate.id,
            tuning: candidate.tuning,
            proxy: candidate.proxy,
            phaseAtReferenceDeg: candidate.phaseAtReferenceDeg,
            direction: candidate.direction,
          }));
          // ── Bounded-concurrent phase confirmations ──────────────────────
          // All retained phase candidates are INDEPENDENT: the same rawTransfer
          // + a different tuning, through the same canonical chain. Dispatched
          // to the confirmation pool with bounded concurrency; post-processing
          // (bind, validate, push) runs in ORIGINAL order so ranking, evidence
          // and diagnostics are identical to the serial path.
          if (isCancelled()) return {status:"cancelled",snapshot};
          if (isStale()) return {status:"stale",snapshot};
          const phaseConfirmJobs = retainedPhase.map((entry) => ({
            rawTransfer: currentRawTransfer,
            tuning: entry.tuning,
            tuningVariant: "phase-all-pass",
            p14TargetBasis, p14TargetLevel, p14TargetDb, p18TargetBasis,
            correctabilityAssessment,
          }));
          const phaseBatch = await runBoundedConfirmations({
            jobs: phaseConfirmJobs,
            maxConcurrency: V2_CONFIRMATION_CONCURRENCY,
            isAborted: () => isCancelled() || isStale(),
            runFn: createConfirmationRunFn({
              pool: confirmationPool, controller, metrics, isFatalLifecycleError,
              labelFor: (_job, index) => "phase:" + index,
              transferKeyFor: () => "current",
            }),
          });
          metrics.addStage("electronic-canonical-confirmations", phaseBatch.stats.phaseElapsedMs);
          if (isStale()) return {status:"stale",snapshot};
          for (let index = 0; index < retainedPhase.length; index++) {
            onProgress("calibrating", "Confirming grouped phase settings", index, retainedPhase.length);
            const entry = phaseBatch.results[index];
            const response = entry?.ok ? entry.result : null;
            const result = response
              ? bindConfirmation(
                  response,
                  retainedPhase[index].tuning,
                  {...currentFinalist,groupedPhase:retainedPhase[index]},
                  "phase",
                )
              : null;
            const check = validateCandidateForRun(result, validationContext);
            phaseDiagnostics.confirmed++;
            phaseDiagnostics.options[index].validity = {valid:check.valid,issues:check.issues,nonAssessable:check.nonAssessable,reason:check.reason};
            phaseDiagnostics.options[index].canonical = result;
            phaseDiagnostics.options[index].validated = check.result;
            if (check.nonAssessable) {
              phaseDiagnostics.invalid++;
              recordNonAssessable("phase", result, check);
            } else if (check.valid) {
              phaseCandidates.push(check.result);
              funnelCandidates.push(check.result);
              phaseDiagnostics.valid++;
            } else {
              phaseDiagnostics.invalid++;
              evaluationIssues.push({stage:"phase",index,issues:check.issues});
            }
          }
          // A completed search that found no qualifying candidate is NOT
          // incomplete: the search ran normally and concluded there is nothing
          // worth applying. Only an ambiguous grouping (genuinely inconclusive)
          // is "incomplete" here; a genuine exception is "failed" (caught below).
          phaseDiagnostics.status = phaseSearch?.status === "skipped"
            ? "skipped"
            : phaseSearch?.status === "ambiguous"
              ? "incomplete"
              : phaseDiagnostics.valid
                ? "completed-shortlist"
                : "no_improvement";
          setStageVerdict(
            projectId,
            versionId,
            "phase_polarity",
            phaseDiagnostics.status === "skipped"
              ? "skipped"
              : phaseDiagnostics.status === "incomplete"
                ? "incomplete"
                : "done",
          );
        } catch (err) {
          if (isFatalLifecycleError(err)) throw err;
          phaseDiagnostics.error = err.message;
          phaseDiagnostics.status = "failed";
          evaluationIssues.push({stage:"phase",error:err.message});
          setStageVerdict(projectId, versionId, "phase_polarity", "failed");
        }

        onProgress("calibrating", "Testing grouped delay adjustments", 0, 61);
        const groupedStarted=performance.now();
        const calibrationSearch=await runInWorker(worker,"grouped-delay",{
          rawTransfer:currentRawTransfer,instances:subwooferInstances,roomDims,effectiveBaseline,
        },controller.signal);
        metrics.recordWorkerCall("grouped-delay","calibration-current",performance.now()-groupedStarted,false,
          { startedAt: groupedStarted, endedAt: performance.now() });
        if(isStale()) return {status:"stale",snapshot};
        const retained=calibrationSearch?.candidates || [];
        Object.assign(calibrationDiagnostics,{grouping:calibrationSearch?.grouping,
          coarseCount:calibrationSearch?.coarseCount,fineCount:calibrationSearch?.fineCount,
          ledger:calibrationSearch?.ledger,timings:calibrationSearch?.timings,searchStatus:calibrationSearch?.status});
        if(calibrationSearch?.status==="ambiguous")evaluationIssues.push({stage:"calibration",error:calibrationSearch.grouping.reason});
        calibrationDiagnostics.retained=retained.length;
        calibrationDiagnostics.options=retained.map(f=>({candidateId:f.id,tuning:f.tuning,proxy:f.proxy}));
        // ── Bounded-concurrent grouped-delay confirmations ─────────────
        if(isCancelled()) return {status:"cancelled",snapshot};
        if(isStale()) return {status:"stale",snapshot};
        const calConfirmJobs = retained.map((f) => ({
          rawTransfer: currentRawTransfer, tuning: f.tuning, tuningVariant: "delay-only",
          p14TargetBasis, p14TargetLevel, p14TargetDb, p18TargetBasis, correctabilityAssessment,
        }));
        const calBatch = await runBoundedConfirmations({
          jobs: calConfirmJobs,
          maxConcurrency: V2_CONFIRMATION_CONCURRENCY,
          isAborted: () => isCancelled() || isStale(),
          runFn: createConfirmationRunFn({
            pool: confirmationPool, controller, metrics, isFatalLifecycleError,
            labelFor: (_job, index) => "calibration:" + index,
            transferKeyFor: () => "current",
          }),
        });
        metrics.addStage("electronic-canonical-confirmations", calBatch.stats.phaseElapsedMs);
        if(isStale()) return {status:"stale",snapshot};
        for (let index=0;index<retained.length;index++) {
          onProgress("calibrating", "Confirming grouped delay options", index, retained.length);
          const entry = calBatch.results[index];
          const response = entry?.ok ? entry.result : null;
          const _confirmT0=0; // timing now from the batch
          const result=response?bindConfirmation(response,retained[index].tuning,{...currentFinalist,groupedDelay:retained[index]},"calibration"):null;
          const check=validateCandidateForRun(result,validationContext);
          calibrationDiagnostics.confirmed++;
          calibrationDiagnostics.options[index].validity={valid:check.valid,issues:check.issues,nonAssessable:check.nonAssessable,reason:check.reason};
          calibrationDiagnostics.options[index].canonical=result;
          calibrationDiagnostics.options[index].validated=check.result;
          calibrationDiagnostics.options[index].canonicalMs=entry?.workerMs||0;
          if(check.nonAssessable){calibrationDiagnostics.invalid++;recordNonAssessable("calibration",result,check);}
          else if(check.valid){calibrationCandidates.push(check.result);funnelCandidates.push(check.result);calibrationDiagnostics.valid++;}
          else {calibrationDiagnostics.invalid++;evaluationIssues.push({stage:"calibration",index,issues:check.issues});}
        }
        calibrationDiagnostics.status=calibrationSearch?.status==="skipped"?"skipped":calibrationDiagnostics.valid?"completed-shortlist":"incomplete";
        onProgress("calibrating", "Grouped delay confirmation complete", retained.length, retained.length);

      } else {
        // No Current finalist means no calibration lever could be judged.
        // Report incomplete — never "not applicable".
        setStageVerdict(projectId, versionId, "phase_polarity", "incomplete");
        setStageVerdict(projectId, versionId, "gain", "incomplete");
      }
    } catch (err) {
      if (isFatalLifecycleError(err)) throw err;
      calibrationDiagnostics.error=err.message;
      evaluationIssues.push({stage:"calibration",error:err.message});
      // Preserve the failed evaluation while continuing the existing position flow.
    }

    onProgress("calibrating", "Searching calibration improvements", 2, 2);
    const calVerdict = calibrationDiagnostics.invalid || calibrationDiagnostics.error || !calibrationDiagnostics.valid ? "incomplete" : "done";
    setStageVerdict(projectId, versionId, "delays", calibrationDiagnostics.status==="skipped"?"skipped":calVerdict);
    await yieldToUI();
    if (isCancelled()) return { status: "cancelled", snapshot };
    if (isStale()) return { status: "stale", snapshot, message: "Design changed — optimisation result discarded" };

    // ── Phase 1.6: Grouped gain (trim) search on Current positions ──────
    // Search grouped gain with the same raw transfer and effective baseline
    // as the delay search. Delays and polarities are held fixed at the
    // effective baseline; only gain is adjusted.
    //
    // Gain is a basic, valid lever wherever the sources have independently
    // adjustable groups (any front/rear pair layout), so the sweep is NEVER
    // gated on a comparison baseline: a missing Current authority must not stop
    // a front/rear trim from being tested and reported.
    if (savedCurrentRawTransfer && savedEffectiveBaseline) {
      try {
        onProgress("calibrating", "Testing grouped gain adjustments", 0, 1);
        const gainStarted = performance.now();
        const gainSearch = await runInWorker(worker, "grouped-gain", {
          rawTransfer: savedCurrentRawTransfer, instances: subwooferInstances,
          roomDims, effectiveBaseline: savedEffectiveBaseline,
        }, controller.signal);
        metrics.recordWorkerCall("grouped-gain", "gain-current", performance.now() - gainStarted, false,
          { startedAt: gainStarted, endedAt: performance.now() });
        if (isStale()) return {status: "stale", snapshot};
        const gainRetained = gainSearch?.candidates || [];
        Object.assign(gainDiagnostics, {
          grouping: gainSearch?.grouping,
          coarseCount: gainSearch?.coarseCount, fineCount: gainSearch?.fineCount,
          retained: gainRetained.length,
          options: gainRetained.map(f => ({candidateId: f.id, tuning: f.tuning, proxy: f.proxy})),
          status: gainSearch?.status || "incomplete",
          groupingStatus: gainSearch?.status || null,
          // Whether gain is adjustable for THIS design: the groups were
          // recognised and the sweep ran. Recorded so the card never presents a
          // front/rear layout as a system the engine cannot trim.
          gainAdjustable: gainSearch?.status === "eligible",
          groups: (gainSearch?.grouping?.groups || []).map(g => ({ id: g.id, label: g.label })),
          reason: gainSearch?.status === "skipped" || gainSearch?.status === "ambiguous"
            ? (gainSearch?.grouping?.reason || null)
            : null,
        });
        // ── Bounded-concurrent grouped-gain confirmations ──────────────
        if (isCancelled()) return {status: "cancelled", snapshot};
        if (isStale()) return {status: "stale", snapshot};
        const gainConfirmJobs = gainRetained.map((f) => ({
          rawTransfer: savedCurrentRawTransfer, tuning: f.tuning,
          tuningVariant: "delay-polarity-trim",
          p14TargetBasis, p14TargetLevel, p14TargetDb, p18TargetBasis, correctabilityAssessment,
        }));
        const gainBatch = await runBoundedConfirmations({
          jobs: gainConfirmJobs,
          maxConcurrency: V2_CONFIRMATION_CONCURRENCY,
          isAborted: () => isCancelled() || isStale(),
          runFn: createConfirmationRunFn({
            pool: confirmationPool, controller, metrics, isFatalLifecycleError,
            labelFor: (_job, index) => "gain:" + index,
            transferKeyFor: () => "current",
          }),
        });
        metrics.addStage("electronic-canonical-confirmations", gainBatch.stats.phaseElapsedMs);
        if (isStale()) return {status: "stale", snapshot};
        const gainCandidates = [];
        const gainConfirmedPairs = [];
        for (let gi = 0; gi < gainRetained.length; gi++) {
          onProgress("calibrating", "Confirming grouped gain options", gi, gainRetained.length);
          const entry = gainBatch.results[gi];
          const gResponse = entry?.ok ? entry.result : null;
          if (gResponse) {
            const gBound = bindConfirmation(gResponse, gainRetained[gi].tuning,
              {...buildCurrentFinalist(subwooferInstances, roomDims), groupedDelay: gainRetained[gi]}, "calibration");
            gBound.candidateKind = "gain";
            gBound.candidateId = "gain:" + (gainRetained[gi].id || gi);
            const gCheck = validateCandidateForRun(gBound, validationContext);
            gainDiagnostics.confirmed++;
            gainDiagnostics.options[gi].validity = {valid: gCheck.valid, issues: gCheck.issues, nonAssessable: gCheck.nonAssessable, reason: gCheck.reason};
            gainDiagnostics.options[gi].canonical = gBound;
            gainDiagnostics.options[gi].validated = gCheck.result;
            if (gCheck.nonAssessable) {
              gainDiagnostics.invalid++;
              recordNonAssessable("gain", gBound, gCheck);
            } else if (gCheck.valid) {
              gainCandidates.push(gCheck.result);
              funnelCandidates.push(gCheck.result);
              gainConfirmedPairs.push({candidate: gainRetained[gi], result: gCheck.result});
              gainDiagnostics.valid++;
            } else {
              gainDiagnostics.invalid++;
            }
          }
        }
        // Select best gain candidate by canonical ranking
        if (gainCandidates.length > 0 && existingAuthority) {
          const gainSelection = selectConfirmedRecommendations(gainCandidates, snapshot, existingAuthority);
          gainResult = gainSelection.winner;
          gainMaterial = {material: !!gainResult, reason: gainSelection.materialityReason};
          gainDiagnostics.evaluations = gainSelection.evaluations;
        }
        // Retain the best evaluated gain attempt as evidence, even when it is not
        // material enough to recommend: the card states what the sweep found.
        const bestGainPair = pickBestGainAttempt(gainConfirmedPairs);
        if (bestGainPair) {
          const adjustmentDb = Number(bestGainPair.candidate?.adjustmentDb);
          const group = (gainSearch?.grouping?.groups || [])
            .find(g => g.id === bestGainPair.candidate?.direction) || null;
          gainDiagnostics.bestAttempt = {
            candidateId: bestGainPair.result?.candidateId || null,
            p20VariationDb: bestGainPair.result?.achievedP20VariationDb ?? null,
            p20Level: bestGainPair.result?.achievedP20Level ?? null,
            p19VariationDb: bestGainPair.result?.achievedP19VariationDb ?? null,
            p19Level: bestGainPair.result?.achievedP19Level ?? null,
            p18Hz: bestGainPair.result?.achievedP18Hz ?? null,
            p14Db: bestGainPair.result?.p14AchievedDb ?? null,
            adjustmentDb: Number.isFinite(adjustmentDb) ? adjustmentDb : null,
            groupLabel: group?.label || null,
            // The candidate's own per-seat rows, retained with the aggregate it was
            // confirmed against. The seat-level criterion that decides whether this
            // change may be applied reads exactly these rows, so a reason stated
            // later can be checked against the values it was decided on instead of
            // being inferred from the aggregate. Evidence only: no value here is
            // recalculated, and no scoring, threshold or grading reads this field.
            worstSeatId: bestGainPair.result?.worstSeatId ?? null,
            perSeatP20: Array.isArray(bestGainPair.result?.perSeatP20) ? bestGainPair.result.perSeatP20 : null,
          };
        }
        // A searched gain sweep is a TESTED lever, whatever it found: only a
        // layout with no independently adjustable group is reported as skipped.
        const gainNotAdjustable = gainDiagnostics.status === "skipped" || gainDiagnostics.status === "ambiguous";
        const gainVerdict = gainMaterial?.material ? "improvement"
          : gainNotAdjustable ? "skipped"
          : "no_improvement";
        if (!gainMaterial?.material && !gainDiagnostics.reason) {
          // Gain was searched and produced no material improvement. That is a
          // tested lever with a result to report — never "not applicable".
          gainDiagnostics.reason = gainDiagnostics.valid > 0
            ? `No useful improvement found${gainMaterial?.reason ? ": " + gainMaterial.reason : "."}`
            : (gainDiagnostics.error || "Tested, but no confirmed gain candidate passed validation.");
        }
        setStageVerdict(projectId, versionId, "gain", gainVerdict);
      } catch (err) {
        if (isFatalLifecycleError(err)) throw err;
        gainDiagnostics.error = err.message;
        setStageVerdict(projectId, versionId, "gain", "incomplete");
      }
    } else {
      // Nothing to trim against: the frozen Current transfer is not available.
      gainDiagnostics.status = "not_run";
      gainDiagnostics.gainAdjustable = null;
      gainDiagnostics.reason = "Gain could not be searched in this run because the Current subwoofer transfer was not available.";
      setStageVerdict(projectId, versionId, "gain", "incomplete");
    }
    await yieldToUI();
    if (isCancelled()) return { status: "cancelled", snapshot };
    if (isStale()) return { status: "stale", snapshot, message: "Design changed — optimisation result discarded" };

    // ── Phase 1.7: Combined electronic optimisation (crossover + retune) ──
    // The supported installed-layout electronic levers must ALL finish before
    // the physical placement gate is evaluated. The combined search reuses
    // the saved Current rawTransfer + effective baseline (no new modal
    // simulation) and canonically confirms its candidates. When an integration
    // context is present it runs the crossover frequency/slope search; the
    // fallback path retunes phase+delay+gain on Current. Seating/position
    // retune candidates are not available before physical stages and are
    // skipped here — the combined search runs exactly once.
    let combinedResult = null;
    let combinedMaterial = null;
    let combinedDiagnostics = { status: "skipped", tested: 0, confirmed: 0, valid: 0 };
    let positionRawTransfer = null;
    const confirmedResults = [];
    try {
      if (existingAuthority && savedCurrentRawTransfer?.perSourcePerSeatComplexTransfers?.length) {
        if (isCancelled()) return { status: "cancelled", snapshot, bestSoFar: confirmedResults };
        if (isStale()) return { status: "stale", snapshot, message: "Design changed — optimisation result discarded", bestSoFar: confirmedResults };

        setStageVerdict(projectId, versionId, "combining_best", "done");
        const combinedStartTime = Date.now();
        const { combinedCandidates, diagnostics: combinedDiag } = await runCombinedOptimisation({
          confirmedResults,
          existingAuthority,
          snapshot,
          worker,
          controller,
          isCancelled: () => isCancelled(),
          isStale: () => isStale(),
          onProgress: (phase, label, current, total) => {
            onProgress(phase, label, current, total);
          },
          onBestSoFar: (bsf) => onBestSoFar(bsf),
          metrics,
          bindConfirmation,
          validationContext,
          p14TargetBasis, p14TargetLevel, p14TargetDb, p18TargetBasis,
          roomDims, subwooferInstances, rspPosition,
          seatingResult: null, seatingMaterial: null, seatingRawTransfer: null,
          currentRawTransfer: savedCurrentRawTransfer,
          effectiveBaseline: savedEffectiveBaseline,
          positionRawTransfer: null,
          combinedStartTime,
          integrationContext,
        });

        combinedDiagnostics = combinedDiag;
        metrics.addStage("combined-search", Date.now() - combinedStartTime);

        // Add confirmed combined candidates to the pool
        for (const cc of combinedCandidates) {
          confirmedResults.push(cc);
          funnelCandidates.push(cc);
          metrics.recordChallengerConfirmed();
        }

        if (combinedCandidates.length > 0 && existingAuthority) {
          const combinedSelection = selectConfirmedRecommendations(combinedCandidates, snapshot, existingAuthority);
          combinedResult = combinedSelection.winner;
          combinedMaterial = { material: !!combinedResult, reason: combinedSelection.materialityReason };
          setStageVerdict(projectId, versionId, "confirming_finalists", combinedMaterial?.material ? "improvement" : "no_improvement");
        } else {
          setStageVerdict(projectId, versionId, "confirming_finalists", "no_improvement");
        }
        setCombinedResult(projectId, versionId, combinedResult, combinedMaterial, combinedDiagnostics);
      } else {
        setStageVerdict(projectId, versionId, "combining_best", "skipped");
        setStageVerdict(projectId, versionId, "confirming_finalists", "skipped");
      }
    } catch (err) {
      if (isFatalLifecycleError(err)) throw err;
      evaluationIssues.push({ stage: "combined", error: err.message });
      setStageVerdict(projectId, versionId, "combining_best", "incomplete");
      setStageVerdict(projectId, versionId, "confirming_finalists", "incomplete");
    }
    await yieldToUI();
    if (isCancelled()) return { status: "cancelled", snapshot, bestSoFar: confirmedResults };
    if (isStale()) return { status: "stale", snapshot, message: "Design changed — optimisation result discarded", bestSoFar: confirmedResults };

    // ── Non-intrusive-first hierarchy: placement gate ───────────────────
    // Post-calculation subwoofer placement is a LAST RESORT. It is eligible
    // when the supported installed-layout electronic levers — phase, delay,
    // gain AND combined/crossover — have genuinely finished AND any applicable
    // P19 or P20 group still has a material limitation (FAIL or L1). A design
    // whose every applicable group already performs at L2 or better has no
    // remaining limitation, so no physical search runs; a single poor group is
    // enough to permit investigation even when the other parameters perform
    // well. If any electronic search (including crossover) is incomplete, the
    // physical search (global candidates + Stage 11B escalation) is skipped.
    // The initial Starting Layout search (Stage 1/2) is unaffected.
    const electronicPool = funnelCandidates.filter((r) => !isPhysicalCandidate(r));
    const bestElectronicResult = (existingAuthority && electronicPool.length)
      ? (selectConfirmedRecommendations(electronicPool, snapshot, existingAuthority).winner || existingAuthority)
      : existingAuthority;
    const electronicsGate = electronicsCompleted({
      phaseDiagnostics, calibrationDiagnostics, gainDiagnostics,
      ...(integrationContext ? { crossoverDiagnostics: combinedDiagnostics } : {}),
    });
    const placementGate = !!(electronicsGate.complete && existingAuthority
      && isPhysicalPlacementEligible(bestElectronicResult));
    // The reason the placement gate closed, preserved with the run so a
    // terminal record can state why a physical search was not eligible rather
    // than guessing. Null when the gate is open or electronics are incomplete.
    const placementExclusionReason = !placementGate && electronicsGate.complete && existingAuthority
      ? physicalEligibilityReason(bestElectronicResult ? readEscalationLevels(bestElectronicResult) : null)
      : (!electronicsGate.complete ? "electronics-incomplete"
        : !existingAuthority ? "no-existing-authority" : null);
    const hierarchyGateDiagnostics = {
      electronicsComplete: electronicsGate.complete,
      electronicsReasons: electronicsGate.reasons,
      electronicLevels: bestElectronicResult ? readEscalationLevels(bestElectronicResult) : null,
      // The electronic result the gate actually assessed: its candidate id, or
      // an explicit Current fallback when no electronic winner was confirmed.
      // Preserved with the run so a terminal record can state which result the
      // gate read, instead of guessing.
      electronicCandidateId: bestElectronicResult?.candidateId || null,
      electronicCandidateKind: bestElectronicResult?.candidateKind || null,
      electronicIsCurrentFallback:
        !bestElectronicResult
        || bestElectronicResult === existingAuthority
        || bestElectronicResult?.candidateKind === "current",
      placementGate,
      placementExclusionReason,
      placementSearchStatus: null,
      seatingGate: null,
    };
    let seatingGate = false;

    // ── Phase 2: Gather global Stage 2 candidates (GLOBAL challengers) ──
    // These are the existing geometric finalist search results — they give
    // the engine the ability to discover that the best answer is not merely
    // a small movement around Current. They compete under the SAME canonical
    // winner selection as local position candidates.
    onProgress("testing_positions", "Testing recommended positions", 0, 1);
    // Theoretical (impractical) candidates generated by this run. They are
    // never searched or confirmed — they exist so Engineer Details can state
    // exactly which positions were deliberately not recommended.
    const theoreticalExcluded = [
      ...collectExcludedTheoreticalCandidates({ subwooferInstances, roomDims, stage2Result }),
    ];
    let allCandidates = tagGlobalCandidates(
      gatherCandidates({
        projectId, versionId, subwooferInstances, roomDims, stage2Result, placementFingerprint,
        crossQuantityQuantities,
        selectedSubModel, subwooferBottomHeightM, frontOrientation, rearOrientation,
        seatingPositions: placementGate ? seatingPositions : null, rspPosition,
        crossover: integrationContext?.crossover || null,
        autoAlignEnabled: true,
      })
    );
    // Record admission for every cross-quantity candidate (candidate-owned
    // identity, quantity, source count). Same-quantity candidates are covered
    // by the existing engine diagnostics and are not duplicated here.
    for (const c of allCandidates) {
      const ctx = c?.designContext;
      if (ctx?.isCrossQuantity) {
        crossQtyAudit.recordAdmission(c.id, ctx.quantity, ctx.sourceIds?.length || null,
          ctx.sourceIds || [], "admitted");
      }
    }

    // Compute raw transfers for global candidates (cached or worker).
    // Skipped when the placement gate is closed: no physical search runs.
    if (placementGate) {
    for (let i = 0; i < allCandidates.length; i++) {
      if (isCancelled()) return { status: "cancelled", snapshot };
      if (isStale()) return { status: "stale", snapshot, message: "Design changed — optimisation result discarded" };
      onProgress("testing_positions", `Testing recommended positions (${i + 1}/${allCandidates.length})`, i, allCandidates.length);
      const isCrossQty = !!allCandidates[i].designContext?.isCrossQuantity;
      if (!allCandidates[i].rawTransfer) {
        try {
          allCandidates[i].rawTransfer = await prepareFullTransfer(allCandidates[i].finalist, allCandidates[i].id, "global proxy and promotion", allCandidates[i].designContext);
          if (isCrossQty) crossQtyAudit.recordTransfer(allCandidates[i].id, "prepared");
        } catch (err) {
          if (isFatalLifecycleError(err)) throw err;
          allCandidates[i].rawTransfer = null;
          allCandidates[i].error = err.message;
          evaluationIssues.push({stage:"global",candidateId:allCandidates[i].id,error:err.message});
          if (isCrossQty) crossQtyAudit.recordTransfer(allCandidates[i].id, "failed", err.message);
        }
      } else {
        metrics.recordStage2TransferReused();
        if (isCrossQty) crossQtyAudit.recordTransfer(allCandidates[i].id, "reused");
      }
      if (isStale()) return { status: "stale", snapshot, message: "Design changed — optimisation result discarded" };
      await yieldToUI();
    }

    // Proxy search (delay + polarity + trim) for global candidates
    // BLOCKER 2: Current NEVER enters the proxy search.
    for (let i = 0; i < allCandidates.length; i++) {
      if (isCancelled()) return { status: "cancelled", snapshot };
      if (isStale()) return { status: "stale", snapshot, message: "Design changed — optimisation result discarded" };
      const _proxyT0 = typeof performance !== "undefined" ? performance.now() : Date.now();
      allCandidates[i].proxyResult = runProxySearch(allCandidates[i]);
      metrics.recordProxySearch(allCandidates[i].id,
        (typeof performance !== "undefined" ? performance.now() : Date.now()) - _proxyT0);
      if (allCandidates[i].designContext?.isCrossQuantity) {
        crossQtyAudit.recordProxy(allCandidates[i].id,
          allCandidates[i].proxyResult ? "proxy-computed" : "no-proxy");
      }
      onProgress("testing_positions", `Optimising timing (${i + 1}/${allCandidates.length})`, i + 1, allCandidates.length);
      await yieldToUI();
    }
    } // end placementGate — physical global candidate search

    // ── Confirm Current (if no existing authority) ──────────────────────
    // BLOCKER 2: If no valid authority exists, canonically recalculate Current
    // with the EXACT installed tuning (no proxy optimisation).
    // confirmedResults is declared with the combined electronic search above.
    if (!existingAuthority) {
      if (isCancelled()) return { status: "cancelled", snapshot };
      if (isStale()) return { status: "stale", snapshot, message: "Design changed — optimisation result discarded" };
      try {
        const currentFinalist = buildCurrentFinalist(subwooferInstances, roomDims);
        if (currentFinalist) {
          let currentRawTransfer = findCachedCurrent(currentFinalist);
          if (!currentRawTransfer) {
            currentRawTransfer = await prepareFullTransfer(currentFinalist, "current", "installed Current canonical confirmation");
          } else {
            metrics.recordStage2TransferReused();
          }
          if (isStale()) return { status: "stale", snapshot, message: "Design changed — optimisation result discarded" };
          const placementFailure = currentPlacementFailure(currentRawTransfer);
          if (placementFailure) return {
            ...placementFailure, snapshot,
            baselineParity: buildPersistedBaselineParity(baselineParity),
          };

          const installedTuning = resolveInstalledEffectiveTuning(
            currentRawTransfer, subwooferInstances, rspPosition,
          );

          const _confirmT0 = typeof performance !== "undefined" ? performance.now() : Date.now();
          const currentConfirmation = await runInWorker(worker, "confirmation", {
            rawTransfer: currentRawTransfer,
            tuning: installedTuning,
            tuningVariant: "delay-polarity-trim",
            p14TargetBasis, p14TargetLevel, p14TargetDb, p18TargetBasis, correctabilityAssessment,
          }, controller.signal);
          metrics.recordWorkerCall("confirmation", "current",
            (typeof performance !== "undefined" ? performance.now() : Date.now()) - _confirmT0, false,
            { startedAt: _confirmT0, endedAt: (typeof performance !== "undefined" ? performance.now() : Date.now()),
              tuning: installedTuning, transferKey: "current" });
          if (isStale()) return { status: "stale", snapshot, message: "Design changed — optimisation result discarded" };

          if (currentConfirmation) {
            const current=bindConfirmation(currentConfirmation,installedTuning,currentFinalist,"current");
            const check=validateCandidateForRun(current,validationContext);
            if(check.nonAssessable){
              // A non-assessable Current baseline (P18 F3 at/above the room
              // transition) means P19/P20 cannot be graded for comparison at
              // all. That is a genuine run-level blocker, stated honestly —
              // not "missing evidence" and not a candidate rejection.
              evaluationIssues.push({stage:"current",error:"Current baseline is non-assessable — P19/P20 cannot be graded for comparison.",nonAssessableBaseline:true,reason:check.reason});
            }
            else if(check.valid){
              // A re-derived Current may only become the baseline when it IS the
              // published result, within parity tolerance. Anything else stops
              // the run: the designer is never shown a different current result.
              const reconstructionParity = resolveBaselineParity({
                currentAuthority, liveCacheKey,
                targetIdentity: baselineTargetIdentity,
                seatIds: liveSeatIds,
                reconstruction: check.result,
              });
              baselineParity = { ...reconstructionParity, reconstruction: true };
              if (reconstructionParity.status === BASELINE_PARITY_STATUS.MATCH) {
                existingAuthority=check.result;confirmedResults.push(existingAuthority);
              } else {
                baselineBlocked = true;
              }
            }
            else evaluationIssues.push({stage:"current",issues:check.issues});
          }
        }
      } catch (err) {
        if (isFatalLifecycleError(err)) throw err;
      }
      await yieldToUI();
    }

    // ── The re-derived Current did not match the published result ─────────
    // Stop: no baseline, no candidate comparison, no plan, nothing to apply.
    if (baselineBlocked) {
      return {
        status: "blocked",
        code: "CURRENT_AUTHORITY_MISMATCH",
        error: BASELINE_PARITY_COPY.MISMATCH_MESSAGE,
        baselineParity: buildPersistedBaselineParity(baselineParity),
        snapshot,
      };
    }

    if(existingAuthority){
      snapshot.effectiveTuning=existingAuthority.appliedTuning;
      snapshot.effectiveConfiguration=effectiveConfigurationKey(snapshot.allInstances,existingAuthority.appliedTuning);
      const phaseSelection=selectConfirmedRecommendations(phaseCandidates,snapshot,existingAuthority);
      phaseResult=phaseSelection.winner;
      phaseMaterial={material:!!phaseResult,reason:phaseSelection.materialityReason};
      phaseDiagnostics.evaluations=phaseSelection.evaluations;
      setStageVerdict(projectId, versionId,"phase_polarity",phaseDiagnostics.status==="skipped"?"skipped":
        phaseDiagnostics.status==="incomplete"?"incomplete":
        phaseDiagnostics.status==="failed"||phaseDiagnostics.error?"failed":
        phaseResult?"improvement":"no_improvement");

      const calSelection=selectConfirmedRecommendations(calibrationCandidates,snapshot,existingAuthority);
      calibrationResult=calSelection.winner;
      calibrationTuning=calibrationResult?.appliedTuning || null;
      calibrationMaterial={material:!!calibrationResult,reason:calSelection.materialityReason};
      calibrationDiagnostics.evaluations=calSelection.evaluations;
      setStageVerdict(projectId, versionId,"delays",calibrationDiagnostics.status==="skipped"?"skipped":
        calibrationResult?"improvement":calibrationDiagnostics.invalid || calibrationDiagnostics.error || !calibrationDiagnostics.valid?"incomplete":"no_improvement");
    }
    const attemptedConfirmationIds=new Set();

    // ── Stage 11B: Iterative position escalation ────────────────────────
    // Two/four sources search only mirrored placements. Other quantities
    // retain the existing ordered escalation and materiality stops.
    //
    // Each phase generates many candidates, fast-screens them, and promotes
    // up to five from the merged shortlist into the expensive V2 pipeline. The funnel ensures
    // FULL_STAGE2_PLACEMENT_EVALUATIONS correspond to promoted candidates,
    // NOT generated local candidates.
    let materialSubImprovementFound = false;
    let subOptimisationExhausted = false;
    const phasesRun = [];
    const funnel = {};
    let cabinetDims = { widthM: 0.5, depthM: 0.3, heightM: 0.5 };

    try {
      const cabinetMeta = getSpeakerModelMeta(selectedSubModel);
      cabinetDims = {
        widthM: Number(cabinetMeta?.widthM) || 0.5,
        depthM: Number(cabinetMeta?.depthM) || 0.3,
        heightM: Number(cabinetMeta?.heightM) || 0.5,
      };
    } catch { /* registry lookup failed — use defaults */ }

    const activeInstances = (subwooferInstances || []).filter(instance => instance.enabled !== false);
    const currentPositions = (snapshot.positions || []).map((p, index) => ({
      x: p.x,
      y: p.y,
      sourceId: snapshot.instanceIds?.[index] || null,
      // The installed model travels with the position, so the pair authority used
      // by the three-source placement search applies the same same-model rule the
      // grouping authority applies.
      model: snapshot.models[index] || null,
      bottomHeightM: snapshot.bottomHeightM[index],
      orientation: activeInstances[index]?.orientation,
    }));
    const currentGroups = activeInstanceGroups(subwooferInstances);

    const escalationPhases = [
      { name: "symmetric", label: "Testing symmetric movements", confirmLabel: "Confirming symmetric solutions" },
      { name: "asymmetric-pair", label: "Testing alternative positions", confirmLabel: "Confirming alternative solutions" },
      { name: "individual", label: "Testing final position options", confirmLabel: "Confirming final solution" },
    ];

    // Score Current's already-captured transfers at its installed tuning exactly
    // once. This is a read-only comparison for the extra slots, never a search.
    const currentSeatDeviations = placementGate
      ? computeProxyCandidateMetrics(savedCurrentRawTransfer, savedEffectiveBaseline, { includeSeatDeviations: true }).proxySeatDeviations
      : null;
    const activePositionPhases = automaticPositionPhases(currentPositions.length);
    for (const escPhase of escalationPhases.filter(p => activePositionPhases.includes(p.name))) {
      // Placement gate: skip the entire physical escalation when the gate is
      // closed (electronics incomplete or any escalation metric already above
      // L1). The break exits the phase loop before any candidate generation.
      if (!placementGate) break;
      if (isCancelled()) return { status: "cancelled", snapshot, bestSoFar: confirmedResults };
      if (isStale()) return { status: "stale", snapshot, message: "Design changed — optimisation result discarded", bestSoFar: confirmedResults };

      const funnelKey = escPhase.name === "asymmetric-pair" ? "asymmetricPair" : escPhase.name;

      // ── Generate + screen + promote (fast batch modal — NO full simulation)
      setPositionSearchPhase(projectId, versionId, escPhase.name);
      onProgress(`screening_${escPhase.name}`, escPhase.label, 0, 1);

      let phaseResult;
      const screeningStartedAt = performance.now();
      try {
        phaseResult = runPositionScreenPhase(
          escPhase.name, currentPositions, roomDims, cabinetDims,
          seatingPositions, rspPosition, subwooferBottomHeightM, currentGroups,
          { model: selectedSubModel, frontOrientation, rearOrientation },
        );
      } catch (err) {
        if (isFatalLifecycleError(err)) throw err;
        evaluationIssues.push({stage:escPhase.name,error:err.message});
        phaseResult = { promoted: [], funnel: { generated: 0, screened: 0, promotedToV2: 0 }, timingMs: 0 };
      }
      // CANDIDATE GENERATION AND SCREENING for this phase, and the counts the
      // funnel actually reported — never a planned number.
      metrics.addStage("position-screening", performance.now() - screeningStartedAt);
      metrics.recordCounts({
        candidatesGenerated: phaseResult.funnel?.generated || 0,
        candidatesScreened: phaseResult.funnel?.screened || 0,
        candidatesPromoted: phaseResult.funnel?.promotedToV2 || 0,
      });

      funnel[funnelKey] = { ...phaseResult.funnel, confirmed: 0, confirmationAttempts:0, completed:!evaluationIssues.some(e=>e.stage===escPhase.name) };
      phasesRun.push(escPhase.name);

      // Theoretical candidates this phase deliberately did not search.
      if (Array.isArray(phaseResult.theoreticalExcluded)) {
        theoreticalExcluded.push(
          ...phaseResult.theoreticalExcluded.map((entry) => ({ ...entry, source: `local-${escPhase.name}` })),
        );
      }

      onProgress(`screening_${escPhase.name}`,
        phaseResult.promoted.length > 0
          ? `${escPhase.label} (${phaseResult.funnel.generated} generated, ${phaseResult.funnel.promotedToV2} promoted)`
          : `${escPhase.label} (no valid candidates)`,
        1, 1);
      await yieldToUI();

      if (phaseResult.promoted.length === 0 && (escPhase.name !== 'symmetric' || allCandidates.length === 0)) continue;

      // ── Compute raw transfers for promoted local candidates (worker)
      for (const c of phaseResult.promoted) {
        if (isCancelled()) return { status: "cancelled", snapshot, bestSoFar: confirmedResults };
        if (isStale()) return { status: "stale", snapshot, message: "Design changed — optimisation result discarded", bestSoFar: confirmedResults };
        try {
          c.rawTransfer = await prepareFullTransfer(c.finalist, c.id, `${escPhase.name} proxy and promotion`);
        } catch (err) {
          if (isFatalLifecycleError(err)) throw err;
          c.rawTransfer = null;
          c.error = err.message;
          evaluationIssues.push({stage:escPhase.name,candidateId:c.id,error:err.message});
        }
        await yieldToUI();
      }

      // ── Proxy search (delay + polarity + trim) for new local candidates
      for (const c of phaseResult.promoted) {
        if (isCancelled()) return { status: "cancelled", snapshot, bestSoFar: confirmedResults };
        const _proxyT0 = typeof performance !== "undefined" ? performance.now() : Date.now();
        c.proxyResult = runProxySearch(c);
        metrics.recordProxySearch(c.id,
          (typeof performance !== "undefined" ? performance.now() : Date.now()) - _proxyT0);
        await yieldToUI();
      }

      // ── Merge into unified candidate pool
      allCandidates = [...allCandidates, ...phaseResult.promoted];

      // ── Promote from merged pool (global + all local so far)
      const promoted = promoteSeatInformedChallengers(allCandidates, MAX_CHALLENGERS, currentSeatDeviations);

      // ── Confirm only NEW promoted candidates (skip already-confirmed)
      const confirmedIds = new Set(confirmedResults.map((r) => r.candidateId));
      const newPromoted = promoted.filter((p) => !confirmedIds.has(p.id) && !attemptedConfirmationIds.has(p.id));

      onProgress(`confirming_${escPhase.name}`, escPhase.confirmLabel, 0, newPromoted.length);
      let phaseConfirmedCount = 0;

      // ── Bounded-concurrent position confirmations ──────────────────
      // Within ONE escalation phase, all promoted candidates × all their
      // retained tuning alternatives are INDEPENDENT. Build a flat job list
      // preserving (candidate, option) identity, run them with bounded
      // concurrency, then post-process in ORIGINAL order. The materiality
      // break that can stop escalation runs AFTER the full batch completes —
      // never mid-batch — so no winner is selected on completion order.
      if (isCancelled()) return { status: "cancelled", snapshot, bestSoFar: confirmedResults };
      if (isStale()) return { status: "stale", snapshot, message: "Design changed — optimisation result discarded", bestSoFar: confirmedResults };
      const positionJobs = [];
      const positionJobMeta = []; // { candidateIndex, optionIndex } per job
      for (let i = 0; i < newPromoted.length; i++) {
        attemptedConfirmationIds.add(newPromoted[i].id);
        const options=[newPromoted[i].proxyResult,...(newPromoted[i].proxyResult?.alternatives || [])];
        for (let optionIndex = 0; optionIndex < options.length; optionIndex++) {
          positionJobs.push({
            rawTransfer: newPromoted[i].rawTransfer,
            tuning: options[optionIndex]?.tuning,
            tuningVariant: "delay-polarity-trim",
            p14TargetBasis, p14TargetLevel, p14TargetDb, p18TargetBasis, correctabilityAssessment,
          });
          positionJobMeta.push({ candidateIndex: i, optionIndex });
        }
      }
      const positionBatch = await runBoundedConfirmations({
        jobs: positionJobs,
        maxConcurrency: V2_CONFIRMATION_CONCURRENCY,
        isAborted: () => isCancelled() || isStale(),
        runFn: createConfirmationRunFn({
          pool: confirmationPool, controller, metrics, isFatalLifecycleError,
          labelFor: (_job, index) => newPromoted[positionJobMeta[index].candidateIndex].id,
          transferKeyFor: (_job, index) => newPromoted[positionJobMeta[index].candidateIndex].id,
        }),
      });
      metrics.addStage("electronic-canonical-confirmations", positionBatch.stats.phaseElapsedMs);
      if (isStale()) return { status: "stale", snapshot, message: "Design changed — optimisation result discarded", bestSoFar: confirmedResults };
      // Post-process in original (candidate, option) order
      for (let jobIdx = 0; jobIdx < positionJobs.length; jobIdx++) {
        const meta = positionJobMeta[jobIdx];
        const i = meta.candidateIndex;
        const optionIndex = meta.optionIndex;
        const option = [newPromoted[i].proxyResult, ...(newPromoted[i].proxyResult?.alternatives || [])][optionIndex];
        funnel[funnelKey].confirmationAttempts++;
        const entry = positionBatch.results[jobIdx];
        const result = entry?.ok ? entry.result : null;
        try {
          if (result) {
            const candidate=newPromoted[i];
            if (!allowsAutomaticPlacement(result.coordinates, roomDims, candidate.finalist.sources.length)) continue;
            const bound=bindConfirmation(result,option?.tuning,candidate,"position");
            Object.assign(bound,{isPositionCandidate:true,positionPhase:candidate.phase,
               lateralSymmetryVerified: requiresLateralSymmetry(candidate.finalist.sources.length),
               movementDescription:candidate.movement,positionCoordinates:candidate.coordinates || result.coordinates,
              candidateOrigin:candidate.candidateOrigin || "global-placement"});
            if (candidate.seatInformedPromotion) bound.seatInformedPromotion = candidate.seatInformedPromotion;
            if (optionIndex > 0) bound.candidateId = String(candidate.id || "position") + "::alt" + optionIndex;
            const check=validateCandidateForRun(bound,validationContextForCandidate(candidate,validationContext));
            if(check.nonAssessable){recordNonAssessable(escPhase.name,bound,check);}
            else if(check.valid){confirmedResults.push(check.result);funnelCandidates.push(check.result);phaseConfirmedCount++;metrics.recordChallengerConfirmed();onBestSoFar({result:check.result,candidate});}
            else evaluationIssues.push({stage:escPhase.name,candidateId:candidate.id,issues:check.issues});
            if (candidate.designContext?.isCrossQuantity && optionIndex === 0) {
              const outcome = check.nonAssessable ? "non-assessable"
                : check.valid ? "success" : "invalid";
              crossQtyAudit.recordConfirmation(candidate.id, outcome,
                check.result?.canonicalAuthorityReceipt?.selectedCandidateId || null);
            }
          } else {
            evaluationIssues.push({stage:escPhase.name,candidateId:newPromoted[i].id,issues:["Missing confirmation"]});
            if (newPromoted[i].designContext?.isCrossQuantity && optionIndex === 0) {
              crossQtyAudit.recordConfirmation(newPromoted[i].id, "failed", null);
            }
          }
        } catch (err) {
          if (isFatalLifecycleError(err)) throw err;
          evaluationIssues.push({stage:escPhase.name,candidateId:newPromoted[i].id,error:err.message});
          if (newPromoted[i].designContext?.isCrossQuantity && optionIndex === 0) {
            crossQtyAudit.recordConfirmation(newPromoted[i].id, "failed", null);
          }
        }
      }
      // Progress + yield after the batch completes (order preserved)
      for (let i = 0; i < newPromoted.length; i++) {
        onProgress(`confirming_${escPhase.name}`, `${escPhase.confirmLabel} (${i + 1}/${newPromoted.length})`, i + 1, newPromoted.length);
      }
      await yieldToUI();

      funnel[funnelKey].confirmed = phaseConfirmedCount;
      funnel[funnelKey].completed = !evaluationIssues.some(e=>e.stage===escPhase.name);
      funnel[funnelKey].invalid = evaluationIssues.filter(e=>e.stage===escPhase.name).length;

      // ── Check CANONICAL materiality — proxy does NOT decide this.
      // Physical significance: a physical candidate that only improves dB
      // within the same RP22 Level is NOT a material sub improvement — keep
      // escalating. Electronic candidates are never filtered out here.
      if (existingAuthority) {
        const significancePool = filterPhysicalForSignificance(confirmedResults, existingAuthority);
        const chosen = selectConfirmedRecommendations(significancePool,snapshot,existingAuthority);
        const matCheck = {material:!!chosen.winner,winner:chosen.winner};
        if (matCheck.material) {
          materialSubImprovementFound = true;
          break; // STOP escalation — material improvement found
        }
      }
    }

    // BLOCKER 7: Final stale + cancel checks before publishing winner
    if (isCancelled()) return { status: "cancelled", snapshot, bestSoFar: confirmedResults };
    if (isStale()) return { status: "stale", snapshot, message: "Design changed — optimisation result discarded", bestSoFar: confirmedResults };

    // Publish sub_positions stage verdict (purely observational). When the
    // placement gate is closed, no physical search ran: report "skipped".
    const placementSearchStatus = !placementGate ? "skipped" : materialSubImprovementFound ? "improvement" : evaluationIssues.some(e=>e.stage!=="calibration") ? "incomplete" : "no_improvement";
    setStageVerdict(projectId, versionId, "sub_positions", placementSearchStatus);
    hierarchyGateDiagnostics.placementSearchStatus = placementSearchStatus;

    // ── Phase 9: Seating position search (Stage 11C) ────────────────────
    // Move the complete seating layout together along the room length axis.
    // Test ±500 mm in 100 mm steps. Use proxy metrics to rank, then canonically
    // confirm only the best candidate.
    //
    // BATCH OPTIMISATION: The 10 individual placement worker calls are replaced
    // by a single seating-batch worker call. The worker prepares the source/room
    // field ONCE (prepareSourceRoomField) and reuses it for all 10 offsets,
    // computing only listener-dependent terms per offset. Parity-verified:
    // complex transfers, curves, and winner are bit-identical to the old path.
    let seatingResult = null;
    let seatingMaterial = null;
    let seatingDiagnostics = { status: "incomplete", tested: 0, valid: 0, best: null };
    let seatingRawTransfer = null;
    let seatingProfiler = createSeatingProfiler();
    setStageVerdict(projectId, versionId, "seating_positions", "skipped");
    const seatingSearchStarted = performance.now();
    // ── Non-intrusive-first hierarchy: seating gate ───────────────────
    // Seating movement is a last resort, assessed INDEPENDENTLY of subwoofer
    // placement. It is eligible when the electronic evaluation has completed
    // AND the best available confirmed result still has a material limitation
    // on any applicable P19 or P20 group. It is NOT blocked merely because
    // subwoofer placement could not be evaluated — seating movement is
    // independently feasible and is assessed on its own baseline (the practical
    // placement result when one was confirmed, otherwise the electronic result).
    // A nonexistent secondary seating group is not a failed parameter.
    const bestPracticalResult = identifyBestPositionCandidate(confirmedResults, existingAuthority);
    const seatingBaseline = bestPracticalResult || bestElectronicResult || existingAuthority;
    const seatingExclusionReason = !electronicsGate.complete
      ? "electronics-incomplete"
      : !existingAuthority
        ? "no-existing-authority"
        : (seatingBaseline
          ? physicalEligibilityReason(readEscalationLevels(seatingBaseline))
          : "no-baseline");
    seatingGate = !!(electronicsGate.complete && existingAuthority
      && isSeatingEligible(seatingBaseline));
    hierarchyGateDiagnostics.seatingGate = seatingGate;
    hierarchyGateDiagnostics.seatingExclusionReason = seatingGate ? null : seatingExclusionReason;
    hierarchyGateDiagnostics.seatingBaselineCandidateId = seatingBaseline?.candidateId || null;
    hierarchyGateDiagnostics.seatingBaselineKind = seatingBaseline?.candidateKind || null;
    hierarchyGateDiagnostics.seatingBaselineIsPractical = !!bestPracticalResult;
    hierarchyGateDiagnostics.seatingPlacementResult = bestPracticalResult
      ? {
        candidateId: bestPracticalResult.candidateId || null,
        levels: readEscalationLevels(bestPracticalResult),
      }
      : null;
    try {
      const screenWall = "front"; // default; could be derived from project
      const seatingCandidates = generateSeatingCandidates(seatingPositions, roomDims, screenWall);
      const validCandidates = seatingCandidates.filter((c) => c.valid && c.offsetMm !== 0);
      seatingDiagnostics.tested = validCandidates.length;

      if (seatingGate && validCandidates.length > 0 && existingAuthority) {
        onProgress("finalising", "Testing seating position changes", 0, validCandidates.length);
        const currentFinalist = buildCurrentFinalist(subwooferInstances, roomDims);
        const proxyResults = [];

        // ── Single seating-batch worker call ──────────────────────────
        // Replaces 10 individual placement worker calls. The worker prepares
        // the source/room field ONCE and reuses it for all 10 offsets.
        // Cancellation: worker.terminate() kills the batch immediately
        // (existing lifecycle). No partial winner is returned.
        if (isCancelled()) return { status: "cancelled", snapshot, bestSoFar: confirmedResults };
        if (isStale()) return { status: "stale", snapshot, message: "Design changed — optimisation result discarded", bestSoFar: confirmedResults };

        try {
          const batchT0 = typeof performance !== "undefined" ? performance.now() : Date.now();
          const batchResult = await runInWorker(worker, "seating-batch", {
            finalist: currentFinalist, roomDims, rspPosition,
            candidates: validCandidates,
            selectedSubModel, amplifierPowerPerSubW, subwooferBottomHeightM,
            frontOrientation, rearOrientation,
          }, controller.signal);
          const batchMs = (typeof performance !== "undefined" ? performance.now() : Date.now()) - batchT0;

          if (isStale()) return { status: "stale", snapshot, message: "Design changed — optimisation result discarded", bestSoFar: confirmedResults };

          // Record batch timing in profiler
          seatingProfiler.recordBatchTiming({
            preparedSourceRoomMs: batchResult?.timing?.preparedSourceRoomMs || 0,
            batchWorkerMs: batchMs,
            perOffsetMs: batchResult?.timing?.perOffsetMs || [],
          });

          // ── Compute proxy metrics for each offset ───────────────────
          // Results are in deterministic offset order (same as validCandidates).
          // All proxy results are collected — the shortlist policy selects
          // the top N=8 for canonical confirmation.
          if (batchResult?.candidates) {
            for (let i = 0; i < batchResult.candidates.length; i++) {
              if (isCancelled()) return { status: "cancelled", snapshot, bestSoFar: confirmedResults };
              if (isStale()) return { status: "stale", snapshot, message: "Design changed — optimisation result discarded", bestSoFar: confirmedResults };

              const candidateResult = batchResult.candidates[i];
              const seatingTransfer = candidateResult?.rawTransfer;
              const offsetMm = candidateResult?.offsetMm;
              const receiverEvalMs = batchResult.timing?.perOffsetMs?.[i] || 0;

              if (seatingTransfer?.perSourcePerSeatComplexTransfers?.length) {
                const _proxyEvalT0 = typeof performance !== "undefined" ? performance.now() : Date.now();
                const effectiveTuning = existingAuthority?.appliedTuning || savedEffectiveBaseline || [];
                const proxyMetrics = computeProxyCandidateMetrics(seatingTransfer, effectiveTuning);
                const _proxyEvalMs = (typeof performance !== "undefined" ? performance.now() : Date.now()) - _proxyEvalT0;

                seatingProfiler.recordCandidate(offsetMm, {
                  proxyEvalMs: _proxyEvalMs,
                  receiverEvalMs,
                });

                if (proxyMetrics && Number.isFinite(proxyMetrics.proxyWorstSeatRange)) {
                  proxyResults.push({
                    offsetMm,
                    proxyRspRange: proxyMetrics.proxyRspRange,
                    proxyWorstSeatRange: proxyMetrics.proxyWorstSeatRange,
                    proxyAllSeatRange: proxyMetrics.proxyAllSeatRange,
                    proxyBalancedRange: proxyMetrics.proxyBalancedRange,
                    seatingTransfer,
                    seatingPositions: validCandidates[i].seatingPositions,
                  });
                }
              }

              onProgress("finalising", "Testing seating position changes", i + 1, validCandidates.length);
              await yieldToUI();
            }
          }
        } catch (err) {
          if (isFatalLifecycleError(err)) throw err;
          evaluationIssues.push({ stage: "seating", error: err.message });
        }

        // ── Select top N=8 by proxy P19 for canonical confirmation ────
        // The proxy is a PRUNING stage only — it ranks and selects the
        // shortlist. Final authority belongs to canonical confirmation.
        const shortlist = selectSeatingShortlist(proxyResults, SEATING_SHORTLIST_SIZE);
        seatingDiagnostics.shortlistSize = shortlist.length;
        seatingDiagnostics.tested = validCandidates.length;

        // ── Canonically confirm ALL shortlisted candidates ────────────
        // Bounded-concurrent (same pool + runFn as the four electronic phases):
        // each seating confirmation carries its own per-offset rawTransfer
        // (read-only) + the same read-only tuning, through the stateless
        // "confirmation" worker. INDEPENDENT. Post-process (bind/validate/push)
        // runs in ORIGINAL shortlist order so candidate ID, seats, P19/P20,
        // Primary safety, ranking, winner and trade-off are identical to serial.
        const confirmedSeatingCandidates = [];

        if (isCancelled()) return { status: "cancelled", snapshot, bestSoFar: confirmedResults };
        if (isStale()) return { status: "stale", snapshot, message: "Design changed — optimisation result discarded", bestSoFar: confirmedResults };

        const seatingConfirmJobs = shortlist.map((sc) => ({
          rawTransfer: sc.seatingTransfer,
          tuning: existingAuthority?.appliedTuning || savedEffectiveBaseline || [],
          tuningVariant: "delay-polarity-trim",
          p14TargetBasis, p14TargetLevel, p14TargetDb, p18TargetBasis, correctabilityAssessment,
          _offsetMm: sc.offsetMm,
        }));
        const seatingBatch = await runBoundedConfirmations({
          jobs: seatingConfirmJobs,
          maxConcurrency: V2_CONFIRMATION_CONCURRENCY,
          isAborted: () => isCancelled() || isStale(),
          runFn: createConfirmationRunFn({
            pool: confirmationPool, controller, metrics, isFatalLifecycleError,
            labelFor: (_job, index) => "seating-" + index,
            transferKeyFor: (job) => "seating:" + (job?._offsetMm ?? ""),
          }),
        });
        metrics.addStage("seating-canonical-confirmations", seatingBatch.stats.phaseElapsedMs);

        if (isCancelled()) return { status: "cancelled", snapshot, bestSoFar: confirmedResults };
        if (isStale()) return { status: "stale", snapshot, message: "Design changed — optimisation result discarded", bestSoFar: confirmedResults };

        for (let i = 0; i < shortlist.length; i++) {
          const sc = shortlist[i];
          onProgress("finalising", `Confirming seating options (${i + 1}/${shortlist.length})`, i, shortlist.length);
          const entry = seatingBatch.results[i];
          seatingProfiler.recordConfirmation(sc.offsetMm, { confirmMs: entry?.workerMs || 0 });
          if (entry?.ok && entry.result) {
            const sBound = bindConfirmation(entry.result,
              existingAuthority?.appliedTuning || savedEffectiveBaseline || [],
              currentFinalist, "current");
            sBound.candidateKind = "seating";
            sBound.candidateId = "seating:" + sc.offsetMm;
            sBound.seatingOffsetMm = sc.offsetMm;
            sBound.seatingPositions = sc.seatingPositions;
            const sCheck = validateCandidateForRun(sBound, validationContext);
            if (sCheck.nonAssessable) {
              recordNonAssessable("seating", sBound, sCheck);
            } else if (sCheck.valid) {
              funnelCandidates.push(sCheck.result);
              confirmedSeatingCandidates.push({
                result: sCheck.result,
                seatingOffsetMm: sc.offsetMm,
                seatingPositions: sc.seatingPositions,
              });
            }
          } else if (entry && !entry.ok) {
            // Failure isolation: preserve the error evidence, keep valid siblings.
            evaluationIssues.push({ stage: "seating", candidateId: `seating:${sc.offsetMm}`, error: entry.error?.message || "Confirmation failed" });
          }
        }
        await yieldToUI();

        seatingDiagnostics.confirmed = confirmedSeatingCandidates.length;

        // ── Select winner: grade-first canonical comparison ───────────
        // Applies Primary safety protection, materiality gate, grade-first
        // canonical ordering, and smaller-movement tie-break (direction-
        // agnostic). The proxy does NOT decide the winner.
        if (confirmedSeatingCandidates.length > 0 && existingAuthority) {
          const seatingSelection = selectSeatingWinner(confirmedSeatingCandidates, existingAuthority);
          seatingDiagnostics.evaluations = seatingSelection.evaluations;
          seatingDiagnostics.valid = seatingSelection.evaluations.filter((e) => e.status === "material").length;

          if (seatingSelection.winner) {
            seatingResult = seatingSelection.winner.result;
            seatingResult.seatingOffsetMm = seatingSelection.winner.seatingOffsetMm;
            seatingResult.seatingPositions = seatingSelection.winner.seatingPositions;
            // Save the best seating candidate's rawTransfer for the combined phase
            const winningShortlistEntry = shortlist.find(
              (s) => s.offsetMm === seatingSelection.winner.seatingOffsetMm,
            );
            seatingRawTransfer = winningShortlistEntry?.seatingTransfer || null;
            const winnerEval = seatingSelection.evaluations.find(
              (e) => e.candidateId === seatingSelection.winner.result.candidateId,
            );
            seatingMaterial = {
              material: true,
              reason: winnerEval?.materiality?.reason || "Material seating improvement",
            };
          } else {
            const belowMateriality = seatingSelection.evaluations.some((e) => e.status === "below-materiality");
            const safetyRejected = seatingSelection.evaluations.some((e) => e.status === "safety-rejected");
            seatingMaterial = {
              material: false,
              reason: safetyRejected
                ? "Seating candidates did not meet Primary-seat safety checks"
                : belowMateriality
                  ? "Valid seating changes were below the material-improvement threshold"
                  : "No material seating improvement among confirmed candidates",
            };
          }
        }

        seatingDiagnostics.best = shortlist.length > 0
          ? { offsetMm: shortlist[0].offsetMm,
              proxyRspRange: shortlist[0].proxyRspRange,
              proxyWorstSeatRange: shortlist[0].proxyWorstSeatRange }
          : null;
        seatingDiagnostics.status = seatingDiagnostics.tested > 0 ? "completed" : "incomplete";
      }
      const seatingVerdict = seatingMaterial?.material ? "improvement" :
        seatingDiagnostics.tested === 0 ? "skipped" : "no_improvement";
      setStageVerdict(projectId, versionId, "seating_positions", seatingVerdict);
    } catch (err) {
      if (isFatalLifecycleError(err)) throw err;
      evaluationIssues.push({ stage: "seating", error: err.message });
      setStageVerdict(projectId, versionId, "seating_positions", "incomplete");
    }
    // SEATING ADVISORY: the batch simulation, the proxy pruning and the
    // canonical confirmations of the shortlist, as one measured stage.
    metrics.addStage("seating-search", performance.now() - seatingSearchStarted);
    metrics.recordCounts({ seatingProbes: seatingDiagnostics.confirmed || 0 });

    // ── Phase 9B: Coordinated seating + subwoofer placement discovery ────
    // Searches COMBINATIONS of moved seating and freshly reconsidered sub
    // positions — the interaction the separate seating (Phase 9) and
    // position (Phases A/B/C) searches cannot reach. Reuses the existing
    // seating-batch worker, placement generator/screener, electronic retune
    // and canonical confirmation. Defensively guarded: any internal failure
    // records an issue and continues — it never destabilises the run.
    //
    // CROSS-QUANTITY: extracts practical Stage 1/2 finalists for 1, 2 and 4
    // subwoofers and passes them to the coordinated search so it can discover
    // improvements from a different subwoofer count (e.g. Room D's two-to-
    // four-subwoofer improvement). Missing quantity finalists are reported,
    // not invented. Each cross-quantity finalist carries its own candidate-
    // owned design context so tuning and evidence bind to the candidate.
    let coordinatedDiagnostics = {
      status: "skipped",
      eligible: false,
      skipReason: null,
      gateInputs: {
        hasExistingAuthority: !!existingAuthority,
        hasCurrentFinalist: !!buildCurrentFinalist(subwooferInstances, roomDims),
        hasEffectiveBaseline: !!(savedEffectiveBaseline?.length),
        hasCurrentTransfer: !!(savedCurrentRawTransfer?.perSourcePerSeatComplexTransfers?.length),
      },
    };
    const coordinatedStarted = performance.now();
    try {
      setStageVerdict(projectId, versionId, "coordinated_physical", "skipped");
      // Phase 9B must not bypass the hierarchy: it requires the seating gate
      // (electronics complete + a material limitation remains on any applicable
      // group), which is now assessed independently of the placement gate.
      const coordinatedEligible = !!(seatingGate && existingAuthority && savedCurrentRawTransfer?.perSourcePerSeatComplexTransfers?.length);
      coordinatedDiagnostics.eligible = coordinatedEligible;
      coordinatedDiagnostics.skipReason = coordinatedEligible
        ? null
        : !seatingGate ? "hierarchy_gate_closed" : !existingAuthority ? "no_existing_authority" : "no_current_transfer";
      if (coordinatedEligible) {
        // ── Extract cross-quantity Stage 2 finalists (1, 2, 4 subs) ──────
        // Only quantities that differ from the installed count and have
        // available practical finalists are included. Missing quantities
        // are reported in diagnostics, not invented.
        const installedQty = (subwooferInstances || []).filter((i) => i?.enabled !== false).length;
        const coordinatedCrossQtyFinalists = {};
        for (const qty of [1, 2, 4]) {
          if (qty === installedQty) continue;
          const gathered = placementGate && crossQuantityQuantities.includes(qty)
            ? allCandidates.filter(c => c.designContext?.quantity === qty).map(c => c.finalist)
            : eligibleCrossQuantityPlacements({ finalists: extractStage2Finalists(stage2Result, qty, roomDims),
              quantity: qty, roomDims, selectedSubModel, subwooferBottomHeightM, seatingPositions, rspPosition,
              frontOrientation, rearOrientation });
          if (gathered.length) coordinatedCrossQtyFinalists[qty] = gathered;
        }
        const coordinatedCtx = {
          worker, confirmationPool, controller, isCancelled: () => isCancelled(), isStale, metrics,
          bindConfirmation, validationContext,
          p14TargetBasis, p14TargetLevel, p14TargetDb, p18TargetBasis, correctabilityAssessment,
          roomDims, subwooferInstances, seatingPositions, rspPosition,
          selectedSubModel, amplifierPowerPerSubW, subwooferBottomHeightM,
          frontOrientation, rearOrientation,
          existingAuthority, effectiveBaseline: savedEffectiveBaseline,
          currentFinalist: buildCurrentFinalist(subwooferInstances, roomDims),
          onProgress,
          crossQuantityFinalists: coordinatedCrossQtyFinalists,
          installedQuantity: installedQty,
          rspMode,
          designatedRspSeatId,
        };
        const { coordinatedCandidates, diagnostics: coordDiag } = await runCoordinatedPhysicalSearch(coordinatedCtx);
        coordinatedDiagnostics = { ...coordinatedDiagnostics, ...coordDiag,
          gateInputs: coordinatedDiagnostics.gateInputs };
        metrics.recordCounts({ coordinatedCombos: coordDiag.combosEvaluated || 0, coordinatedConfirmed: (coordDiag.confirmed || []).length });
        for (const cc of coordinatedCandidates) {
          confirmedResults.push(cc);
          funnelCandidates.push(cc);
          metrics.recordChallengerConfirmed();
        }
        setStageVerdict(projectId, versionId, "coordinated_physical",
          coordinatedCandidates.length > 0 ? "improvement" : coordDiag.status === "skipped" ? "skipped" : "no_improvement");
      }
    } catch (err) {
      if (isFatalLifecycleError(err)) throw err;
      evaluationIssues.push({ stage: "coordinated", error: err.message });
      setStageVerdict(projectId, versionId, "coordinated_physical", "incomplete");
      coordinatedDiagnostics = { ...coordinatedDiagnostics, status: "incomplete", error: err.message };
    }
    // COORDINATED-SEARCH TIMING: always recorded — completed, skipped, or
    // recoverable failure — so the stage is present in run-history metrics
    // for every normal completed run, including when the search was skipped.
    coordinatedDiagnostics.elapsedMs ??= performance.now() - coordinatedStarted;
    metrics.addStage("coordinated-search", coordinatedDiagnostics.elapsedMs || 0);
    await yieldToUI();
    if (isCancelled()) return { status: "cancelled", snapshot, bestSoFar: confirmedResults };
    if (isStale()) return { status: "stale", snapshot, message: "Design changed — optimisation result discarded", bestSoFar: confirmedResults };

    // ── Combined electronic search already ran before the placement gate ─
    // (Phase 1.7 above). Its confirmed candidates are in confirmedResults and
    // funnelCandidates. Physical stage results (seating/position rawTransfers)
    // are resolved here for the preview only — no second combined search runs.
    if (existingAuthority && confirmedResults.length) {
      const bestPositionForPreview = identifyBestPositionCandidate(confirmedResults, existingAuthority);
      if (bestPositionForPreview) {
        const positionCandidateWithTransfer = allCandidates.find(
          (c) => c.id === bestPositionForPreview.candidateId || c.finalist?.id === bestPositionForPreview.candidateId,
        );
        positionRawTransfer = positionCandidateWithTransfer?.rawTransfer || null;
      }
    }

    // ── Phase 8: Final single winner selection ───────────────────────────
    onProgress("finalising", "Finalising recommendation", 0, 1);
    setStageVerdict(projectId, versionId, "comparing", "done");
    snapshot.evaluationIncomplete=evaluationIssues.length>0;
    // FINAL SELECTION AND RECOMMENDATION: the winner rule, the objective winners
    // and the diagnostic ledger. Measured so a slow selection can be told apart
    // from a slow search.
    const selectionStarted = performance.now();
    // Physical significance: a physical candidate that only improves dB
    // within the same RP22 Level cannot be the final recommendation.
    // Electronic candidates pass through untouched.
    const selectionPool = filterPhysicalForSignificance([...confirmedResults, ...calibrationCandidates], existingAuthority);
    const selection = selectWinnerWithProtection(selectionPool, snapshot, existingAuthority);
    selection.phaseResult=phaseResult;
    selection.phaseMaterial=phaseMaterial;
    selection.phaseDiagnostics=phaseDiagnostics;
    selection.calibrationDiagnostics=calibrationDiagnostics;
    selection.evaluationIssues=evaluationIssues;
    // Terminal NON_ASSESSABLE candidate rejections (P18 F3 at/above the room
    // transition). Kept for diagnostics/history so engineering mode can show
    // the P18, transition and rejection reason. They never make the run
    // incomplete — they are not in evaluationIssues.
    selection.nonAssessableCandidates=nonAssessableRecords;
    // Preserve the exact Stage 2 canonical-job count with the completed run so
    // the saved ADI evidence can state a truthful calculation count after reopen.
    selection.canonicalJobsRun=Number.isFinite(Number(stage2Result?.canonicalJobsRun))
      ? Number(stage2Result.canonicalJobsRun)
      : null;
    selection.gainResult=gainResult;
    selection.gainMaterial=gainMaterial;
    selection.gainDiagnostics=gainDiagnostics;
    selection.seatingResult=seatingResult;
    selection.seatingMaterial=seatingMaterial;
    selection.seatingDiagnostics=seatingDiagnostics;
    selection.seatingProfile=seatingProfiler.getReport();
    selection.combinedResult=combinedResult;
    selection.combinedMaterial=combinedMaterial;
    selection.combinedDiagnostics=combinedDiagnostics;
    selection.coordinatedDiagnostics=coordinatedDiagnostics;
    selection.hierarchyGateDiagnostics=hierarchyGateDiagnostics;
    // Enrich the coordinated diagnostics with the selection evaluation outcomes
    // (validation, safety, protected-primary-seat, materiality) so the
    // persisted coordinated summary carries the full decision evidence.
    enrichCoordinatedDiagnosticsWithEvaluations(coordinatedDiagnostics, selection.evaluations);
    selection.integrationRecommendation=combinedResult?.integrationVerified ? combinedResult : null;
    // ── Canonical objective winners + diagnostic ledger ─────────────────
    // Built from canonically CONFIRMED results only. This never changes the
    // final winner rule — it exposes which candidate best serves each
    // objective and why the final recommendation was chosen.
    const objectivePool = dedupeCandidates([
      ...funnelCandidates, ...confirmedResults, ...calibrationCandidates, ...phaseCandidates,
    ]);
    // Retain every confirmed installed-layout electronic candidate, including
    // same-Level improvements below the advisory plan materiality threshold.
    selection.electronicCandidates = objectivePool.filter(c=>c?.electronicContext && !c.isCurrent);
    selection.objectives = selectCanonicalObjectives({
      candidates: objectivePool, baseline: existingAuthority,
    });
    selection.objectiveExplanation = explainFinalSelection({
      finalCandidate: selection.winner, objectives: selection.objectives,
    });
    selection.candidateLedger = buildCandidateLedger({
      candidates: objectivePool,
      proxyIndex: buildProxyIndex({
        challengers: allCandidates,
        diagnostics: { phaseDiagnostics, calibrationDiagnostics, gainDiagnostics },
      }),
      evaluations: selection.evaluations,
      objectives: selection.objectives,
      finalCandidate: selection.winner,
    });
    metrics.addStage("final-selection", performance.now() - selectionStarted);
    setStageVerdict(projectId, versionId, "preparing", "done");
    // Finalise cross-quantity audit dispositions: any candidate never
    // confirmed is not-promoted; a confirmed candidate is either selected or
    // evaluated-outranked. The snapshot attaches to the selection so a
    // completed run can be diagnosed from retained evidence.
    for (const c of allCandidates) {
      if (c?.designContext?.isCrossQuantity) crossQtyAudit.recordNotPromoted(c.id);
    }
    if (selection.winner?.isCrossQuantity) {
      crossQtyAudit.recordDisposition(selection.winner.candidateId, "selected");
    }
    const winnerId = selection.winner?.candidateId || null;
    for (const r of confirmedResults) {
      if (r?.isCrossQuantity && r.candidateId !== winnerId) {
        crossQtyAudit.recordDisposition(r.candidateId, "evaluated-outranked");
      }
    }
    selection.crossQuantityAudit = crossQtyAudit.snapshot();
    await yieldToUI();

    // BLOCKER 4: If selection is null/undefined, return NO_WINNER explicitly
    if (!selection) {
      runResult = {
        status: "complete",
        selection: {
          isCurrent: true,
          winner: null,
          message: "No verified material automatic improvement found.",
          confirmedResults,
          currentResult: existingAuthority,
          phaseResult, phaseMaterial, phaseDiagnostics,
          gainResult, gainMaterial, gainDiagnostics,
          seatingResult, seatingMaterial, seatingDiagnostics,
          coordinatedDiagnostics,
        },
        snapshot,
        confirmedResults,
        baselineParity: buildPersistedBaselineParity(baselineParity),
      };
      return runResult;
    }

    selection.calibrationTuning=selection.calibrationResult?.appliedTuning || null;
    // Compact electronic confirmation ledger: the baseline plus every canonically
    // confirmed electronic finalist, with the tested tuning, confirmed P19/P20,
    // P14 output/headroom and the individual safety-check rejection reasons.
    // Evidence only — no response curves, no acoustic recalculation.
    selection.electronicConfirmationLedger = buildElectronicConfirmationLedger(selection);

    // Stage 11B: Build per-phase exhaustion state from the unified winner
    const positionOpt = buildPositionOptimisationState(phasesRun, funnel, existingAuthority, selection.winner, theoreticalExcluded, currentPositions.length);
    if (evaluationIssues.length || calibrationDiagnostics.status === "incomplete") positionOpt.subOptimisationExhausted=false;
    selection.evaluationCounts={calibration:calibrationDiagnostics,...funnel};
    materialSubImprovementFound = positionOpt.materialSubImprovementFound;
    subOptimisationExhausted = positionOpt.subOptimisationExhausted;
    setPositionExhaustion(projectId, versionId, subOptimisationExhausted, materialSubImprovementFound, selection.winner);
    selection.positionOptimisation = positionOpt;
    selection.previewRawTransfers = {
      current: savedCurrentRawTransfer,
      seating: seatingRawTransfer,
      position: positionRawTransfer,
    };

    runResult = {
      status: "complete",
      selection,
      snapshot,
      confirmedResults,
      engineRevision: V2_ENGINE_REVISION,
      // The parity record travels WITH the result: the plan stores it so a
      // future mismatch is diagnosable and so Apply can be refused when parity
      // was never established.
      baselineParity: buildPersistedBaselineParity(baselineParity),
    };
    return runResult;
  } catch (error) {
    // AbortError = user cancellation → canonical cancelled.
    // V2RunTimeoutError / V2TimeoutError / generic Error → canonical error.
    if (error?.name === "AbortError") {
      runResult = { status: "cancelled", snapshot: null };
    } else {
      runResult = { status: "error", error: error.message, snapshot: null };
    }
    return runResult;
  } finally {
    resumePlacement();
    // ── Cleanup: no leaked timer, listener, subscription, or worker ────────
    unsubscribe();
    if (wholeRunTimer) { clearTimeout(wholeRunTimer); wholeRunTimer = null; }
    metrics.finish();
    callbacks.onRuntimeMetrics?.(metrics.toReport());
    metrics.logReport();
    // Attach runtime metrics to the result so callers can verify placement
    // fingerprint usage and Stage 2 transfer reuse without console scraping.
    if (runResult) {
      runResult.runtimeMetrics = metrics.toReport();
    }
    // ── Developer/debug optimisation diagnostics report ──────────────
    // Read-only transform of the engine's selection + diagnostics. Does NOT
    // alter the optimiser. Logged to console and attached to the run result
    // so the UI can surface it behind the SHOW_DEBUG_PANEL flag.
    try {
      const selectionForReport = runResult?.selection || null;
      if (selectionForReport) {
        const diagReport = buildOptimisationDiagnosticsReport(selectionForReport, {
          instanceIds: runResult?.snapshot?.instanceIds || [],
          runFingerprint: startFingerprint,
          runtimeMetrics: runResult?.runtimeMetrics || metrics.toReport(),
        });
        if (diagReport) {
          logOptimisationDiagnosticsReport(diagReport);
          if (runResult) runResult.optimisationDiagnostics = diagReport;
        }
      }
    } catch {
      // Diagnostics must never break the engine.
    }
    try { worker.terminate(); } catch { /* idempotent on already-terminated worker */ }
    try { confirmationPool?.terminateAll(); } catch { /* pool already gone */ }
  }
}