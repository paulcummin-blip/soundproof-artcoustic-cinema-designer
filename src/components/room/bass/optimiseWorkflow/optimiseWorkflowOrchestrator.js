// optimiseWorkflowOrchestrator.js
// Orchestration logic for the unified Optimise & Calculate workflow.
//
// This module wraps the EXISTING V2 optimisation engine (runImproveBassV2)
// without modifying it. It replicates the essential Stage 2 lifecycle
// management from ImproveBassResponseV2.handleStart so the new workflow can
// trigger the optimisation programmatically.
//
// After the V2 engine returns, this module:
//   1. Extracts per-stage results via buildStageResults
//   2. Auto-applies calibration tuning (phase + delay + gain) from the winner
//   3. Identifies optional user-decision recommendations (positions, seating)
//
// The engine, calculations, RP22 grading, and publication are NOT changed.

import { electronicContext } from "./electronicApplication.js";
import { runImproveBassV2 } from "../improveBassV2/improveBassV2Engine";
import {
  startImproveBassV2,
  setAwaitingStage2,
  updateProgress,
  setBestSoFar,
  setWinner,
  setRuntimeMetrics,
  setOptimisationDiagnostics,
  setCancelled,
  setStale,
  setError,
  isCancelRequested,
} from "../improveBassV2/improveBassV2Store";
import { requestBassHeavyAction, cancelBassHeavyAction } from "../bassHeavyActionStore";
import { isStage2ReadyForConsumption, waitForStage2Terminal } from "../improveBassV2/stage2LifecycleOrchestrator";
import { getStage2State, subscribeStage2 } from "../stage2/stage2PlacementStore";
import { buildStageResults } from "../improveBassV2/improveBassV2StageAuthority";
import { applyCalibrationTuning, buildCalibrationChangeSummary } from "../improveBassV2/improveBassV2ApplyCalibration";
import { buildProvenance } from "../improveBassV2/appliedProvenance";
import { computeV2DesignFingerprint } from "../improveBassV2/improveBassV2Fingerprint";
import { buildAuthoritativeRspPosition } from "../authoritativeRspPosition";
import { normalisePhaseControlDeg } from "../../../../bass/core/subwooferPhaseControl";
import { classifyOptimisationStage } from "./optimisationStageClassifier";
import { generateRecommendation } from "@/components/recommendationEngine";
import { publishRecommendation } from "@/components/recommendationEngine";
import { identifyProblem } from "@/components/recommendationEngine/recommendationProblem";
import { classifyCorrectability } from "../improveBassV2/correctabilityClassifier";
import { extractEligibleCrossQuantityScope } from "./crossQuantityScope";
import { isCalibrationOnlyResult } from "./calibrationIdentityGuard.js";

/**
 * Run the V2 optimisation engine and return the selection result.
 *
 * This replicates the essential logic from ImproveBassResponseV2.handleStart:
 *   - Stage 2 lifecycle (reuse or request + wait)
 *   - runImproveBassV2 call with correct params
 *   - Result handling (winner, error, etc.)
 *
 * A caller that saves its own evaluated plan (the evidence-only Optimisation
 * Plan run) may pass deferRecommendationPublication: true, so the ONE
 * publication of the recommendation is made by the saving step — with the plan
 * attached — instead of twice in a row against the same result snapshot. The
 * fingerprint the run itself would have used is handed back on the result, so
 * the saving step can still preserve a write to a different snapshot when the
 * two keys genuinely differ. Every other caller is unchanged.
 *
 * @param {object} opts
 * @returns {Promise<object>} { status, selection, runtimeMetrics, optimisationDiagnostics }
 */
