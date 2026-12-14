import { recordRoomSimulationInvocation } from "./improveBassV2/improveBassV2RuntimeMetrics";
import { simulateBassResponseRewCore, simulateBassResponseRewParityField, prepareModeBank } from "@/bass/core/rewBassEngine";
import { evaluateBatchModalTransfers } from "@/bass/core/batchModalEvaluator";
import { buildFrequencyAxis } from "@/bass/core/rewCorePrimitives";
import { getSubwooferCurve } from "@/components/models/speakers/registry";
import { REW_SOURCE_CURVES } from "./rewSourceCurves";
import { getPerSubwooferAmplifierAuthority } from "@/components/utils/subwooferCapability";
import { buildNormalizedPhysicsOptions } from "@/components/room/bass/normalizedPhysicsOptionsBuilder";

/**
 * Check if the proven exact batch modal evaluator can replace the per-source
 * listener loop. Only eligible for the proven AB-corrected, product-source,
 * mode-only, zero-tuning, no-diagnostics path. For any other configuration,
 * safely falls back to the existing per-source solver.
 */
function isBatchModalEligible({ qStrategyOverride, physics, sources }) {
  if (qStrategyOverride !== "ab_corrected") return false;
  if (physics.rewSourceCurveMode !== "product") return false;
  if (physics.runtimeVectorCapture) return false;
  // All sources must have zero tuning — the batch transfer is captured raw
  // and re-summed with tuning by the existing tuning/re-summation path.
  for (const src of sources) {
    const t = src?.tuning;
    if (t && (Number(t.gainDb) !== 0 || Number(t.delayMs) !== 0 || Number(t.polarity) !== 0 || Number(t.phaseControlDeg ?? t.phaseAdjust ?? 0) !== 0)) return false;
  }
  return true;
}

/**
 * Build the derated product source curve for a single subwoofer.
 * Replicates the derating logic from the existing listener loop (lines 128-140)
 * so the batch evaluator receives the exact same product-curve representation.
 */
function buildDeratedProductCurve(sub, sourceIndex, amplifierAuthority) {
  // A source may carry its own spectrum (the combined LCR + subwoofer model
  // drives the speakers from a unit flat source). Ordinary subwoofer sources
  // have no productCurve and keep resolving their curve from the registry.
  const subCurve = sub?.productCurve || getSubwooferCurve(sub.modelKey);
  if (!subCurve?.length) return null;
  const deratingDb = amplifierAuthority.sourceAuthorities[sourceIndex]?.deratingDb ?? 0;
  if (!Number.isFinite(deratingDb) || deratingDb === 0) return subCurve;
  return subCurve.map((point) => {
    const spl = Number(point?.spl);
    const db = Number(point?.db);
    if (Number.isFinite(spl)) return { ...point, spl: spl + deratingDb };
    if (Number.isFinite(db)) return { ...point, db: db + deratingDb };
    return { ...point };
  });
}

// Flat 94 dB source used for per-source RSP complex transfers (paired P14/P18
// capability logic). The downstream consumer divides by 10^(94/20) to get a
// dimensionless room transfer, then multiplies by the product capability
// curve. This MUST use the flat source — NOT the product curve — so the
// product shaping is applied exactly once by the downstream consumer.
const FLAT_SOURCE_CURVE = REW_SOURCE_CURVES.flat_rew_reference;
const REFERENCE_SOURCE_DB = 94;
const REFERENCE_SOURCE_AMPLITUDE = Math.pow(10, REFERENCE_SOURCE_DB / 20);

