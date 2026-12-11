// primaryLedWorker.js
// Evaluates ONE physical layout for the Primary-led commissioned recommendation
// off the main thread, so the Room response and every interaction stay
// immediate. It is the same pure function the five-room replay calls
// (evaluateLayoutRows): placement, combined LCR + subwoofer integration and the
// canonical confirmation. It reads nothing from the application and writes
// nothing.

import { evaluateLayoutRows } from "./primaryLedEvaluation";

self.onmessage = (event) => {
  const { jobId, layout, run, recipes, includeCurves } = event.data || {};
  if (!jobId) return;
  try {
    const result = evaluateLayoutRows({ layout, run, recipes, includeCurves: includeCurves === true });
    self.postMessage({ type: "complete", jobId, result });
  } catch (error) {
    self.postMessage({ type: "error", jobId, error: error?.message || String(error) });
  }
};