export async function runOptimisation(opts) {
  const {
    projectId,
    versionId,
    // The run's own identity, minted when the designer started it. Every timing
    // the engine records carries it, so the Stage 2 wait, the search and the
    // saved plan reconcile as one run.
    runId = null,
    deferRecommendationPublication = false,
    shared,
    subwooferInstances,
    roomDims,
    seatingPositions,
    frontSubsCfg,
    rearSubsCfg,
    amplifierPowerPerSubW,
    subwooferBottomHeightM,
    appState,
  } = opts;

  const rspPosition = shared?.authoritative?.rspPosition || buildAuthoritativeRspPosition(
    roomDims,
    appState?.mlpY_m,
    appState?.mlpX_m,
    seatingPositions?.find(seat => seat.id === appState?.designatedRspSeatId),
  );

  const selectedSubModel = frontSubsCfg?.model || rearSubsCfg?.model || null;
  const integrationContext = shared?.authoritative?.combinedAuthorityEnabled ? {
    roomDims, seatingPositions,
    rspPosition: shared.authoritative.rspPosition,
    speakerSources: shared.authoritative.lcrSources,
    crossover: shared.authoritative.crossover,
    physics: shared.authoritative.physics,
    identity: shared.authoritative.integrationIdentity,
  } : null;

  // Derive P14 target parameters from the shared bass results
  const requested = shared?.authoritative?.requested || {};
  const authority = shared?.completedBassAuthority || {};
  const p14Params = {
    p14TargetBasis: requested.p14TargetBasis || authority.p14TargetBasis || "minimum",
    p14TargetLevel: requested.requestedLevel || requested.selectedP14Level || requested.p14TargetLevel || requested.selectedP14TargetLevel || authority.p14TargetLevel || 2,
    p14TargetDb: requested.selectedP14TargetDb || authority.p14TargetDb || 117,
    p18TargetBasis: requested.p18TargetBasis || requested.selectedP18TargetBasis || authority.p18TargetBasis || "minimum",
  };

  if (!shared?.hasCurrentResult || !rspPosition || !selectedSubModel) {
    return { status: "error", error: "Bass calculation is not ready — calculate parameter results first." };
  }

  const snapshot = {
    subwooferInstances,
    roomDims,
    selectedSubModel,
    currentAuthority: shared?.completedBassAuthority,
    p14TargetBasis: p14Params.p14TargetBasis,
    p14TargetLevel: p14Params.p14TargetLevel,
    p14TargetDb: p14Params.p14TargetDb,
    p18TargetBasis: p14Params.p18TargetBasis,
  };

  const startFingerprint = (() => {
    try {
      return computeV2DesignFingerprint({
        subwooferInstances, roomDims, seatingPositions, rspPosition, selectedSubModel, integrationContext,
        p14TargetBasis: p14Params.p14TargetBasis, p14TargetLevel: p14Params.p14TargetLevel,
        p14TargetDb: p14Params.p14TargetDb, p18TargetBasis: p14Params.p18TargetBasis,
        amplifierPowerPerSubW: amplifierPowerPerSubW || frontSubsCfg?.amplifierPowerW || 0,
      });
    } catch { return null; }
  })();

  // ── Stage 2 lifecycle: reuse or request ──
  const stage2StartedAt = typeof performance !== "undefined" ? performance.now() : Date.now();
  let stage2Result = getStage2State(projectId, versionId);
  let placementFingerprint = stage2Result?.placementFingerprint;
  let stage2Terminal = null;

  const selectedQuantity = (Array.isArray(subwooferInstances) ? subwooferInstances : [])
    .filter((instance) => instance?.enabled !== false).length;
  const reusedStage2 = isStage2ReadyForConsumption(stage2Result, selectedQuantity);
  if (!reusedStage2) {
    if (!shared.cacheKey) {
      return { status: "error", error: "Bass result is not ready — calculate parameter results first." };
    }

    setAwaitingStage2(projectId, versionId, snapshot);
    // The ADI optimisation consumes only the installed quantity's placement
    // result, so only that quantity is studied (all its families/confirmations run).
    const stage2Request = requestBassHeavyAction(projectId, versionId, "optimise", shared.cacheKey, {
      selectedQuantityOnly: [1, 2, 3, 4].includes(selectedQuantity),
    });

    const getCurrentFingerprint = () => {
      if (opts.superseded?.()) return "superseded";
      try {
        return computeV2DesignFingerprint({
          subwooferInstances, roomDims, seatingPositions, rspPosition, selectedSubModel, integrationContext,
          p14TargetBasis: p14Params.p14TargetBasis, p14TargetLevel: p14Params.p14TargetLevel,
          p14TargetDb: p14Params.p14TargetDb, p18TargetBasis: p14Params.p18TargetBasis,
          amplifierPowerPerSubW: amplifierPowerPerSubW || frontSubsCfg?.amplifierPowerW || 0,
        });
      } catch { return null; }
    };

    const waitResult = await waitForStage2Terminal(projectId, versionId, {
      requestId: stage2Request?.requestId,
      runId,
      isCancelled: () => isCancelRequested(projectId, versionId),
      getCurrentFingerprint,
      startFingerprint,
    });

    stage2Terminal = waitResult.diagnostics;
    const waitedMetrics = {
      runId, totalWallClockMs: 0,
      stageSpans: { "stage2-wait": performance.now() - stage2StartedAt },
      counts: {}, workerCalls: [],
      stage2: waitResult.diagnostics?.stage2?.runtimeDiagnostics || null,
      stage2Terminal: waitResult.diagnostics,
    };
    opts.onRuntimeMetrics?.(waitedMetrics);
    if (waitResult.status === "cancelled") {
      setCancelled(projectId, versionId);
      return { status: "cancelled", reason: waitResult.reason || null, error: waitResult.error || null, runtimeMetrics: waitedMetrics };
    }
    if (waitResult.status === "stale") {
      setStale(projectId, versionId, waitResult.message);
      return { status: "stale", error: waitResult.message, runtimeMetrics: waitedMetrics };
    }
    if (waitResult.status === "error" || waitResult.status === "timeout") {
      setError(projectId, versionId, waitResult.error);
      return { status: "error", error: waitResult.error, runtimeMetrics: waitedMetrics };
    }

    stage2Result = waitResult.stage2;
    placementFingerprint = waitResult.stage2?.placementFingerprint;
  }

  // THE STAGE 2 WAIT — acquisition or waiting for the placement result this run
  // consumes. Measured on its own so it can never be mistaken for search time.
  const stage2WaitMs = (typeof performance !== "undefined" ? performance.now() : Date.now()) - stage2StartedAt;

  // ── Cross-quantity scope ─────────────────────────────────────────────
  // The eligible 1/2/4 quantities whose Stage 2 canonical evaluation produced
  // at least one physically valid, non-terminal, evidence-complete finalist.
  // These let V2 evaluate a different-quantity candidate (e.g. a 4-sub
  // finalist from a 2-sub installed baseline) WITHOUT modifying the installed
  // instances. Each candidate carries its own design context (synthetic source
  // IDs, geometry, tuning) so the confirmed result belongs to the candidate,
  // never to the installed design. Read-only: no Stage 1/2 search is triggered.
  const crossQuantityQuantities = extractEligibleCrossQuantityScope(stage2Result, selectedQuantity);

  // ── Compute correctability BEFORE the optimisation ──
  // The Physical Recoverability Assessment is the authoritative input to the
  // EQ optimisation. It determines whether EQ is physically appropriate before
  // the search begins. The legacy protection modules consume this result
  // instead of independently deciding whether EQ is permitted.
  let correctabilityAssessment = null;
  try {
    const baseline = shared?.optimisationResult || null;
    if (baseline) {
      const problem = identifyProblem(baseline, {
        p14TargetDb: p14Params.p14TargetDb,
        p18TargetHz: null,
      });
      correctabilityAssessment = classifyCorrectability(
        problem,
        baseline,
        { p14TargetDb: p14Params.p14TargetDb },
      );
    }
  } catch {
    // Correctability classification failure is non-fatal.
  }

  // ── Continue into V2 finalist/local optimisation ──
  startImproveBassV2(projectId, versionId, snapshot);

  const params = {
    runId,
    stage2WaitMs,
    subwooferInstances,
    roomDims,
    seatingPositions,
    rspPosition,
    selectedSubModel,
    amplifierPowerPerSubW: amplifierPowerPerSubW || frontSubsCfg?.amplifierPowerW || 0,
    subwooferBottomHeightM,
    frontOrientation: frontSubsCfg?.orientation ?? null,
    rearOrientation: rearSubsCfg?.orientation ?? null,
    p14TargetBasis: p14Params.p14TargetBasis,
    p14TargetLevel: p14Params.p14TargetLevel,
    p14TargetDb: p14Params.p14TargetDb,
    p18TargetBasis: p14Params.p18TargetBasis,
    currentAuthority: shared?.completedBassAuthority,
    currentCanonicalResult: shared?.optimisationResult,
    currentSources: shared?.authoritative?.sources,
    liveCacheKey: shared?.cacheKey,
    stage2Result,
    placementFingerprint,
    correctabilityAssessment,
    integrationContext,
    crossQuantityQuantities,
    manualRspX_m:appState?.manualRspX_m??null,manualRspY_m:appState?.manualRspY_m??null,
    rspMode: appState?.rspMode || null,
    designatedRspSeatId: appState?.designatedRspSeatId || null,
  };

  let runtimeMetrics = null;
  const callbacks = {
    onRuntimeMetrics: report => {
      runtimeMetrics = { ...report, stage2Terminal, stage2: reusedStage2 ? { reused: true } : stage2Result?.runtimeDiagnostics || null };
      opts.onRuntimeMetrics?.(runtimeMetrics);
    },
    onProgress: (phase, label, current, total) => {
      updateProgress(projectId, versionId, phase, label, current, total);
    },
    isCancelled: () => isCancelRequested(projectId, versionId),
    onBestSoFar: (bestSoFar) => {
      setBestSoFar(projectId, versionId, bestSoFar);
    },
    getCurrentFingerprint: () => {
      if (opts.superseded?.()) return "superseded";
      try {
        return computeV2DesignFingerprint({
          subwooferInstances, roomDims, seatingPositions, rspPosition, selectedSubModel, integrationContext,
          p14TargetBasis: p14Params.p14TargetBasis, p14TargetLevel: p14Params.p14TargetLevel,
          p14TargetDb: p14Params.p14TargetDb, p18TargetBasis: p14Params.p18TargetBasis,
          amplifierPowerPerSubW: amplifierPowerPerSubW || frontSubsCfg?.amplifierPowerW || 0,
        });
      } catch { return null; }
    },
  };

  try {
    const result = await runImproveBassV2(projectId, versionId, params, callbacks);
    if (opts.superseded?.()) {
      setStale(projectId, versionId, "Design changed during optimisation");
      return { status: "stale", runtimeMetrics: runtimeMetrics || result.runtimeMetrics };
    }
    result.runtimeMetrics = runtimeMetrics || result.runtimeMetrics;
    result.inputIdentityAuthority = startFingerprint;
    result.electronicContext = electronicContext(params);

    if (result.status === "cancelled") {
      // V2 engine cancelled is always user-initiated (AbortError from cancelRequested).
      result.reason = result.reason || "user-cancel";
      setCancelled(projectId, versionId);
    } else if (result.status === "blocked") {
      // No completed production baseline for the live design: the run stopped
      // before any evaluation. Terminal, with the reason stated.
      setError(projectId, versionId, result.error);
    } else if (result.status === "stale") {
      setStale(projectId, versionId, result.message);
    } else if (result.status === "error") {
      setError(projectId, versionId, result.error);
    } else if (result.status === "complete") {
      const selection = result.selection;

      // ── Compute correctability classification ──────────────────────
      // The optimiser owns correctability. The classification is computed
      // from the baseline result and design objectives, then attached to
      // the selection as the authoritative correctability output.
      // ADI consumes this classification and restates it — it never
      // classifies independently.
      if (selection) {
        try {
          const baseline = selection.currentResult || null;
          const problem = identifyProblem(baseline, {
            p14TargetDb: p14Params.p14TargetDb,
            p18TargetHz: null,
          });
          selection.correctabilityClassification = classifyCorrectability(
            problem,
            baseline,
            { p14TargetDb: p14Params.p14TargetDb },
          );
          selection.noMaterialImprovement = !selection.winner;
        } catch {
          // Correctability classification failure is non-fatal.
        }
      }

      if (!selection) {
        setWinner(projectId, versionId, {
          isCurrent: true,
          winner: null,
          message: "No verified material automatic improvement found.",
          confirmedResults: result.confirmedResults || [],
          currentResult: null,
        });
      } else {
        setWinner(projectId, versionId, {
          ...selection,
          // The cross-quantity audit resolver searches EVERY confirmed candidate
          // (including evaluated-outranked ones the ranking subset drops).
          // selection.confirmedResults is the ranking-filtered subset used by
          // rankRecommendations; the engine's top-level result.confirmedResults
          // is the full set. Carry the full set on the winner so a receipt
          // reference resolves to its canonical P19/P20 evidence.
          confirmedResults: result.confirmedResults || selection.confirmedResults || [],
          applyFingerprint: startFingerprint,
          applyCandidateId: selection.winner?.candidateId ?? null,
          applyCalibrationId: selection.calibrationResult?.candidateId ?? null,
        });
      }

      // ── Generate and persist the Recommendation Engine output ──────
      // The Recommendation Engine is a pure reasoning layer that consumes
      // the optimiser's selection and produces a structured recommendation
      // object. It never recalculates engineering — it interprets existing
      // results. The output is persisted alongside the canonical bass result.
      //
      // The recommendation is published with the PRE-auto-apply fingerprint
      // here. The caller (OptimiseAndCalculate) will re-publish it with the
      // POST-recalculation fingerprint after the auto-apply + recalculate
      // phases complete, so the recommendation survives a page refresh
      // against the current (final) fingerprint.
      let generatedRecommendation = null;
      try {
        generatedRecommendation = generateRecommendation(selection, {
          context: {
            p14TargetDb: p14Params.p14TargetDb,
            p18TargetHz: null, // P18 target Hz not directly available here
            subwooferCount: subwooferInstances?.filter((s) => s.enabled !== false).length || 0,
            roomDims,
          },
        });
        const resultFingerprint = shared?.completedBassAuthority?.contract?.job?.resultFingerprint
          || shared?.completedBassAuthority?.currentFingerprint
          || null;
        if (resultFingerprint && generatedRecommendation) {
          result.recommendationPublication = {
            fingerprint: resultFingerprint,
            recommendation: generatedRecommendation,
          };
        }
        if (deferRecommendationPublication !== true && resultFingerprint) {
          publishRecommendation(projectId, versionId, generatedRecommendation, resultFingerprint);
        }
      } catch {
        // Recommendation generation failure is non-fatal — the optimiser
        // result is still valid. The recommendation is a reasoning layer,
        // not a calculation.
      }
      // Attach to the result so the caller can re-publish after recalculation.
      result.recommendation = generatedRecommendation;
    }

    if (result.runtimeMetrics) {
      setRuntimeMetrics(projectId, versionId, result.runtimeMetrics);
    }
    if (result.optimisationDiagnostics) {
      setOptimisationDiagnostics(projectId, versionId, result.optimisationDiagnostics);
    }

    return result;
  } catch (err) {
    setError(projectId, versionId, err.message);
    return { status: "error", error: err.message, runtimeMetrics };
  }
}