export function simulateAuthoritativeBassResponse({ roomDims, seatingPositions, rspPosition, sources, physics, qStrategyOverride, capturePerSourcePerSeat, transferCache, skipFlatRsp = false }) {
  recordRoomSimulationInvocation();
  if (!sources.length || !roomDims?.widthM || !roomDims?.lengthM || !roomDims?.heightM) {
    return { seatResponses: {}, metrics: null, audit: null, runtimeVectorCapture: { rows: [] }, perSourceRspComplexTransfers: [], perSourcePerSeatComplexTransfers: [] };
  }
  const amplifierAuthority = getPerSubwooferAmplifierAuthority(sources);
  const seatResponses = {};
  let perSourcePerSeatComplexTransfers = capturePerSourcePerSeat ? [] : null;
  let stepDebug = null;
  let wholeCurveDebugRows = null;
  let activeModalVectorPath = null;
  const runtimeCaptureByHz = new Map();
  const debugSeatId = "rsp";
  const debugSub = sources[0] || null;
  const listeners = [rspPosition, ...(Array.isArray(seatingPositions) ? seatingPositions : [])].filter(Boolean);

  // PASS 2 — Mode-bank reuse: prepare the room mode bank once per request.
  // The mode bank depends only on room dimensions, absorption, Q strategy and
  // frequency range — never on the source or listener position. Reusing it
  // across all N×M simulations eliminates redundant mode computation with
  // zero acoustic delta (validated: complex-response numerical delta = 0).
  const engineOptionsBase = {
    surfaceAbsorption: physics.surfaceAbsorption,
    freqMinHz: 15,
    freqMaxHz: 200,
    smoothing: "none",
    axialQ: physics.axialQ,
    qStrategy: qStrategyOverride,
    rewModalBandwidthScale: physics.rewModalBandwidthScale,
    enableRewCoreReflections: physics.enableRewCoreReflections,
    rewParityFieldMode: physics.rewParityFieldMode,
    abApplyModeMultiplicity: qStrategyOverride === "ab_corrected",
    roomIsSealed: qStrategyOverride === "ab_corrected",
    abMidbandQScale: 1,
    overrideConstantAxialQ: physics.overrideConstantAxialQ,
    overrideAbsorptionAxialQ: physics.overrideAbsorptionAxialQ,
    debugMode200Multiplier: physics.debugMode200Multiplier,
    debugModalPhaseConvention: "normal",
    reflectionGainScale: physics.reflectionGainScale,
    debugModalHSign: "normal",
    rewParityModalMagnitudeScale: physics.rewSourceCurveMode === "flat_rew_reference" ? physics.rewParityModalMagnitudeScale : 1,
    modalCoherenceMode: physics.modalCoherenceMode,
    highOrderAxialScale: physics.highOrderAxialScale,
    mute68HzAxialMode: physics.mute68HzAxialMode,
    debugDisableModalContribution: physics.debugDisableModalContribution,
    disableReflectionPhaseJitter: physics.disableReflectionPhaseJitter,
    disableReflectionCoherenceWeight: physics.disableReflectionCoherenceWeight,
    disableLateField: physics.disableLateField,
    disableModalPropagationPhase: physics.rewSourceCurveMode === "flat_rew_reference" ? true : physics.disableModalPropagationPhase,
    modalSourceReferenceMode: physics.modalSourceReferenceMode,
    modalGainScalar: physics.modalGainScalar,
    modalDistanceBlend: physics.modalDistanceBlend,
    modalStorageMode: physics.modalStorageMode,
    propagationPhaseScale: physics.propagationPhaseScale,
  };
  const precomputedModes = prepareModeBank(roomDims, { ...engineOptionsBase, enableModes: true });

  // PASS 2 — Per-source RSP complex transfers: run N flat-source simulations
  // for the RSP listener only (reusing the same precomputed mode bank). This
  // produces the dimensionless room transfer data required by paired P14/P18
  // capability logic without a separate full normalized room simulation.
  //
  // CRITICAL: the flat-source transfer options MUST match the old normalized
  // refinement physics exactly (buildNormalizedPhysicsOptions) — NOT
  // engineOptionsBase. engineOptionsBase omits enableModes/enableReflections
  // and the flat-source forcing flags (pureDeterministicModalSum,
  // disableLateField, disableModalPropagationPhase, rewSourceCurveMode,
  // debugReflectionOrder, rewParityModalMagnitudeScale). Without these, the
  // engine defaults enableModes=false and enableReflections=false, producing
  // direct-path-only results that are NOT a room transfer. buildNormalizedPhysicsOptions
  // forces all the same values the old normalized-refinement path used, guaranteeing
  // numerical equivalence with the legacy transfers.
  // CRITICAL FIX: pass qStrategy from qStrategyOverride so the flat-source
  // transfers use the same AB-corrected room-field authority as the main
  // product-aware simulation (engineOptionsBase above). Without this, the
  // companion flat Room-response graph layer falls back to the legacy modal
  // room-field construction while the product-aware path uses AB-corrected,
  // creating apparent contradictions of tens of dB between the purple Room
  // response and the orange Product + room maximum.
  const flatTransferPhysics = buildNormalizedPhysicsOptions({ ...physics, qStrategy: qStrategyOverride });
  const perSourceRspComplexTransfers = [];
  if (!skipFlatRsp && rspPosition && Number.isFinite(rspPosition.x) && Number.isFinite(rspPosition.y)) {
    const rspListenerZ = Number.isFinite(Number(rspPosition.z)) ? Number(rspPosition.z) : 1.2;
    sources.forEach((sub, sourceIndex) => {
      if (!Number.isFinite(sub?.x) || !Number.isFinite(sub?.y) || !Number.isFinite(sub?.z)) return;
      try {
        const flatResult = simulateBassResponseRewCore(
          roomDims,
          { x: rspPosition.x, y: rspPosition.y, z: rspListenerZ },
          sub,
          FLAT_SOURCE_CURVE,
          { ...flatTransferPhysics, freqMinHz: 15, freqMaxHz: 200, smoothing: "none", precomputedModes }
        );
        perSourceRspComplexTransfers.push({
          sourceIndex,
          sourceId: sub?.id || null,
          amplitudeDomain: "pressure amplitude relative to 20 µPa",
          sourceReferenceDb: REFERENCE_SOURCE_DB,
          sourceReferenceAmplitude: REFERENCE_SOURCE_AMPLITUDE,
          dimensionlessTransferOperation: "complexPressure / sourceReferenceAmplitude",
          points: (flatResult.freqsHz || []).map((frequency, index) => ({
            frequency,
            re: flatResult.complexPressure[index]?.re ?? null,
            im: flatResult.complexPressure[index]?.im ?? null,
          })),
        });
      } catch {
        // Per-source transfer capture failure is non-fatal — the main
        // simulation still produces the authoritative response. The
        // downstream consumer handles missing transfer data gracefully.
      }
    });
  }

  // ── BATCH MODAL PATH ───────────────────────────────────────────────────
  // When the proven exact conditions hold (AB-corrected, product source,
  // mode-only, zero tuning, no diagnostics), use the factored batch evaluator
  // (152.8× speedup, machine-precision parity) instead of the per-source loop.
  // For any other configuration, fall back to the existing per-source solver.
  const useBatchPath = isBatchModalEligible({ qStrategyOverride, physics, sources });

  if (useBatchPath) {
    const canonicalFreqsHz = buildFrequencyAxis(15, 200, undefined);
    const batchSources = sources.map((sub, sourceIndex) => ({
      ...sub,
      sourceCurve: buildDeratedProductCurve(sub, sourceIndex, amplifierAuthority),
    }));
    const batchListeners = listeners.map((seat) => ({
      id: seat.id || `${seat.x}-${seat.y}`,
      x: seat.x, y: seat.y,
      z: Number.isFinite(Number(seat.z)) ? Number(seat.z) : 1.2,
    }));
    const batchResult = evaluateBatchModalTransfers({
      roomDims, sources: batchSources, listeners: batchListeners,
      precomputedModes, physics, qStrategyOverride,
      precomputedFreqsHz: canonicalFreqsHz,
    });

    // Assemble seat responses by summing per-source complex pressures.
    const transfersBySeat = new Map();
    for (const transfer of batchResult.perSourcePerListenerTransfers) {
      if (!transfersBySeat.has(transfer.listenerId)) transfersBySeat.set(transfer.listenerId, []);
      transfersBySeat.get(transfer.listenerId).push(transfer);
    }
    for (const [seatId, transfers] of transfersBySeat) {
      const freqsHz = batchResult.freqsHz;
      const sumRe = new Float64Array(freqsHz.length);
      const sumIm = new Float64Array(freqsHz.length);
      for (const transfer of transfers) {
        for (let fi = 0; fi < transfer.points.length; fi++) {
          const re = transfer.points[fi].re;
          const im = transfer.points[fi].im;
          if (Number.isFinite(re) && Number.isFinite(im)) {
            sumRe[fi] += re;
            sumIm[fi] += im;
          }
        }
      }
      seatResponses[seatId] = {
        freqsHz,
        splDb: sumRe.map((re, index) => 20 * Math.log10(Math.max(Math.hypot(re, sumIm[index]), 1e-10))),
        _sumRe: Array.from(sumRe),
        _sumIm: Array.from(sumIm),
        nulls: { count: 0, worstDb: 0, nulls: [] },
      };
    }

    // Populate per-source per-seat captures if requested.
    if (capturePerSourcePerSeat) {
      if (!perSourcePerSeatComplexTransfers) perSourcePerSeatComplexTransfers = [];
      for (const transfer of batchResult.perSourcePerListenerTransfers) {
        const sub = sources[transfer.sourceIndex];
        perSourcePerSeatComplexTransfers.push({
          seatId: transfer.listenerId,
          sourceIndex: transfer.sourceIndex,
          sourceId: sub?.id || null,
          points: transfer.points,
        });
      }
    }
  } else {
    // ── FALLBACK: per-source solver path (existing) ────────────────────────
  // Only the owner worker supplies a cache. Keep raw complex pressure, never
  // a combined response, a score or the result of an optimisation. The actual
  // derated source curve is part of each key, including amplifier changes.
  const canReuse = transferCache && !physics.runtimeVectorCapture;
  const sourceKeys = [];
  listeners.forEach((seat) => {
    const seatId = seat.id || `${seat.x}-${seat.y}`;
    let freqsHz = null;
    let sumRe = null;
    let sumIm = null;
    sources.forEach((sub, sourceIndex) => {
      // See buildDeratedProductCurve — a source may carry its own spectrum.
      const subCurve = sub?.productCurve || getSubwooferCurve(sub.modelKey);
      if (!subCurve?.length) return;
      const sourceAmplifierDeratingDb = amplifierAuthority.sourceAuthorities[sourceIndex]?.deratingDb ?? 0;
      const rawSourceCurve = REW_SOURCE_CURVES[physics.rewSourceCurveMode] || subCurve;
      const sourceCurve = physics.rewSourceCurveMode === "product"
        ? rawSourceCurve.map((point) => {
            const spl = Number(point?.spl);
            const db = Number(point?.db);
            if (Number.isFinite(spl)) return { ...point, spl: spl + sourceAmplifierDeratingDb };
            if (Number.isFinite(db)) return { ...point, db: db + sourceAmplifierDeratingDb };
            return { ...point };
          })
        : rawSourceCurve;
      const parityFullField = physics.rewSourceCurveMode === "flat_rew_reference" && physics.rewParityFieldMode === "full_field";
      const fieldReflections = qStrategyOverride === "ab_corrected" ? false
        : parityFullField ? false
        : ["modes_only", "direct_plus_modes"].includes(physics.rewParityFieldMode) ? false
        : physics.rewParityFieldMode === "reflections_only" ? true
        : physics.enableRewCoreReflections;
      const fieldModes = parityFullField ? true : physics.rewParityFieldMode === "reflections_only" ? false : true;
      const fieldLateField = parityFullField ? true
        : ["reflections_only", "modes_only", "direct_plus_modes"].includes(physics.rewParityFieldMode) ? true
        : physics.disableLateField;
      const seatZ = Number.isFinite(Number(seat.z)) ? Number(seat.z) : 1.2;
      let modalReferenceMode = physics.modalSourceReferenceMode;
      let modalGainScalar = physics.modalGainScalar;
      if (physics.modalSourceReferenceMode === "distance_blend") {
        const blend = Math.max(0, Math.min(1, physics.modalDistanceBlend));
        if (blend >= 1) modalReferenceMode = "distance_normalized";
        else if (blend <= 0) modalReferenceMode = "existing";
        else {
          const distanceM = Math.max(0.01, Math.hypot(sub.x - seat.x, sub.y - seat.y, sub.z - seatZ));
          modalGainScalar = physics.modalGainScalar * Math.pow(10, (-20 * Math.log10(distanceM) * blend) / 20);
          modalReferenceMode = "existing";
        }
      }
      const useParityFieldSolver = false;
      // First RSP source supplies additional diagnostic series, so recompute it.
      // Retain exact coordinates (including ear height), with no quantisation.
      let pathKey;
      if (canReuse && !(seatId === debugSeatId && sub === debugSub) &&
          [seat.x, seat.y, seatZ, sub.x, sub.y, sub.z].every(Number.isFinite)) {
        sourceKeys[sourceIndex] ??= JSON.stringify([roomDims, physics, qStrategyOverride, sub, sourceCurve]);
        pathKey = JSON.stringify([sourceKeys[sourceIndex], seat.x, seat.y, seatZ]);
      }
      const reused = pathKey && transferCache.get(pathKey);
      const result = reused || (useParityFieldSolver
        ? simulateBassResponseRewParityField(roomDims, { x: seat.x, y: seat.y, z: seatZ }, sub, sourceCurve, {
            surfaceAbsorption: physics.surfaceAbsorption, freqMinHz: 20, freqMaxHz: 200, axialQ: physics.axialQ,
          })
        : simulateBassResponseRewCore(roomDims, { x: seat.x, y: seat.y, z: seatZ }, sub, sourceCurve, {
            enableReflections: fieldReflections,
            enableModes: fieldModes,
            surfaceAbsorption: physics.surfaceAbsorption,
            freqMinHz: 15,
            freqMaxHz: 200,
            smoothing: "none",
            modalSourceReferenceMode: modalReferenceMode,
            modalGainScalar,
            axialQ: physics.axialQ,
            modalStorageMode: physics.modalStorageMode,
            propagationPhaseScale: physics.propagationPhaseScale,
            pureDeterministicModalSum: physics.rewSourceCurveMode === "flat_rew_reference",
            disableReflectionPhaseJitter: physics.disableReflectionPhaseJitter,
            disableReflectionCoherenceWeight: physics.disableReflectionCoherenceWeight,
            disableLateField: fieldLateField,
            disableModalPropagationPhase: physics.rewSourceCurveMode === "flat_rew_reference" ? true : physics.disableModalPropagationPhase,
            debugInvertModalVector: false,
            debugModalPhaseConvention: "normal",
            mute68HzAxialMode: physics.mute68HzAxialMode,
            debugDisableModalContribution: physics.debugDisableModalContribution,
            rewSourceCurveMode: physics.rewSourceCurveMode,
            rewParityFieldMode: qStrategyOverride === "ab_corrected" ? "modes_only" : physics.rewParityFieldMode,
            abApplyModeMultiplicity: qStrategyOverride === "ab_corrected",
            roomIsSealed: qStrategyOverride === "ab_corrected",
            abMidbandQScale: 1,
            overrideConstantAxialQ: physics.overrideConstantAxialQ,
            overrideAbsorptionAxialQ: physics.overrideAbsorptionAxialQ,
            debugMode200Multiplier: physics.debugMode200Multiplier,
            debugReflectionOrder: (physics.rewSourceCurveMode === "flat_rew_reference" || qStrategyOverride === "ab_corrected") ? 1 : 3,
            reflectionGainScale: physics.reflectionGainScale,
            debugModalHSign: "normal",
            rewParityModalMagnitudeScale: physics.rewSourceCurveMode === "flat_rew_reference" ? physics.rewParityModalMagnitudeScale : 1,
            modalCoherenceMode: physics.modalCoherenceMode,
            highOrderAxialScale: physics.highOrderAxialScale,
            qStrategy: qStrategyOverride,
            rewModalBandwidthScale: physics.rewModalBandwidthScale,
            runtimeVectorCapture: physics.runtimeVectorCapture,
            precomputedModes,
          }));
      if (pathKey && !reused && result.freqsHz?.length && result.freqsHz.length === result.complexPressure?.length) {
        // Bound memory even for repeated speaker changes. No debug series retained.
        if (transferCache.size >= 96) transferCache.delete(transferCache.keys().next().value);
        transferCache.set(pathKey, { freqsHz: result.freqsHz, complexPressure: result.complexPressure });
      }
      if (stepDebug === null && seatId === debugSeatId && sub === debugSub && result.stepDebug?.length > 0) {
        stepDebug = result.stepDebug;
        wholeCurveDebugRows = result.wholeCurveDebugRows;
        activeModalVectorPath = result.activeModalVectorPath ?? null;
        if (wholeCurveDebugRows) {
          wholeCurveDebugRows.preModalSeries = result.preModalSeries;
          wholeCurveDebugRows.modalOnlySeries = result.modalOnlySeries;
          wholeCurveDebugRows.postModalSeries = result.postModalSeries;
        }
      }
      if (seatId === debugSeatId && Array.isArray(result.runtimeVectorCapture)) {
        result.runtimeVectorCapture.forEach((row) => {
          const existing = runtimeCaptureByHz.get(row.frequencyHz) || { frequencyHz: row.frequencyHz, subs: [] };
          existing.subs.push({ subId: sub.id, ...row });
          runtimeCaptureByHz.set(row.frequencyHz, existing);
        });
      }
      if (!freqsHz) {
        freqsHz = result.freqsHz;
        sumRe = result.complexPressure.map((value) => value.re);
        sumIm = result.complexPressure.map((value) => value.im);
      } else {
        result.complexPressure.forEach((value, index) => {
          if (Number.isFinite(value.re) && Number.isFinite(value.im)) {
            sumRe[index] += value.re;
            sumIm[index] += value.im;
          }
        });
      }
      // Optional per-source per-seat capture for Stage 2 tuning search.
      // Stores the individual complex pressures BEFORE summation so the
      // confirmation phase can re-sum with different delay/level tuning
      // without re-running the modal simulation. Zero cost when flag is off.
      if (capturePerSourcePerSeat) {
        if (!perSourcePerSeatComplexTransfers) perSourcePerSeatComplexTransfers = [];
        perSourcePerSeatComplexTransfers.push({
          seatId,
          sourceIndex,
          sourceId: sub?.id || null,
          points: (result.freqsHz || []).map((frequency, index) => ({
            frequency,
            re: result.complexPressure[index]?.re ?? null,
            im: result.complexPressure[index]?.im ?? null,
          })),
        });
      }
    });
    if (freqsHz && sumRe && sumIm) {
      seatResponses[seatId] = {
        freqsHz,
        splDb: sumRe.map((re, index) => 20 * Math.log10(Math.max(Math.hypot(re, sumIm[index]), 1e-10))),
        _sumRe: sumRe,
        _sumIm: sumIm,
        nulls: { count: 0, worstDb: 0, nulls: [] },
      };
    }
  });
  } // end else (fallback per-source solver path)
  const runtimeRows = Array.from(runtimeCaptureByHz.values()).map((row) => {
    const response = seatResponses[debugSeatId];
    const index = response?.freqsHz?.findIndex((hz) => hz === row.frequencyHz) ?? -1;
    const finalRe = index >= 0 ? response._sumRe?.[index] : null;
    const finalIm = index >= 0 ? response._sumIm?.[index] : null;
    const sum = (key) => row.subs.reduce((total, item) => total + item[key], 0);
    const directRe = row.subs.reduce((total, item) => total + item.direct.directRe, 0);
    const directIm = row.subs.reduce((total, item) => total + item.direct.directIm, 0);
    const modalRe = sum("modalRe");
    const modalIm = sum("modalIm");
    const preModalRe = sum("preModalRe");
    const preModalIm = sum("preModalIm");
    const directPlusReflectionRe = sum("directPlusReflectionRe");
    const directPlusReflectionIm = sum("directPlusReflectionIm");
    const finalMagnitude = Math.hypot(finalRe, finalIm);
    return { ...row, directRe, directIm, modalRe, modalIm, preModalRe, preModalIm,
      preModalMagnitude: Math.hypot(preModalRe, preModalIm),
      preModalSplDb: 20 * Math.log10(Math.max(Math.hypot(preModalRe, preModalIm), 1e-10)),
      directPlusReflectionRe, directPlusReflectionIm,
      directPlusReflectionSplDb: 20 * Math.log10(Math.max(Math.hypot(directPlusReflectionRe, directPlusReflectionIm), 1e-10)),
      finalRe, finalIm, finalMagnitude,
      finalSplDb: 20 * Math.log10(Math.max(finalMagnitude, 1e-10)),
      plottedGraphValueDb: 20 * Math.log10(Math.max(finalMagnitude, 1e-10)) };
  });
  return { seatResponses, metrics: null, audit: null, stepDebug, wholeCurveDebugRows,
    activeModalVectorPath, amplifierAuthority, runtimeVectorCapture: { rows: runtimeRows },
    perSourceRspComplexTransfers,
    perSourcePerSeatComplexTransfers: perSourcePerSeatComplexTransfers || [] };
}