// bassOptimiser.worker.js — Dedicated Web Worker for the detailed bass optimiser.
// Runs generateCandidatePool() off the main thread. Posts progress and completion
// messages back. All messages carry requestId and fingerprint for race protection.
//
// This file is a Vite worker entry — it must NOT be imported as a normal module.
// Instantiate via: new Worker(new URL("../../utils/bassOptimiser.worker.js", import.meta.url), { type: "module" })

import { evaluateBassRequest } from "./bassOptimiserWorkerRequest";

self.onmessage = event => evaluateBassRequest(event);
