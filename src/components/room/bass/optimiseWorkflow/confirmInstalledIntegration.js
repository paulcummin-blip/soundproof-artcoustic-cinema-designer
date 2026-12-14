import { evaluateStage2Confirmation } from "../stage2/stage2CanonicalEvaluation";

// Independent ADI verification still evaluates the actual installed response.
// Reuse the confirmation-only worker protocol: no new room simulation or
// candidate search, and no main-thread EQ sweep while the save is in flight.
export function confirmInstalledIntegration(rawTransfer, params, fingerprint) {
  const fallback = () => evaluateStage2Confirmation(rawTransfer, params);
  if (!fingerprint || typeof Worker !== "function") return fallback();
/*SPTR*/globalThis.__spTim?.("independentStart");/*ENDSPTR*/  const requestId = "verify-" + fingerprint;
  return new Promise((resolve, reject) => {
    let worker, timer, done = false;
    const stop = () => {
      done = true;
      clearTimeout(timer);
      worker?.terminate();
    };
    const recover = () => {
      if (done) return;
      stop();
/*SPTR*/globalThis.__spTim?.("fallback");/*ENDSPTR*/      try { resolve(fallback()); } catch (error) { reject(error); }
    };
    try {
      worker = new Worker(new URL("../stage2/stage2Placement.worker.js", import.meta.url), { type: "module" });
      worker.onmessage = ({ data }) => {
        if (done || data?.type === "diagnostic") return;
        if (data?.requestId !== requestId || data?.fingerprint !== fingerprint
            || data?.phase !== "confirmation" || data.type !== "complete" || !data.result) return recover();
        stop();
/*SPTR*/globalThis.__spTim?.("independentEnd");/*ENDSPTR*/        resolve(data.result);
      };
      worker.onerror = worker.onmessageerror = recover;
      timer = setTimeout(recover, 15000);
      worker.postMessage({ ...params, rawTransfer, requestId, fingerprint, phase: "confirmation" });
    } catch { recover(); }
  });
}
