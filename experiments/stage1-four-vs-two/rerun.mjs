// Re-runs the corrected Stage 1 search on the "test systems" project inputs.
// Run: node --import ./test/_alias-register.mjs experiments/stage1-four-vs-two/rerun.mjs
import { runStage1SearchForQuantity } from "@/components/room/bass/stage1/stage1PlacementEngine";
import { prepareStage1Context, evaluateCandidate } from "@/components/room/bass/stage1/stage1CandidateEvaluation";
import { stage1CandidateFeasibility } from "@/components/room/bass/stage1/stage1PhysicalFeasibility";
import { DEFAULT_BEST_SUB_LAYOUT_PHYSICS } from "@/components/room/bass/best-layout/bestSubLayoutPhysicsSnapshot";

const room = { widthM: 4.4, lengthM: 6, heightM: 2.4 };
const seats = [1.3, 1.9, 2.5, 3.1].map((x, i) => ({ id: `seat-r1-c${i + 1}`, x, y: 3.053, z: 1.2, earHeightM: 1.2, rowNumber: 1, priority: i === 1 || i === 2 ? "primary" : "secondary" }));
const rsp = { x: 2.2, y: 3.053, z: 1.2 };
const ctx = prepareStage1Context({ roomDims: room, rspPosition: rsp, seatingPositions: seats, physicsOptions: DEFAULT_BEST_SUB_LAYOUT_PHYSICS });
const pool = { evaluate: async (c, o) => evaluateCandidate(c, ctx, o) };
const f2 = (v) => (Number.isFinite(v) ? v.toFixed(2) : "–");
for (const quantity of [1, 2, 4]) {
  const t = Date.now();
  const r = await runStage1SearchForQuantity({ roomDims: room, rspPosition: rsp, seatingPositions: seats, physicsOptions: DEFAULT_BEST_SUB_LAYOUT_PHYSICS, quantity, generationId: null, pool });
  console.log(`\n=== ${quantity} source(s): ${r.recommendationStatus}, recommendation ${r.recommendationId}  | excluded as unbuildable ${r.physicallyInfeasibleCount}, evaluated ${r.candidateCount}  (${((Date.now() - t) / 1000).toFixed(1)} s)`);
  const shown = r.recommendationFinalist ? [r.recommendationFinalist, ...r.finalists] : r.finalists;
  for (const f of shown) {
    const q = f.qualification;
    const feas = stage1CandidateFeasibility({ sources: f.sources }, room).feasible;
    console.log(`  ${f.id === r.recommendationId ? "★" : " "} ${f.id}  x[m]=${f.sources.map((s) => (s.xNorm * room.widthM).toFixed(2) + "/" + (s.yNorm * room.lengthM).toFixed(1)).join(" ")}  buildable=${feas}  ${q ? `${q.status} P19 ±${f2(q.p19?.deviationDb)} PriP20 ${f2(q.p20?.primary?.worstDb)} SecP20 ${f2(q.p20?.secondary?.worstDb)}` : "not assessed"}`);
  }
}