/**
 * Extract the calibration tuning from the V2 selection winner.
 *
 * The winner may be a calibration-only candidate, a position+calibration
 * combined candidate, or a seating+calibration combined candidate. In all
 * cases, the winner's `appliedTuning` contains the combined phase+delay+gain
 * tuning. We auto-apply ONLY the tuning (not positions or seating).
 *
 * @param {object} selection - V2 engine selection (state.winner)
 * @returns {Array|null} the appliedTuning array, or null if no calibration
 */
export function extractCalibrationTuning(selection) {
  if (!selection) return null;
  const winner = selection.winner;
  if (!winner) return null;
  // P0-1 GUARD: any candidate whose tuning was derived from a different
  // physical configuration — moved seating, moved subwoofers, a different
  // subwoofer quantity, or a coordinated combination — must never have its
  // tuning auto-applied to the installed design. The tuning was optimised for
  // a geometry the installed design does not share, so applying it would
  // produce a different acoustic result than the one that was canonically
  // confirmed. Genuine calibration-only candidates (delay, gain, polarity,
  // phase, and the calibration-only combined retune on Current geometry) pass.
  if (!isCalibrationOnlyResult(winner)) return null;
  const tuning = winner.appliedTuning || winner.tuning || [];
  return Array.isArray(tuning) && tuning.length > 0 ? tuning : null;
}

