// Release verification for "test 12/12": real 3-worker search, then the dealer-facing
// recommendation. Writes full-precision results to the file given as argv[2].
import { Worker } from "node:worker_threads";
import fs from "node:fs";
import { runFullStage1Search } from "@/components/room/bass/stage1/stage1PlacementEngine";
import { createStage1EvaluationPool } from "@/components/room/bass/stage1/stage1EvaluationPool";
import { buildStage1Recommendations } from "@/components/room/bass/bda/stage1RecommendationSelection";
import { prepareStage1Context } from "@/components/room/bass/stage1/stage1CandidateEvaluation";
import { DEFAULT_BEST_SUB_LAYOUT_PHYSICS } from "@/components/room/bass/best-layout/bestSubLayoutPhysicsSnapshot";

const room = { widthM: 4.5, lengthM: 6, heightM: 2.4 };
const y = 2.6499616583000143;
const seat = (n, x, priority) => ({ id: `seat-r1-c${n}`, x, y, z: 1.2, rowNumber: 1, positionSource: "user", platformHeightM: 0, priority });
const seats = [seat(1, 1.65, "secondary"), seat(2, 2.25, "primary"), seat(3, 2.85, "secondary")];
const base = { roomDims: room, rspPosition: { x: 2.25, y: 2.648, z: 1.2 }, seatingPositions: seats, physicsOptions: DEFAULT_BEST_SUB_LAYOUT_PHYSICS };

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

const t = performance.now();
const pool = createStage1EvaluationPool({ size: 3, context: base, workerFactory, timeoutMs: 600000 });
const out = await runFullStage1Search({ ...base, generationId: null, recommendationQuantities: [1, 2, 4], pool, stage1Concurrency: 3 });
pool.terminateAll();
const elapsed = (performance.now() - t) / 1000;

const state = {
  status: "complete",
  one_sub_result: out.results[1] ?? out.results.one_sub_result,
  two_sub_result: out.results[2] ?? out.results.two_sub_result,
  four_sub_result: out.results[4] ?? out.results.four_sub_result,
};
const resultsByQuantity = Object.values(out.results);
const dump = resultsByQuantity.map((r) => ({
  quantity: r.quantity, recommendationId: r.recommendationId, status: r.recommendationStatus,
  candidateCount: r.candidateCount,
  finalists: r.finalists.map((f) => ({ id: f.id, screening: f.screening, qualification: f.qualification })),
}));
fs.writeFileSync(process.argv[2], JSON.stringify(dump));

let recommended = "n/a";
try {
  const options = buildStage1Recommendations({ ...state, fingerprint: prepareStage1Context(base).fingerprint }, base);
  const pref = options.find((o) => o?.recommendation?.simplerLayout)?.recommendation.simplerLayout;
  recommended = `options ${options.length} | preferred quantity ${pref?.preferredQuantity ?? JSON.stringify(pref)} | earned ${JSON.stringify((pref?.earned || []).map((e) => e.quantity))} | notEarned ${JSON.stringify((pref?.notEarned || []).map((e) => [e.quantity, +e.improvementDb.toFixed(2)]))}`;
} catch (e) { recommended = `selection unavailable: ${e.message}`; }
console.log(`elapsed ${elapsed.toFixed(2)} s | candidates ${resultsByQuantity.map((r) => `${r.quantity}:${r.candidateCount}`).join(" ")} | ${recommended}`);
process.exit(0);