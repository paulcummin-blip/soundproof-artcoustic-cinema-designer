// alternativeJobRunner.js — runs ONE predictive (model, objective) job through
// the existing workers and the existing contract builder.
//
//   1. Seat responses for the alternative model: re-simulated only when the
//      authoritative physics applies the product curve to the room response
//      (rewSourceCurveMode "product"); otherwise the live curves are shared.
//      The flat 94 dB room transfers are product-independent and always shared.
//   2. The existing optimiser worker, with the same payload shape the target
//      sweep uses.
//   3. The existing compact-contract builder and the production readiness gate.
//
// Temporary arrays are dropped as soon as the contract exists. Nothing is
// published or persisted here; the caller stores the contract in the bounded
// alternative cache.

import { BASS_OPTIMISER_POOL_PROPERTY, BASS_OPTIMISER_VERSIONS, bassOptimiserVersionSignature, validateOptimiserVersions } from "../bassOptimiserWorkerProtocol";
import { computeCalibrationFingerprint } from "../bassAnalysisFingerprints";
import { buildBassResultCacheKey } from "../bassResultAuthority";
import { buildCompactContractFromWorkerResult } from "../p14TargetContractBuilder";
import { classifyBackgroundPoolFailure } from "../p14TargetBackgroundDiagnostics";
import { isValidLimitedP14Contract } from "../p14LimitedTargetAuthority";
import { isReadyTargetEntry } from "../p14TargetCache";
import { buildAuthoritativeResponseCurves } from "../useAuthoritativeBassResponse";

const WORKER_TIMEOUT_MS = 60000;

const createSimulationWorker = () => new Worker(new URL("../authoritativeBassResponse.worker.js", import.meta.url), { type: "module", name: "adi-alt-simulation" });
const createOptimiserWorker = () => new Worker(new URL("../../../utils/bassOptimiser.worker.js", import.meta.url), { type: "module", name: bassOptimiserVersionSignature() });

/** One worker round trip, cancellable and bounded. */
function roundTrip(handle, createWorker, message, isTerminal) {
  return new Promise((resolve) => {
    let settled = false;
    let worker = null;
    let timer = null;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      if (timer != null) clearTimeout(timer);
      if (worker) { worker.terminate(); worker = null; }
      handle.releaseWorker(null);
      resolve(value);
    };
    try {
      worker = createWorker();
      handle.releaseWorker(() => finish({ status: "cancelled" }));
      worker.onmessage = (event) => { const data = event.data; if (isTerminal(data)) finish({ status: "done", data }); };
      worker.onerror = () => finish({ status: "failed", reason: "worker-error" });
      timer = setTimeout(() => finish({ status: "failed", reason: "worker-timeout" }), WORKER_TIMEOUT_MS);
      worker.postMessage(message);
    } catch {
      finish({ status: "failed", reason: "worker-unavailable" });
    }
  });
}

export function createJobHandle() {
  let cancelActive = null;
  let cancelled = false;
  return {
    get cancelled() { return cancelled; },
    releaseWorker(fn) { cancelActive = fn; },
    cancel() { cancelled = true; if (cancelActive) cancelActive(); },
  };
}

/**
 * @param {object} p
 * @param {object} p.live         live design (physics, qStrategy, roomDims, seatingPositions, rspPosition, payload, rspRawCurve, perSeatRawCurves, primarySeatIds)
 * @param {object} p.alternative  buildAlternativeDesignContext result
 * @param {object} p.target       P14 target definition
 * @param {Function} p.whenIdle   resolves when heavy synchronous work may run
 * @param {object} p.handle       createJobHandle()
 */
