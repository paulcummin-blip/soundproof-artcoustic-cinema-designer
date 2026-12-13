// Collect the real Stage 1 evidence for the five frozen benchmark rooms, once, with the
// production engine unchanged (production default: adaptive search on). The practical
// placement judgement is then evaluated offline against these frozen results, so the
// benchmark never needs the engine again and the judgement can never change the evidence.
//
// Run: node --import ./test/_alias-register.mjs experiments/stage1-practical/collect.mjs [roomIndexes] [quantities]
// Writes: experiments/stage1-practical/results/room-<index>.json (read-only fixture data).
import fs from "node:fs";
import path from "node:path";
import { performance } from "node:perf_hooks";

import { ROOMS } from "../../test/fixtures/primaryLedBenchmark.mjs";
import { prepareStage1Context, evaluateCandidate } from "@/components/room/bass/stage1/stage1CandidateEvaluation";
import { runStage1SearchForQuantity } from "@/components/room/bass/stage1/stage1PlacementEngine";
import { DEFAULT_BEST_SUB_LAYOUT_PHYSICS } from "@/components/room/bass/best-layout/bestSubLayoutPhysicsSnapshot";

const [, , roomArg = "all", quantitiesArg = "1,2,4"] = process.argv;
const quantities = quantitiesArg.split(",").map(Number);
const indexes = roomArg === "all" ? ROOMS.map((_, i) => i) : roomArg.split(",").map(Number);
const outDir = path.resolve("experiments/stage1-practical/results");
fs.mkdirSync(outDir, { recursive: true });

for (const i of indexes) {
  const room = ROOMS[i];
  const seatingPositions = room.seats.map((s) => ({
    id: s.id, x: s.x, y: s.y, z: s.z ?? 1.2, earHeightM: s.z ?? 1.2, priority: s.priority, rowNumber: 1,
  }));
  const ctx = prepareStage1Context({
    roomDims: room.roomDims, rspPosition: room.rsp, seatingPositions, physicsOptions: DEFAULT_BEST_SUB_LAYOUT_PHYSICS,
  });
  const pool = { evaluate: async (candidate, options) => evaluateCandidate(candidate, ctx, options) };
  const existingPath = path.join(outDir, `room-${i}.json`);
  const existing = fs.existsSync(existingPath) ? JSON.parse(fs.readFileSync(existingPath, "utf8")) : null;
  const record = existing || { index: i, name: room.name, roomDims: room.roomDims, seatCount: room.seats.length, seatList: room.seats, quantities: {} };
  for (const quantity of quantities) {
    const t0 = performance.now();
    const result = await runStage1SearchForQuantity({
      roomDims: room.roomDims, rspPosition: room.rsp, seatingPositions, physicsOptions: DEFAULT_BEST_SUB_LAYOUT_PHYSICS,
      quantity, generationId: null, pool,
    });
    const timeMs = Math.round(performance.now() - t0);
    const finalist = [result.recommendationFinalist, ...(result.finalists || [])].find((f) => f?.id && f.id === result.recommendationId) || null;
    record.quantities[quantity] = {
      timeMs,
      uniqueArrangements: result.uniqueArrangementCount,
      recommendationStatus: result.recommendationStatus,
      qualificationSummary: result.qualificationSummary || null,
      recommendationId: result.recommendationId,
      finalist,
    };
    console.log(`${room.name} | ${quantity} sub | ${timeMs} ms | ${result.recommendationStatus} | ${finalist?.id}`);
    fs.writeFileSync(path.join(outDir, `room-${i}.json`), JSON.stringify(record));
  }
}
console.log("collect complete");