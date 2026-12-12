// Adaptive Stage 1 placement search: baseline vs adaptive, on the frozen benchmark rooms.
// Production engine, unchanged; the only difference between arms is `adaptive: false | true`.
// Records, per room and quantity: arrangements evaluated, calculation time, the adaptive
// decision (level and reasons) and the real acoustic evidence before and after.
//
// Run: node --import ./test/_alias-register.mjs experiments/stage1-adaptive/compare.mjs <roomIndex|all> [quantities] [outFile]
// Reads the frozen fixture only; writes only the output file (default /tmp).
import fs from "node:fs";
import { performance } from "node:perf_hooks";

import { ROOMS } from "../../test/fixtures/primaryLedBenchmark.mjs";
import { prepareStage1Context, evaluateCandidate } from "@/components/room/bass/stage1/stage1CandidateEvaluation";
import { runStage1SearchForQuantity } from "@/components/room/bass/stage1/stage1PlacementEngine";
import { createSourceTransferStore } from "@/components/room/bass/stage1/stage1SourceTransferStore";
import { DEFAULT_BEST_SUB_LAYOUT_PHYSICS } from "@/components/room/bass/best-layout/bestSubLayoutPhysicsSnapshot";

const [, , roomArg = "all", quantitiesArg = "1,2,4", outPath = "/tmp/stage1_adaptive_compare.json"] = process.argv;
const quantities = quantitiesArg.split(",").map(Number);
const indexes = roomArg === "all" ? ROOMS.map((_, i) => i) : roomArg.split(",").map(Number);
const r = (v, d = 2) => (Number.isFinite(v) ? Number(v.toFixed(d)) : null);

async function run(room, quantity, adaptive) {
  const seatingPositions = room.seats.map((s) => ({
    id: s.id, x: s.x, y: s.y, z: s.z ?? 1.2, earHeightM: s.z ?? 1.2, priority: s.priority, rowNumber: 1,
  }));
  const ctx = prepareStage1Context({
    roomDims: room.roomDims, rspPosition: room.rsp, seatingPositions, physicsOptions: DEFAULT_BEST_SUB_LAYOUT_PHYSICS,
  });
  const pool = { evaluate: async (candidate, options) => evaluateCandidate(candidate, ctx, options) };
  const t0 = performance.now();
  const result = await runStage1SearchForQuantity({
    roomDims: room.roomDims, rspPosition: room.rsp, seatingPositions, physicsOptions: DEFAULT_BEST_SUB_LAYOUT_PHYSICS,
    quantity, generationId: null, pool, adaptive,
  });
  const ms = performance.now() - t0;
  const a = result.adaptiveSearch;
  const best = result.finalists.find((f) => f.id === result.recommendationId) || result.recommendationFinalist || result.finalists[0];
  return {
    uniqueArrangements: result.uniqueArrangementCount,
    timeMs: r(ms, 0),
    status: result.recommendationStatus,
    qualifiedCount: result.qualificationSummary?.qualified,
    bestEvidence: a?.after ?? null,
    adaptive: a ? {
      level: a.level, reasons: a.reasons, waves: a.wavesRun, candidates: a.candidateCount, evaluated: a.evaluatedCount,
      refined: a.refinedCount, infeasible: a.infeasibleCount, before: a.before, after: a.after,
    } : null,
    recommendationId: result.recommendationId,
    bestSources: best?.sources?.map((s) => [s.xNorm, s.yNorm]),
  };
}

const out = [];
for (const i of indexes) {
  const room = ROOMS[i];
  for (const q of quantities) {
    const base = await run(room, q, false);
    const adapt = await run(room, q, true);
    const row = { room: room.name, dims: room.roomDims, seats: room.seats.length, quantity: q, base, adapt };
    out.push(row);
    fs.writeFileSync(outPath, JSON.stringify(out, null, 1));
    const a = adapt.adaptive;
    console.log(
      `${room.name} | ${q} sub | base ${base.uniqueArrangements} arr ${base.timeMs} ms ${base.status}`
      + ` | adaptive L${a?.level} [${(a?.reasons || []).join(",")}] ${adapt.uniqueArrangements} arr ${adapt.timeMs} ms ${adapt.status}`
      + ` | worst dB ${r(base.bestEvidence?.main ?? a?.before?.main)} -> ${r(a?.after?.main)}`,
    );
  }
}