export async function runAlternativeJob({ live, alternative, target, whenIdle, handle }) {
  const timings = {};
  const started = Date.now();
  let curves = { rspRawCurve: live.rspRawCurve, perSeatRawCurves: live.perSeatRawCurves };
  if (live.physics?.rewSourceCurveMode === "product") {
    const simulation = await roundTrip(handle, createSimulationWorker, {
      generation: 1,
      payload: {
        roomDims: live.roomDims, seatingPositions: live.seatingPositions, rspPosition: live.rspPosition,
        sources: alternative.altSources, physics: live.physics, qStrategyOverride: live.qStrategy, capturePerSourcePerSeat: false,
      },
    }, (data) => data?.type === "complete" || data?.type === "error");
    if (simulation.status !== "done") return { status: simulation.status, reason: simulation.reason };
    if (simulation.data.type !== "complete") return { status: "failed", reason: "simulation-error" };
    curves = buildAuthoritativeResponseCurves(simulation.data.result?.seatResponses);
    // Seat priority is a seating property, not a product property.
    const primary = new Set(live.primarySeatIds || []);
    curves = { ...curves, perSeatRawCurves: curves.perSeatRawCurves.map((seat) => ({ ...seat, isPrimary: primary.has(seat.seatId) })) };
  }
  timings.simulationMs = Date.now() - started;
  if (handle.cancelled) return { status: "cancelled" };
  if (!curves.rspRawCurve?.length) return { status: "failed", reason: "no-raw-curve" };

  const targetInputs = { ...alternative.fingerprintInputs, selectedP14TargetDb: target.db, p14TargetBasis: target.basis, p14TargetLevel: target.level };
  const calibrationFingerprint = computeCalibrationFingerprint(targetInputs);
  const fingerprint = buildBassResultCacheKey(calibrationFingerprint);
  const payload = {
    ...live.payload,
    activeSubs: alternative.altSources,
    usableLfHz: alternative.designEqSystemLimits.usableLfHz,
    rawCurve: curves.rspRawCurve,
    perSeatRawCurves: curves.perSeatRawCurves,
    calibrationFingerprint,
    selectedP14TargetDb: target.db, p14TargetBasis: target.basis, p14TargetLevel: target.level,
    selectedP14RequiredExtensionHz: target.p14RequiredExtensionHz,
    p18TargetBasis: target.p18TargetBasis, selectedP18RequiredExtensionHz: target.p18RequiredExtensionHz,
  };
  const identity = {
    fingerprint, geometryFingerprint: alternative.fingerprints.geometry, productFingerprint: alternative.fingerprints.product,
    calibrationFingerprint, ...BASS_OPTIMISER_VERSIONS, canonicalPriorityMode: "canonical-physics-eq", poolId: null,
    selectedP14TargetDb: target.db, p14TargetBasis: target.basis, p14TargetLevel: target.level,
    selectedP14RequiredExtensionHz: target.p14RequiredExtensionHz, p18TargetBasis: target.p18TargetBasis,
    selectedP18RequiredExtensionHz: target.p18RequiredExtensionHz,
  };
  const optimiserStarted = Date.now();
  const optimiser = await roundTrip(handle, createOptimiserWorker, {
    requestId: `adi-alt-${Date.now()}`, fingerprint, identity, ...BASS_OPTIMISER_VERSIONS, payload,
    collectDiagnostics: false, origin: "adi-alternative",
  }, (data) => data?.type === "complete" || data?.type === "error");
  timings.optimiserMs = Date.now() - optimiserStarted;
  if (optimiser.status !== "done") return { status: optimiser.status, reason: optimiser.reason };
  const message = optimiser.data;
  if (message.type !== "complete" || message.fingerprint !== fingerprint) return { status: "failed", reason: "optimiser-error" };
  if (!validateOptimiserVersions(message, BASS_OPTIMISER_VERSIONS).valid) return { status: "failed", reason: "version-incompatible" };
  const pool = message[BASS_OPTIMISER_POOL_PROPERTY];
  if (classifyBackgroundPoolFailure(pool) !== null) return { status: "failed", reason: "pool-failure" };

  // The heavy synchronous contract construction waits for genuine idle time.
  await whenIdle();
  if (handle.cancelled) return { status: "cancelled" };
  const contractStarted = Date.now();
  const contract = buildCompactContractFromWorkerResult({
    workerResult: {
      pool, identity: message.identity, calibrationFingerprint, fingerprint,
      protocolVersion: message.protocolVersion, poolVersion: message.poolVersion, engineVersion: message.engineVersion,
      resultSchemaVersion: message.resultSchemaVersion, metricSchemaVersion: message.metricSchemaVersion,
    },
    sources: alternative.altSources,
    usableLfHz: alternative.designEqSystemLimits.usableLfHz,
    rspRawCurve: curves.rspRawCurve,
    perSeatRawCurves: curves.perSeatRawCurves,
    primarySeatIds: live.primarySeatIds,
    fingerprints: alternative.fingerprints,
    target,
  });
  timings.contractMs = Date.now() - contractStarted; // the one synchronous main-thread block per job
  const limited = !!contract && isValidLimitedP14Contract(contract);
  if (!contract || (!limited && !isReadyTargetEntry(contract))) return { status: "failed", reason: "contract-not-ready" };
  timings.totalMs = Date.now() - started;
  return { status: "ok", contract, limited, timings };
}