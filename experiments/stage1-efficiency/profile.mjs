// Stage 1 recommendation workload for "test 12/12" (saved fingerprint
// stage1:v1:99482e238357fd85): the real search for one, two and four sources.
//
// Modes:
//   serial  (default)  one thread; reports evaluations, source transfers, unique
//                      source transfers and CPU time per quantity and pass.
//   workers            the real 3-worker pool (node worker_threads running the real
//                      stage1Evaluation.worker.js); reports ELAPSED recommendation
//                      delivery time, the number the dealer waits.
//
// Run: node --import ./test/_alias-register.mjs experiments/stage1-efficiency/profile.mjs [serial|workers]
import { Worker } from "node:worker_threads";
import { runFullStage1Search, runStage1SearchForQuantity } from "@/components/room/bass/stage1/stage1PlacementEngine";
import { prepareStage1Context, evaluateCandidate } from "@/components/room/bass/stage1/stage1CandidateEvaluation";
import { createStage1EvaluationPool } from "@/components/room/bass/stage1/stage1EvaluationPool";
import { DEFAULT_BEST_SUB_LAYOUT_PHYSICS } from "@/components/room/bass/best-layout/bestSubLayoutPhysicsSnapshot";

const mode = process.argv[2] || "serial";
const room = { widthM: 4.5, lengthM: 6, heightM: 2.4 };
const y = 2.6499616583000143;
const seat = (n, x, priority) => ({ id: `seat-r1-c${n}`, x, y, z: 1.2, rowNumber: 1, positionSource: "user", platformHeightM: 0, priority });
const seats = [seat(1, 1.65, "secondary"), seat(2, 2.25, "primary"), seat(3, 2.85, "secondary")];
const rsp = { x: 2.25, y: 2.648, z: 1.2 };
const base = { roomDims: room, rspPosition: rsp, seatingPositions: seats, physicsOptions: DEFAULT_BEST_SUB_LAYOUT_PHYSICS };

if (mode === "workers") {
  // Adapt a node worker_thread to the browser Worker surface the pool expects.
  const workerFactory = () => {
    const w = new Worker(new URL("./nodeWorkerShim.mjs", import.meta.url), { execArgv: ["--import", "./test/_alias-register.mjs"] });
    return {
      addEventListener: (type, fn) => {
        if (type === "message") w.on("message", (data) => fn({ data }));
        else if (type === "error") w.on("error", (e) => fn({ message: e.message }));
      },
      postMessage: (m) => w.postMessage(m),
      terminate: () => w.terminate(),
    };
  };
  const runs = Number(process.argv[3] || 1);
  for (let i = 0; i < runs; i += 1) {
    const t = performance.now();
    const pool = createStage1EvaluationPool({ size: 3, context: base, workerFactory, timeoutMs: 600000 });
    const out = await runFullStage1Search({ ...base, generationId: null, recommendationQuantities: [1, 2, 4], pool, stage1Concurrency: 3 });
    pool.terminateAll();
    const ms = performance.now() - t;
    const rec = Object.values(out.results).map((r) => `${r.quantity}:${r.recommendationId}`).join("  ");
    console.log(`run ${i + 1}: elapsed ${(ms / 1000).toFixed(2)} s   ${rec}`);
  }
  process.exit(0);
}

const ctx = prepareStage1Context(base);
const rows = [];
const pool = {
  evaluate: async (candidate, options) => {
    const t = performance.now();
    const result = evaluateCandidate(candidate, ctx, options);
    rows.push({
      ppo: options?.pointsPerOctave ?? 8,
      n: candidate.sources.length,
      keys: candidate.sources.map((s) => `${s.xNorm}/${s.yNorm}`),
      ms: performance.now() - t,
    });
    return result;
  },
};
const total = performance.now();
for (const quantity of [1, 2, 4]) {
  const start = rows.length;
  await runStage1SearchForQuantity({ ...base, quantity, generationId: null, pool });
  const mine = rows.slice(start);
  for (const ppo of [...new Set(mine.map((r) => r.ppo))]) {
    const pass = mine.filter((r) => r.ppo === ppo);
    const instances = pass.reduce((s, r) => s + r.n, 0);
    const unique = new Set(pass.flatMap((r) => r.keys)).size;
    console.log(`${quantity} src ${String(ppo).padStart(2)} PPO: ${String(pass.length).padStart(3)} evaluations ${String(instances).padStart(3)} source transfers ${String(unique).padStart(3)} unique   ${pass.reduce((s, r) => s + r.ms, 0).toFixed(0)} ms`);
  }
}
const distinct = (f) => new Set(rows.flatMap((r) => r.keys.map((k) => f(r, k)))).size;
console.log(`ALL: ${rows.length} evaluations, ${rows.reduce((s, r) => s + r.n, 0)} source transfers, ${distinct((r, k) => `${r.ppo}:${k}`)} unique (position, resolution), serial CPU ${(performance.now() - total).toFixed(0)} ms`);