/**
 * Build the auto-apply summary from the V2 selection.
 *
 * @param {object} selection - V2 engine selection
 * @param {Array} currentInstances - current subwooferInstances
 * @returns {object} { tuning, changeSummary, hasPositions, hasSeating, winnerResult, stageResults }
 */
export function buildAutoApplySummary(selection, currentInstances) {
  if (!selection) {
    return { tuning: null, changeSummary: null, hasPositions: false, hasSeating: false, winnerResult: null, stageResults: null };
  }

  const stageResults = buildStageResults(selection);
  const winner = selection.winner;
  const tuning = extractCalibrationTuning(selection);
  // Physical recommendations must use their own canonically confirmed stage
  // result. The overall calibration winner can carry the current coordinates,
  // which previously produced a false “Move subwoofers” Apply card even when
  // the position stage reported no material improvement.
  const safePhysicalClassifications = new Set([
    "IMPROVES_BOTH",
    "IMPROVES_P19",
    "IMPROVES_P20",
  ]);
  const positionClassification = classifyOptimisationStage(
    selection.currentResult,
    stageResults?.subPositions?.result,
  );
  const seatingClassification = classifyOptimisationStage(
    selection.currentResult,
    stageResults?.seating?.result,
  );
  const hasPositions = stageResults?.subPositions?.verdict === "improvement"
    && safePhysicalClassifications.has(positionClassification);
  const hasSeating = stageResults?.seating?.verdict === "improvement"
    && safePhysicalClassifications.has(seatingClassification);

  let changeSummary = null;
  if (tuning) {
    try {
      changeSummary = buildCalibrationChangeSummary(currentInstances, tuning);
    } catch {
      changeSummary = null;
    }
  }

  return { tuning, changeSummary, hasPositions, hasSeating, winnerResult: winner, stageResults };
}

