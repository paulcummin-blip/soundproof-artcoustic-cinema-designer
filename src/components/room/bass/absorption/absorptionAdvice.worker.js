// absorptionAdvice.worker.js — runs the bounded absorption search off the main
// thread. Vite worker entry; instantiate with
//   new Worker(new URL("./absorptionAdvice.worker.js", import.meta.url), { type: "module" })
// It contains no acoustic maths of its own: it calls the existing room-transfer engine.

import { runAbsorptionAdviceForDesign } from "./absorptionAdviceRun";

self.onmessage = async (e) => {
  const { key, payload } = e.data || {};
  try {
    const result = await runAbsorptionAdviceForDesign(payload);
    self.postMessage({ type: "complete", key, advice: result.advice, evaluations: result.evaluations, elapsedMs: result.elapsedMs });
  } catch (error) {
    self.postMessage({ type: "error", key, error: error?.message || String(error) });
  }
};