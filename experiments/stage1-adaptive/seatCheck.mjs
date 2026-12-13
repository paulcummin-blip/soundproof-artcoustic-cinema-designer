// Per-seat evidence for the best single-source arrangement, baseline vs adaptive, on the frozen benchmark rooms.
// Read-only: production engine unchanged; reports each seat's own P20 deviation from the RSP and its response
// against the target, so a Secondary seat change can be judged against the provisional ±6 dB seat limit.
//
// Run: node --import ./test/_alias-register.mjs experiments/stage1-adaptive/seatCheck.mjs <roomIndex,...> [quantity]
import { ROOMS } from "../../test/fixtures/primaryLedBenchmark.mjs";
import { prepareStage1Context, evaluateCandidate } from "@/components/room/bass/stage1/stage1CandidateEvaluation";
import { runStage1SearchForQuantity } from "@/components/room/bass/stage1/stage1PlacementEngine";
import { DEFAULT_BEST_SUB_LAYOUT_PHYSICS } from "@/components/room/bass/best-layout/bestSubLayoutPhysicsSnapshot";

const [, , roomArg = "0,1", quantityArg = "1"] = process.argv;
const quantity = Number(quantityArg);
const r = (v) => (Number.isFinite(v) ? Number(v.toFixed(2)) : null);

async function run(room, adaptive) {
  const seatingPositions = room.seats.map((s) => ({
    id: s.id, x: s.x, y: s.y, z: s.z ?? 1.2, earHeightM: s.z ?? 1.2, priority: s.priority, rowNumber: 1,
  }));
  const ctx = prepareStage1Context({ roomDims: room.roomDims, rspPosition: room.rsp, seatingPositions, physicsOptions: DEFAULT_BEST_SUB_LAYOUT_PHYSICS });
  const pool = { evaluate: async (c, o) => evaluateCandidate(c, ctx, o) };
  const result = await runStage1SearchForQuantity({
    roomDims: room.roomDims, rspPosition: room.rsp, seatingPositions, physicsOptions: DEFAULT_BEST_SUB_LAYOUT_PHYSICS,
    quantity, generationId: null, pool, adaptive,
  });
  const best = result.finalists.find((f) => f.id === result.recommendationId) || result.recommendationFinalist || result.finalists[0];
  const q = best?.qualification || best?.evidence?.qualification || best?.recommendation?.qualification || null;
  return { status: result.recommendationStatus, sources: best?.sources?.map((s) => [r(s.xNorm), r(s.yNorm)]), q, keys: Object.keys(best || {}) };
}

for (const i of roomArg.split(",").map(Number)) {
  const room = ROOMS[i];
  const base = await run(room, false);
  const adapt = await run(room, true);
  console.log(`\n${room.name} | ${quantity} source | finalist keys: ${base.keys.join(",")}`);
  for (const [label, x] of [["baseline", base], ["adaptive", adapt]]) {
    console.log(`  ${label}: status=${x.status} sources=${JSON.stringify(x.sources)} limit=±${x.q?.p20?.limitDb ?? "6"}`);
    for (const s of x.q?.seatResults || []) console.log(`    ${s.seatId} ${s.priority} P20 vs RSP ${r(s.deviationDb)} dB`);
    for (const s of x.q?.responseQuality?.seats || []) console.log(`    ${s.seatId} ${s.priority} vs target ${r(s.deviationDb)} dB`);
    console.log(`    P19 ${r(x.q?.p19?.deviationDb)} | primary worst ${r(x.q?.p20?.primary?.worstDb)} | secondary worst ${r(x.q?.p20?.secondary?.worstDb)} | failures ${(x.q?.failures || []).map((f) => `${f.group}:${f.parameter}`).join(",")}`);
  }
}