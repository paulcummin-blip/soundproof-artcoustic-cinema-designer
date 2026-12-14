// Stage 1 electronic optimisation: neutral versus demonstrated-optimised, on the five frozen
// benchmark rooms and the "test 14/12" design. The production engine is run twice per room and
// quantity (electronic off, electronic on) with a pool that shares source transfers exactly as the
// production worker pool does.
//
// Run: node --import ./test/_alias-register.mjs experiments/stage1-electronic/run.mjs [rooms] [quantities]
//   rooms: "all" (default) | comma list of indexes (0-4 frozen rooms, 5 = test 14/12)
// Writes experiments/stage1-electronic/results/room-<n>.json
import fs from "node:fs";
import path from "node:path";
import { performance } from "node:perf_hooks";

import { ROOMS } from "../../test/fixtures/primaryLedBenchmark.mjs";
import { prepareStage1Context, evaluateCandidate, computeStage1SourceTransfer } from "@/components/room/bass/stage1/stage1CandidateEvaluation";
import { runStage1SearchForQuantity } from "@/components/room/bass/stage1/stage1PlacementEngine";
import { DEFAULT_BEST_SUB_LAYOUT_PHYSICS } from "@/components/room/bass/best-layout/bestSubLayoutPhysicsSnapshot";

// "test 14/12": 4.5 x 6.0 x 2.4 m, seven seats (3 + 4), Primary at r1-c2, r2-c2, r2-c3. The RSP is
// taken at the Row 1 centre seat (the project is on auto-from-screen RSP; this is the nearest
// seat-bound equivalent and is stated in the report).
const TEST_1412 = {
  name: "test 14/12",
  roomDims: { widthM: 4.5, lengthM: 6, heightM: 2.4 },
  rsp: { id: "rsp", x: 2.25, y: 2.599290743551132, z: 1.2, __isSyntheticRsp: true },
  seats: [
    { id: "seat-r1-c1", x: 1.65, y: 2.599290743551132, z: 1.2, priority: "secondary" },
    { id: "seat-r1-c2", x: 2.25, y: 2.599290743551132, z: 1.2, priority: "primary" },
    { id: "seat-r1-c3", x: 2.85, y: 2.599290743551132, z: 1.2, priority: "secondary" },
    { id: "seat-r2-c1", x: 1.35, y: 4.399290743551132, z: 1.6, priority: "secondary" },
    { id: "seat-r2-c2", x: 1.95, y: 4.399290743551132, z: 1.6, priority: "primary" },
    { id: "seat-r2-c3", x: 2.55, y: 4.399290743551132, z: 1.6, priority: "primary" },
    { id: "seat-r2-c4", x: 3.15, y: 4.399290743551132, z: 1.6, priority: "secondary" },
  ],
};
const ALL_ROOMS = [...ROOMS, TEST_1412];

const [, , roomArg = "all", quantitiesArg = "1,2,4"] = process.argv;
const quantities = quantitiesArg.split(",").map(Number);
const indexes = roomArg === "all" ? ALL_ROOMS.map((_, i) => i) : roomArg.split(",").map(Number);
const outDir = path.resolve("experiments/stage1-electronic/results");
fs.mkdirSync(outDir, { recursive: true });

const brief = (f) => !f ? null : {
  id: f.id,
  sources: f.sources.map((s) => [s.xNorm, s.yNorm]),
  status: f.qualification?.status,
  p19: f.qualification?.p19?.deviationDb,
  p19Level: f.qualification?.p19?.level,
  primary: f.qualification?.p20?.primary?.worstDb ?? null,
  secondary: f.qualification?.p20?.secondary?.worstDb ?? null,
  electronic: f.electronic ? {
    applied: f.electronic.applied, reason: f.electronic.reason, tuning: f.electronic.tuning,
    improvementDb: f.electronic.improvementDb, retention: f.electronic.retention, symmetry: f.electronic.symmetry,
    neutral: f.electronic.neutral ? {
      status: f.electronic.neutral.qualification?.status,
      p19: f.electronic.neutral.qualification?.p19?.deviationDb,
      primary: f.electronic.neutral.qualification?.p20?.primary?.worstDb ?? null,
      secondary: f.electronic.neutral.qualification?.p20?.secondary?.worstDb ?? null,
    } : null,
    searchMs: f.electronic.searchMs,
  } : null,
};

for (const i of indexes) {
  const room = ALL_ROOMS[i];
  const seatingPositions = room.seats.map((s) => ({
    id: s.id, x: s.x, y: s.y, z: s.z ?? 1.2, earHeightM: s.z ?? 1.2, priority: s.priority, rowNumber: 1,
  }));
  const ctx = prepareStage1Context({
    roomDims: room.roomDims, rspPosition: room.rsp, seatingPositions, physicsOptions: DEFAULT_BEST_SUB_LAYOUT_PHYSICS,
  });
  const pool = {
    evaluate: async (candidate, options) => evaluateCandidate(candidate, ctx, options),
    computeSource: async (source, options) => computeStage1SourceTransfer(source, ctx, options.pointsPerOctave),
  };
  const record = { index: i, name: room.name, seatCount: room.seats.length, quantities: {} };
  for (const quantity of quantities) {
    const run = async (electronic) => {
      const t0 = performance.now();
      const result = await runStage1SearchForQuantity({
        roomDims: room.roomDims, rspPosition: room.rsp, seatingPositions, physicsOptions: DEFAULT_BEST_SUB_LAYOUT_PHYSICS,
        quantity, generationId: null, pool, electronic,
      });
      const finalist = [result.recommendationFinalist, ...(result.finalists || [])].find((f) => f?.id && f.id === result.recommendationId) || null;
      return {
        timeMs: Math.round(performance.now() - t0),
        recommendationStatus: result.recommendationStatus,
        refined: result.refinementCandidateCount,
        qualificationSummary: result.qualificationSummary,
        recommended: brief(finalist),
        bytes: JSON.stringify(result.finalists).length,
      };
    };
    const neutral = await run(false);
    const optimised = await run(true);
    record.quantities[quantity] = { neutral, optimised };
    console.log(`${room.name} | ${quantity} sub | neutral ${neutral.timeMs} ms ${neutral.recommendationStatus} | optimised ${optimised.timeMs} ms ${optimised.recommendationStatus} | ${optimised.recommended?.electronic?.applied ? "tuned" : "neutral"}`);
    fs.writeFileSync(path.join(outDir, `room-${i}.json`), JSON.stringify(record, null, 1));
  }
}
console.log("electronic validation complete");