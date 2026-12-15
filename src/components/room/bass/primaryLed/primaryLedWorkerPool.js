// primaryLedWorkerPool.js
// A small bounded pool of evaluation workers for the commissioned
// recommendation. `evaluateLayout` has exactly the signature
// commissionComparisonSet injects, so the production and offline paths run the
// same orchestration.
//
// A worker that fails, or a pool that is terminated while a layout is pending,
// resolves that layout as INCOMPLETE evidence. It is never a failure verdict and
// never a pass (handover section 2, step 6).

// ADI and placement share CPU in this tab. Let active layouts finish and
// retain their evidence, but defer dispatch of further layouts until all
// foreground searches have exited, including cancellation and errors.
const pools = new Set();
let foregroundSearches = 0;
export function deferPrimaryLedDispatch() {
  foregroundSearches++;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    if (--foregroundSearches === 0) for (const resume of pools) resume();
  };
}

const defaultCreateWorker = () => new Worker(
  new URL("./primaryLedWorker.js", import.meta.url),
  { type: "module", name: "primary-led-evaluation" },
);

const incomplete = (reason) => ({ status: "incomplete", reason, rows: [] });

/** One fewer than the available cores (never the interaction thread), 1–3. */
export function defaultPoolSize(hardwareConcurrency) {
  const cores = Number.isFinite(hardwareConcurrency) ? hardwareConcurrency : 2;
  return Math.max(1, Math.min(3, cores - 1));
}

export function createPrimaryLedWorkerPool({ size = defaultPoolSize(globalThis.navigator?.hardwareConcurrency), createWorker = defaultCreateWorker } = {}) {
  const idle = [];
  const waiting = [];
  const live = new Set();
  const pending = new Map();
  let created = 0;
  let nextJob = 1;
  let closed = false;

  const settle = (jobId, value) => {
    const entry = pending.get(jobId);
    if (!entry) return;
    pending.delete(jobId);
    entry.resolve(value);
    entry.worker.__busy = false;
    if (closed) return;
    idle.push(entry.worker);
    drain();
  };

  const spawn = () => {
    const worker = createWorker();
    worker.__busy = false;
    worker.onmessage = (event) => {
      const { type, jobId, result } = event.data || {};
      if (type === "complete") settle(jobId, result || incomplete("empty-result"));
      else if (type === "error") settle(jobId, incomplete("worker-error"));
    };
    worker.onerror = () => {
      for (const [jobId, entry] of pending) if (entry.worker === worker) settle(jobId, incomplete("worker-crashed"));
    };
    live.add(worker);
    created += 1;
    return worker;
  };

  function dispatch(worker, job) {
    worker.__busy = true;
    pending.set(job.jobId, { worker, resolve: job.resolve });
    worker.postMessage({ jobId: job.jobId, layout: job.layout, run: job.run, recipes: job.recipes, includeCurves: job.includeCurves });
  }

  function drain() {
    while (!closed && !foregroundSearches && waiting.length) {
      if (!idle.length && created >= size) return;
      const job = waiting.shift();
      try {
        dispatch(idle.pop() || spawn(), job);
      } catch {
        const worker = pending.get(job.jobId)?.worker;
        pending.delete(job.jobId);
        if (worker) {
          live.delete(worker);
          created--;
          try { worker.terminate(); } catch { /* already gone */ }
        }
        job.resolve(incomplete("worker-error"));
      }
    }
  }
  pools.add(drain);

  const evaluateLayout = ({ layout, run, recipes, includeCurves }) => new Promise((resolve) => {
    if (closed) { resolve(incomplete("cancelled")); return; }
    const job = { jobId: nextJob++, layout, run, recipes, includeCurves, resolve };
    waiting.push(job);
    drain();
  });

  const terminate = () => {
    closed = true;
    pools.delete(drain);
    for (const worker of live) { try { worker.terminate(); } catch { /* already gone */ } }
    live.clear();
    idle.length = 0;
    for (const [, entry] of pending) entry.resolve(incomplete("cancelled"));
    pending.clear();
    for (const job of waiting.splice(0)) job.resolve(incomplete("cancelled"));
  };

  return { evaluateLayout, terminate, size };
}