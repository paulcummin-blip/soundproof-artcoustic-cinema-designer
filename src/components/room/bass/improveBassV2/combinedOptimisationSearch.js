// combinedOptimisationSearch.js
// Combined optimisation phase for Improve Bass Response V2.
//
// PRINCIPLE: Reuse existing work. Do NOT rerun Stage 1 or modal simulation.
// Uses saved rawTransfers from Current, best seating, and best position to
// retune FULL calibration (phase → delay → gain chained) and canonically
// confirm combined candidates.
//
// CANDIDATE BUDGET (max 3 canonical confirmations):
//   1. Calibration-only combined (phase + delay + gain retuned together on Current)
//      — ALWAYS attempted when Current's rawTransfer exists. Does NOT require
//        a useful position candidate.
//   2. Calibration + seating (retuned on seating geometry)
//      — Only if seating is material.
//   3. Position + retuned calibration (retuned on position geometry, including phase)
//      — Only if position is useful.
//
// NO ACOUSTIC MATH CHANGED: Uses existing grouped-phase, grouped-delay,
// grouped-gain, and confirmation worker calls. No new equations or scaling.

import { runInWorker } from "./improveBassV2WorkerLifecycle.js";
import { effectiveConfigurationKey, validateCandidateForRun } from "./confirmedCandidateValidity.js";
import { compareZeroFailFirst } from "./zeroFailOptimiser.js";
import { isMaterialImprovement } from "./materialityGate.js";
import { readEscalationLevels } from "./nonIntrusiveHierarchyGate.js";

const COMBINED_BUDGET_MS = 15000;
const MAX_COMBINED_CONFIRMATIONS = 3;

/**
 * Identify the best position candidate from confirmed results.
 * Uses zero-fail-first ordering (fewer failing seats first, then grade).
 */
export function identifyBestPositionCandidate(confirmedResults, existingAuthority) {
  if (!confirmedResults?.length || !existingAuthority) return null;
  const positionResults = confirmedResults.filter(
    (r) => r?.isPositionCandidate && r.candidateKind !== "current",
  );
  if (!positionResults.length) return null;
  // Only canonically confirmed, practical placement results with valid level
  // evidence may represent a qualifying placement. An impractical, rejected or
  // stale candidate must not open the seating gate — and a candidate without
  // canonical P19/P20 levels is not evidence of a qualifying placement.
  const qualifying = positionResults.filter((r) => {
    if (!r) return false;
    if (r.practical === false) return false;
    const levels = readEscalationLevels(r);
    return levels.p19Rsp != null && levels.p20Primary != null;
  });
  if (!qualifying.length) return null;
  return qualifying.slice().sort((a, b) => compareZeroFailFirst(a, b))[0];
}

/**
 * Identify the best calibration candidate (delay/phase/gain) from confirmed results.
 */
export function identifyBestCalibrationCandidate(confirmedResults, existingAuthority) {
  if (!confirmedResults?.length || !existingAuthority) return null;
  const calResults = confirmedResults.filter(
    (r) => r?.candidateKind === "calibration" || r?.candidateKind === "phase" || r?.candidateKind === "gain",
  );
  if (!calResults.length) return null;
  return calResults.slice().sort((a, b) => compareZeroFailFirst(a, b))[0];
}

/**
 * Retune full calibration (phase → delay → gain) on a rawTransfer.
 * Chains the searches so each builds on the previous result — individually
 * optimal values are NOT assumed to remain optimal when combined.
 *
 * Returns the final combined tuning (or the baseline if no improvement found).
 */
