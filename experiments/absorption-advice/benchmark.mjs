// ADI absorption advice on the five frozen benchmark rooms, with the production
// room-transfer engine. Records, per room: arrangements simulated, calculation
// time, the Primary measures before and after, the advice produced, and a
// plausibility sweep (uniform absorption 0.20 to 0.50) showing that more
// absorption never makes the Primary measures worse in aggregate.
//
// Run: node --import ./test/_alias-register.mjs experiments/absorption-advice/benchmark.mjs [outFile]
// Reads the frozen fixture only; writes only the output file (default /tmp).
import fs from "node:fs";
import { performance } from "node:perf_hooks";

import { ROOMS } from "../../test/fixtures/primaryLedBenchmark.mjs";
import { DEFAULT_BEST_SUB_LAYOUT_PHYSICS } from "@/components/room/bass/best-layout/bestSubLayoutPhysicsSnapshot";
import { computeNormalizedRoomTransfer } from "@/components/room/bass/normalizedRoomTransferEngine";
import { runAbsorptionAdviceForDesign } from "@/components/room/bass/absorption/absorptionAdviceRun";
import { measureAbsorptionResponse, ABSORPTION_POINTS_PER_OCTAVE, ABSORPTION_LEVELS } from "@/components/room/bass/absorption/absorptionAdvice";

const outPath = process.argv[2] || "/tmp/absorption_advice_benchmark.json";
const r = (v, d = 2) => (Number.isFinite(v) ? Number(v.toFixed(d)) : null);
const uniform = (v) => ({ front: v, back: v, left: v, right: v, ceiling: v, floor: v });

function designOf(room) {
  const tuning = room.savedEffectiveTuning || [];
  const sources = room.expected.cabinetCentres.map(([x, y, z], i) => {
    const t = tuning[i] || {};
    return { id: `sub-${i + 1}`, modelKey: "", x, y, z, tuning: { gainDb: t.gainDb ?? 0, delayMs: t.delayMs ?? 0, polarity: t.polarity ?? 0 } };
  });
  const seatingPositions = room.seats.map((s) => ({ id: s.id, x: s.x, y: s.y, z: s.z ?? 1.2, priority: s.priority }));
  return {
    roomDims: room.roomDims, rspPosition: room.rsp, seatingPositions, sources,
    physicsOptions: { ...DEFAULT_BEST_SUB_LAYOUT_PHYSICS, surfaceAbsorption: uniform(0.3) },
  };
}

const rows = [];
for (const room of ROOMS) {
  const design = designOf(room);
  const t0 = performance.now();
  const run = await runAbsorptionAdviceForDesign(design);
  const ms = performance.now() - t0;

  const sweep = ABSORPTION_LEVELS.map((level) => {
    const t = computeNormalizedRoomTransfer({
      roomDims: design.roomDims, rspPosition: design.rspPosition, seatingPositions: design.seatingPositions,
      subsForSimulation: design.sources,
      physicsOptions: { ...design.physicsOptions, enableReflections: false, surfaceAbsorption: uniform(level) },
      pointsPerOctave: ABSORPTION_POINTS_PER_OCTAVE,
    });
    const m = measureAbsorptionResponse(t, design.seatingPositions, design.sources);
    return { level, responseDb: r(m.responseDb), cancellationDb: r(m.cancellationDb), consistencyDb: r(m.consistencyDb) };
  });

  const row = {
    room: room.name, sources: design.sources.length, primarySeats: room.seats.filter((s) => s.priority !== "secondary").length,
    evaluations: run.evaluations, timeMs: Math.round(ms), msPerEvaluation: Math.round(ms / run.evaluations),
    baseline: run.baseline && { responseDb: r(run.baseline.responseDb), cancellationDb: r(run.baseline.cancellationDb), consistencyDb: r(run.baseline.consistencyDb) },
    final: run.final && { responseDb: r(run.final.responseDb), cancellationDb: r(run.final.cancellationDb), consistencyDb: r(run.final.consistencyDb) },
    accepted: run.accepted.map((a) => ({ stage: a.stage, level: a.level, gains: { response: r(a.gains.response), cancellation: r(a.gains.cancellation), consistency: r(a.gains.consistency) } })),
    advice: run.advice?.message ?? null,
    uniformSweep: sweep,
  };
  rows.push(row);
  console.log(JSON.stringify(row));
}
fs.writeFileSync(outPath, JSON.stringify(rows, null, 2));
console.log("written", outPath);