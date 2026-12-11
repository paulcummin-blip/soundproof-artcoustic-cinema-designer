// Stage 1 four-on-one-wall vs two sources at the pair centres.
// Uses the production Stage 1 evaluation (same simulation engine, same room,
// seating and physics) at the refinement resolution (32 PPO).
// Run: node --import ./test/_alias-register.mjs experiments/stage1-four-vs-two/compare.mjs
import { prepareStage1Context, evaluateCandidate } from "@/components/room/bass/stage1/stage1CandidateEvaluation";
import { DEFAULT_BEST_SUB_LAYOUT_PHYSICS } from "@/components/room/bass/best-layout/bestSubLayoutPhysicsSnapshot";

// Project "test systems" (6b1b2e7e975044869db47f3b), saved Stage 1 recommendation for four sources.
const room = { widthM: 4.4, lengthM: 6, heightM: 2.4 };
const seats = [
  ["seat-r1-c1", 1.3, "secondary"], ["seat-r1-c2", 1.9, "primary"],
  ["seat-r1-c3", 2.5, "primary"], ["seat-r1-c4", 3.1, "secondary"],
].map(([id, x, priority]) => ({ id, x, y: 3.053, z: 1.2, earHeightM: 1.2, priority, rowNumber: 1 }));
const STORED_FIRST = [[20.313833204053388, 106.68842781994415], [20.75864822945748, 106.36771938454109], [21.213203435596427, 106.04716286346633]];

const cand = (id, pts) => ({ id, familyId: "X", sources: pts.map(([xNorm, yNorm]) => ({ xNorm, yNorm })), searchTier: 1, symmetryState: "symmetric", seedDisplacement: 0 });
const four = cand("four", [[0.25, 1], [0.75, 1], [0.35, 1], [0.65, 1]]);
const two = cand("two", [[0.30, 1], [0.70, 1]]);

// Reproduce the stored evidence to identify the RSP the project used.
let rsp = null;
for (const y of [2.698, 2.7, 3.053]) {
  const ctx = prepareStage1Context({ roomDims: room, rspPosition: { x: 2.2, y, z: 1.2 }, seatingPositions: seats, physicsOptions: DEFAULT_BEST_SUB_LAYOUT_PHYSICS });
  const r = evaluateCandidate(four, ctx, { pointsPerOctave: 32, returnResponseEvidence: true });
  const first = r.responseEvidence.rspCurve.slice(0, 3).map((p) => p.spl);
  const err = Math.max(...first.map((v, i) => Math.abs(v - STORED_FIRST[i][1])));
  console.log(`RSP y=${y}: first three RSP points ${first.map((v) => v.toFixed(3)).join(", ")} | max error vs stored ${err.toFixed(4)} dB`);
  if (err < 0.01 && !rsp) rsp = y;
}
if (rsp == null) { console.log("could not reproduce stored evidence"); process.exit(1); }

const ctx = prepareStage1Context({ roomDims: room, rspPosition: { x: 2.2, y: rsp, z: 1.2 }, seatingPositions: seats, physicsOptions: DEFAULT_BEST_SUB_LAYOUT_PHYSICS });
const stats = (v) => { const m = v.reduce((a, b) => a + b, 0) / v.length; return { mean: m, sd: Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length) }; };
const band = (c, lo, hi) => c.filter((p) => p.frequency >= lo && p.frequency <= hi);

function describe(label, c) {
  const r = evaluateCandidate(c, ctx, { pointsPerOctave: 32, returnResponseEvidence: true });
  const ev = r.responseEvidence;
  const rspB = band(ev.rspCurve, 20, 80);
  const level = stats(rspB.map((p) => p.spl)).mean; // level normalisation: remove the RSP band mean
  const norm = (curve) => band(curve, 20, 80).map((p) => ({ f: p.frequency, v: p.spl - level }));
  const rspN = norm(ev.rspCurve);
  const seatN = Object.fromEntries(ev.seatCurves.map((s) => [s.originalSeatId, norm(s.responseData)]));
  const prio = Object.fromEntries(seats.map((s) => [s.id, s.priority]));
  const spread = (ids) => { const out = rspN.map((_, i) => { const v = ids.map((id) => seatN[id][i].v); return Math.max(...v) - Math.min(...v); }); return { worst: Math.max(...out), mean: out.reduce((a, b) => a + b, 0) / out.length }; };
  const pri = ids => ids.filter((id) => prio[id] === "primary");
  const sec = ids => ids.filter((id) => prio[id] === "secondary");
  const ids = Object.keys(seatN);
  const dev = (id) => { const d = seatN[id].map((p, i) => Math.abs(p.v - rspN[i].v)); return { worst: Math.max(...d), mean: d.reduce((a, b) => a + b, 0) / d.length }; };
  const q = r.qualification;
  console.log(`\n=== ${label} (${c.sources.length} sources) — level-normalised (RSP 20–80 Hz mean removed; absolute RSP mean ${level.toFixed(1)} dB)`);
  console.log(`RSP 20–80 Hz shape: SD ${stats(rspN.map((p) => p.v)).sd.toFixed(2)} dB, range ${(Math.max(...rspN.map(p=>p.v)) - Math.min(...rspN.map(p=>p.v))).toFixed(1)} dB, deepest depression ${r.screening.deepestRspDepression ? r.screening.deepestRspDepression.depthDb.toFixed(1) + " dB @ " + r.screening.deepestRspDepression.centreHz.toFixed(0) + " Hz" : "none"}`);
  for (const id of ids) console.log(`  ${id} (${prio[id]}): SD ${stats(seatN[id].map((p) => p.v)).sd.toFixed(2)} dB | vs RSP mean ${dev(id).mean.toFixed(2)} dB, worst ${dev(id).worst.toFixed(2)} dB`);
  const sp = spread(pri(ids)); const ss = spread(sec(ids)); const sa = spread(ids);
  console.log(`Primary seat-to-seat spread: worst ${sp.worst.toFixed(2)} dB, mean ${sp.mean.toFixed(2)} dB | Secondary spread: worst ${ss.worst.toFixed(2)} dB | all seats worst ${sa.worst.toFixed(2)} dB`);
  console.log(`Screening: severe Primary nulls ${r.screening.primarySevereProblemCount}, deepest Primary depression ${r.screening.deepestPrimaryDepression ? r.screening.deepestPrimaryDepression.depthDb.toFixed(1) + " dB @ " + r.screening.deepestPrimaryDepression.centreHz.toFixed(0) + " Hz" : "none"}, worst Primary spatial variation ${r.screening.worstPrimarySpatialVariation.toFixed(2)}, Primary smoothness ${(-r.screening.primaryResponseSmoothness).toFixed(2)}, Secondary consistency ${r.screening.secondarySpatialConsistency.toFixed(2)}, abs RSP level ${r.screening.efficiencyIndicator.toFixed(1)} dB`);
  console.log(`ADI qualification (${q.status}): P19 ±${q.p19.deviationDb.toFixed(2)} dB (Level ${q.p19.level}); Primary P20 worst ${q.p20.primary.worstDb.toFixed(2)} dB; Secondary P20 worst ${q.p20.secondary.worstDb.toFixed(2)} dB`);
}
describe("Four on one wall: 0.25/0.35/0.65/0.75 (x = 1.10, 1.54, 2.86, 3.30 m)", four);
describe("Two at the pair centres: 0.30/0.70 (x = 1.32, 3.08 m)", two);