export async function retuneFullCalibration(ctx, rawTransfer, baseline) {
  const { worker, controller, isStale, metrics, subwooferInstances, roomDims } = ctx;
  if (!rawTransfer?.perSourcePerSeatComplexTransfers?.length || !baseline?.length) return null;

  let tuning = baseline;

  // 1. Phase search (grouped all-pass at 80 Hz)
  try {
    const t0 = performance.now();
    const phaseSearch = await runInWorker(worker, "grouped-phase", {
      rawTransfer, instances: subwooferInstances, roomDims, effectiveBaseline: tuning,
    }, controller.signal);
    metrics.recordWorkerCall("grouped-phase", "combined-retune-phase", performance.now() - t0, false,
      { startedAt: t0, endedAt: performance.now() });
    if (isStale()) return null;
    const phaseTuning = phaseSearch?.candidates?.[0]?.tuning;
    if (phaseTuning) tuning = phaseTuning;
  } catch (err) {
    if (err?.name === "AbortError") throw err;
    // Phase search may be skipped (no differential phase applicable) — continue
  }

  // 2. Delay search (with phase tuning as baseline)
  try {
    const t0 = performance.now();
    const delaySearch = await runInWorker(worker, "grouped-delay", {
      rawTransfer, instances: subwooferInstances, roomDims, effectiveBaseline: tuning,
    }, controller.signal);
    metrics.recordWorkerCall("grouped-delay", "combined-retune-delay", performance.now() - t0, false,
      { startedAt: t0, endedAt: performance.now() });
    if (isStale()) return null;
    const delayTuning = delaySearch?.candidates?.[0]?.tuning;
    if (delayTuning) tuning = delayTuning;
  } catch (err) {
    if (err?.name === "AbortError") throw err;
  }

  // 3. Gain search (with delay tuning as baseline)
  try {
    const t0 = performance.now();
    const gainSearch = await runInWorker(worker, "grouped-gain", {
      rawTransfer, instances: subwooferInstances, roomDims, effectiveBaseline: tuning,
    }, controller.signal);
    metrics.recordWorkerCall("grouped-gain", "combined-retune-gain", performance.now() - t0, false,
      { startedAt: t0, endedAt: performance.now() });
    if (isStale()) return null;
    const gainTuning = gainSearch?.candidates?.[0]?.tuning;
    if (gainTuning) tuning = gainTuning;
  } catch (err) {
    if (err?.name === "AbortError") throw err;
  }

  return tuning;
}

/**
 * Canonically confirm a combined candidate. Returns the validation check.
 */
export async function confirmCombinedCandidate(ctx, rawTransfer, tuning, candidateInfo, kind) {
  const { worker, controller, isStale, bindConfirmation, validationContext,
    p14TargetBasis, p14TargetLevel, p14TargetDb, p18TargetBasis } = ctx;

  const confirmStarted = performance.now();
  const job = {
    rawTransfer, tuning, tuningVariant: "delay-polarity-trim",
    p14TargetBasis, p14TargetLevel, p14TargetDb, p18TargetBasis,
  };
  const response = ctx.confirmationPool
    ? await ctx.confirmationPool.runConfirmation(job, controller.signal)
    : await runInWorker(worker, "confirmation", job, controller.signal);
  ctx.metrics?.recordWorkerCall("confirmation", "combined:" + (candidateInfo?.candidateOrigin || "candidate"),
    performance.now() - confirmStarted, false,
    { startedAt: confirmStarted, endedAt: performance.now(), tuning, transferKey: ctx.transferKey || "combined" });
  if (isStale()) return null;
  if (!response) return null;

  const bound = bindConfirmation(response, tuning, candidateInfo, kind);
  return validateCandidateForRun(bound, validationContext);
}

/**
 * Run the combined optimisation phase.
 *
 * @param {object} ctx - engine context
 * @returns {object} { combinedCandidates, combinedDiagnostics }
 */