/**
 * Auto-apply calibration tuning to subwooferInstances.
 *
 * @param {Array} currentInstances - current subwooferInstances
 * @param {Array} tuning - appliedTuning from the winner
 * @param {function} commitInstances - state commit function
 * @param {string} fingerprint - design fingerprint for provenance
 * @returns {Array|null} the new instances, or null if nothing to apply
 */
export function autoApplyCalibration(currentInstances, tuning, commitInstances, fingerprint) {
  if (!Array.isArray(tuning) || tuning.length === 0 || !commitInstances) return null;

  const provenance = buildProvenance("calibration", "auto-optimise", fingerprint, fingerprint);
  const next = applyCalibrationTuning(currentInstances, tuning, provenance);
  commitInstances(next, {
    front: { placementMode: "manual", isManual: true },
    rear: { placementMode: "manual", isManual: true },
  });
  return next;
}

/**
 * Check whether the V2 selection has any calibration improvement.
 */
export function hasCalibrationImprovement(stageResults) {
  if (!stageResults) return false;
  return stageResults.phase?.verdict === "improvement"
    || stageResults.delay?.verdict === "improvement"
    || stageResults.gain?.verdict === "improvement";
}

/**
 * Check whether the V2 selection has any position or seating recommendation.
 */
export function hasPhysicalRecommendations(autoApplySummary) {
  if (!autoApplySummary) return false;
  return autoApplySummary.hasPositions || autoApplySummary.hasSeating;
}