import { buildCompactContractFromWorkerResult } from "./p14TargetContractBuilder";
import { classifyBackgroundPoolFailure } from "./p14TargetBackgroundDiagnostics";

export function prepareTargetContract(message, request) {
  if (classifyBackgroundPoolFailure(message.pool) !== null) return null;
  const { target, base, calibrationFingerprint, ...context } = request.preparation;
  const timings = {};
  const started = performance.now();
  const contract = buildCompactContractFromWorkerResult({
    workerResult: { ...message, calibrationFingerprint }, ...context, target, timings,
  });
  timings.contract = performance.now() - started;
  return { base, targetKey: target.key, fingerprint: message.fingerprint, calibrationFingerprint, contract, timings };
}

// This is only a transport check. The normal full authority, limited-result
// and cache readback gates still run on the owner thread.
export function acceptsPreparedTarget(prepared, target, base, calibrationFingerprint, fingerprint) {
  if (!prepared || prepared.base !== base || prepared.targetKey !== target.key
      || prepared.calibrationFingerprint !== calibrationFingerprint || prepared.fingerprint !== fingerprint) return false;
  return !prepared.contract || prepared.contract.job?.resultFingerprint === fingerprint;
}