export async function runCombinedOptimisation(ctx) {
  const {
    confirmedResults,
    existingAuthority,
    snapshot,
    worker,
    controller,
    isCancelled,
    isStale,
    onProgress,
    onBestSoFar,
    metrics,
    bindConfirmation,
    validationContext,
    p14TargetBasis, p14TargetLevel, p14TargetDb, p18TargetBasis,
    roomDims, subwooferInstances, rspPosition,
    seatingResult, seatingMaterial,
    seatingRawTransfer,
    currentRawTransfer,
    effectiveBaseline,
    positionRawTransfer,
    combinedStartTime,
  } = ctx;

  if (ctx.integrationContext) {
    onProgress("combining", "Optimising crossover, gain, delay and phase together", 0, 1);
    const started = performance.now();
    const search = await runInWorker(worker, "crossover-integration", {
      rawTransfer: currentRawTransfer, effectiveBaseline,
      mirrorContext: {instances:subwooferInstances,roomDims,seatingPositions:ctx.integrationContext.seatingPositions,integrationContext:ctx.integrationContext},
      p14TargetBasis, p14TargetLevel, p14TargetDb, p18TargetBasis,
    }, controller.signal, { timeoutMs: 120000 });
    metrics.recordWorkerCall("crossover-integration", "joint-integration", performance.now() - started, false,
      { startedAt: started, endedAt: performance.now() });
    const d = search?.diagnostics || {};
    for (const [key, value] of Object.entries({
      "crossover-screening": d.crossoverScreeningMs, "joint-electronic-search": d.jointSearchMs,
      "candidate-refinement": d.refinementMs, "integration-baseline-confirmation": d.baselineMs,
      "integration-final-confirmations": d.confirmationMs,
    })) if (Number.isFinite(value)) metrics.addStage(key, value);
    metrics.recordCounts({
      crossoverCandidates: d.crossoverCandidates || 0, jointCandidates: d.jointCandidates || 0,
      refinementCandidates: d.refinementCandidates || 0, integrationCanonicalConfirmations: d.confirmed || 0,
      duplicateCandidatesAvoided: d.duplicateCandidatesAvoided || 0,
    });
    if (isStale() || isCancelled()) return { combinedCandidates: [], diagnostics: { status: "stale" } };
    const combinedCandidates = [];
    for (const [index, candidate] of (search?.candidates || []).entries()) {
      const bound = bindConfirmation(candidate, candidate.appliedTuning, { candidateOrigin: "combined-integration" }, "calibration");
      const check = validateCandidateForRun(bound, validationContext);
      if (!check.valid) continue;
      const result = { ...check.result, candidateId: "combined-integration-" + index, candidateOrigin: "combined",
        combinedFrom: { crossover: true, phaseRetuned: true, delayRetuned: true, gainRetuned: true } };
      combinedCandidates.push(result);
      onBestSoFar({ result, candidate: { candidateOrigin: "combined" } });
    }
    return { combinedCandidates, diagnostics: { ...search.diagnostics, tested: search.diagnostics?.screened,
      valid: combinedCandidates.length, baseline: search.baseline } };
  }

  const diagnostics = {
    status: "incomplete",
    tested: 0,
    confirmed: 0,
    valid: 0,
    invalid: 0,
    budgetExceeded: false,
    options: [],
    candidatesBuilt: [],
  };
  const combinedCandidates = [];
  const elapsed = () => Date.now() - combinedStartTime;

  const retuneCtx = { worker, controller, isStale, metrics, subwooferInstances, roomDims };
  const confirmCtx = { worker, controller, isStale, bindConfirmation, validationContext, metrics,
    p14TargetBasis, p14TargetLevel, p14TargetDb, p18TargetBasis };

  // ═══════════════════════════════════════════════════════════════════════
  // 1. CALIBRATION-ONLY COMBINED (always, if Current's rawTransfer exists)
  //    Retunes phase + delay + gain TOGETHER on Current's saved rawTransfer.
  //    Does NOT require a useful position candidate.
  // ═══════════════════════════════════════════════════════════════════════
  if (
    currentRawTransfer?.perSourcePerSeatComplexTransfers?.length &&
    effectiveBaseline?.length &&
    existingAuthority
  ) {
    onProgress("combining", "Retuning full calibration on current positions", 0, 3);
    if (isCancelled()) return { combinedCandidates: [], diagnostics: { ...diagnostics, status: "cancelled" } };
    if (isStale()) return { combinedCandidates: [], diagnostics: { ...diagnostics, status: "stale" } };

    try {
      const combinedTuning = await retuneFullCalibration(retuneCtx, currentRawTransfer, effectiveBaseline);
      if (isStale()) return { combinedCandidates: [], diagnostics: { ...diagnostics, status: "stale" } };
      diagnostics.tested++;

      if (combinedTuning && !isCancelled() && !isStale() && elapsed() < COMBINED_BUDGET_MS) {
        const check = await confirmCombinedCandidate(confirmCtx, currentRawTransfer, combinedTuning,
          { candidateOrigin: "combined-calibration" }, "calibration");
        diagnostics.confirmed++;
        if (check?.valid) {
          const result = check.result;
          result.candidateKind = "calibration";
          result.candidateId = "combined-calibration";
          result.candidateOrigin = "combined";
          result.combinedFrom = { calibrationOnly: true, phaseRetuned: true, delayRetuned: true, gainRetuned: true };
          combinedCandidates.push(result);
          diagnostics.valid++;
          diagnostics.candidatesBuilt.push("calibration-only");
          onBestSoFar({ result, candidate: { candidateOrigin: "combined" } });
        } else if (check) {
          if (check.nonAssessable) {
            diagnostics.options.push({ stage: "confirm-cal-only", nonAssessable: true, reason: check.reason, achievedP18Hz: check.achievedP18Hz, transitionHz: check.transitionHz });
          } else {
            diagnostics.invalid++;
            diagnostics.options.push({ stage: "confirm-cal-only", issues: check.issues });
          }
        }
      }
    } catch (err) {
      if (err?.name === "AbortError") throw err;
      diagnostics.options.push({ stage: "calibration-only", error: err.message });
    }
  }

  // ═══════════════════════════════════════════════════════════════════════
  // 2. CALIBRATION + SEATING (if seating is material)
  //    Retunes full calibration on the SEATING rawTransfer (not Current's).
  //    Does NOT require a useful position candidate.
  // ═══════════════════════════════════════════════════════════════════════
  if (
    seatingMaterial?.material &&
    seatingResult &&
    seatingRawTransfer?.perSourcePerSeatComplexTransfers?.length &&
    elapsed() < COMBINED_BUDGET_MS - 5000 &&
    combinedCandidates.length < MAX_COMBINED_CONFIRMATIONS &&
    existingAuthority
  ) {
    onProgress("combining", "Retuning calibration on seating geometry", 1, 3);
    if (isCancelled()) return { combinedCandidates, diagnostics: { ...diagnostics, status: "cancelled" } };
    if (isStale()) return { combinedCandidates, diagnostics: { ...diagnostics, status: "stale" } };

    try {
      // Retune on the SEATING rawTransfer — do NOT reuse Current's calibration blindly
      const combinedTuning = await retuneFullCalibration(retuneCtx, seatingRawTransfer, effectiveBaseline);
      if (isStale()) return { combinedCandidates, diagnostics: { ...diagnostics, status: "stale" } };
      diagnostics.tested++;

      if (combinedTuning && !isCancelled() && !isStale() && elapsed() < COMBINED_BUDGET_MS) {
        const check = await confirmCombinedCandidate(confirmCtx, seatingRawTransfer, combinedTuning,
          { candidateOrigin: "combined-calibration-seating" }, "calibration");
        diagnostics.confirmed++;
        if (check?.valid) {
          const result = check.result;
          result.candidateKind = "calibration";
          result.candidateId = "combined-cal-seating";
          result.candidateOrigin = "combined-calibration-seating";
          result.seatingOffsetMm = seatingResult.seatingOffsetMm;
          result.seatingPositions = seatingResult.seatingPositions;
          result.combinedFrom = {
            calibrationRetuned: true,
            phaseRetuned: true,
            seatingOffsetMm: seatingResult.seatingOffsetMm,
          };
          combinedCandidates.push(result);
          diagnostics.valid++;
          diagnostics.candidatesBuilt.push("calibration-seating");
          onBestSoFar({ result, candidate: { candidateOrigin: "combined" } });
        } else if (check) {
          if (check.nonAssessable) {
            diagnostics.options.push({ stage: "confirm-cal-seating", nonAssessable: true, reason: check.reason, achievedP18Hz: check.achievedP18Hz, transitionHz: check.transitionHz });
          } else {
            diagnostics.invalid++;
            diagnostics.options.push({ stage: "confirm-cal-seating", issues: check.issues });
          }
        }
      }
    } catch (err) {
      if (err?.name === "AbortError") throw err;
      diagnostics.options.push({ stage: "cal-seating", error: err.message });
    }
  }

  // ═══════════════════════════════════════════════════════════════════════
  // 3. POSITION + RETUNED CALIBRATION (if position is useful)
  //    Retunes FULL calibration (including phase) on the position rawTransfer.
  // ═══════════════════════════════════════════════════════════════════════
  const bestPosition = identifyBestPositionCandidate(confirmedResults, existingAuthority);
  const positionIsUseful = bestPosition
    ? isMaterialImprovement(existingAuthority, bestPosition).material
    : false;
  const posRawTransfer = bestPosition?.rawTransfer || positionRawTransfer;

  if (
    positionIsUseful &&
    posRawTransfer?.perSourcePerSeatComplexTransfers?.length &&
    elapsed() < COMBINED_BUDGET_MS - 5000 &&
    combinedCandidates.length < MAX_COMBINED_CONFIRMATIONS &&
    existingAuthority
  ) {
    onProgress("combining", "Retuning full calibration on best position", 2, 3);
    if (isCancelled()) return { combinedCandidates, diagnostics: { ...diagnostics, status: "cancelled" } };
    if (isStale()) return { combinedCandidates, diagnostics: { ...diagnostics, status: "stale" } };

    try {
      const positionBaseline = bestPosition.appliedTuning || effectiveBaseline;
      // Retune FULL calibration (phase + delay + gain) on the position geometry
      const combinedTuning = await retuneFullCalibration(retuneCtx, posRawTransfer, positionBaseline);
      if (isStale()) return { combinedCandidates, diagnostics: { ...diagnostics, status: "stale" } };
      diagnostics.tested++;

      if (combinedTuning && !isCancelled() && !isStale() && elapsed() < COMBINED_BUDGET_MS) {
        const check = await confirmCombinedCandidate(confirmCtx, posRawTransfer, combinedTuning,
          { ...bestPosition, candidateOrigin: "combined" }, "position");
        diagnostics.confirmed++;
        if (check?.valid) {
          const result = check.result;
          result.isPositionCandidate = true;
          result.candidateOrigin = "combined";
          result.candidateId = "combined:" + (bestPosition.candidateId || "position");
          result.combinedFrom = {
            positionCandidateId: bestPosition.candidateId,
            calibrationRetuned: true,
            phaseRetuned: true,
            delayRetuned: true,
            gainRetuned: true,
          };
          combinedCandidates.push(result);
          diagnostics.valid++;
          diagnostics.candidatesBuilt.push("position-calibration");
          onBestSoFar({ result, candidate: { ...bestPosition, candidateOrigin: "combined" } });
        } else if (check) {
          if (check.nonAssessable) {
            diagnostics.options.push({ stage: "confirm-pos-cal", nonAssessable: true, reason: check.reason, achievedP18Hz: check.achievedP18Hz, transitionHz: check.transitionHz });
          } else {
            diagnostics.invalid++;
            diagnostics.options.push({ stage: "confirm-pos-cal", issues: check.issues });
          }
        }
      }
    } catch (err) {
      if (err?.name === "AbortError") throw err;
      diagnostics.options.push({ stage: "position-calibration", error: err.message });
    }
  }

  diagnostics.status = combinedCandidates.length > 0 ? "completed" : "no_improvement";
  return { combinedCandidates, diagnostics };
}