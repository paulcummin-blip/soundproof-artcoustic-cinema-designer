// Stage 1 physical feasibility: the SUB3-12 footprint (600 x 255 mm) is the one
// physical reference for discovery, validation and the plan illustration.
// Run: node --import ./test/_alias-register.mjs --test test/stage1-physical-feasibility.test.mjs
import test from "node:test";
import assert from "node:assert/strict";

import {
  stage1CabinetPlacement,
  stage1CandidateFeasibility,
} from "@/components/room/bass/stage1/stage1PhysicalFeasibility";
import { stage1CabinetFootprint } from "@/components/room/bass/bda/stage1CabinetFootprint";
import { getCabinetWidthM, getCabinetDepthM } from "@/components/utils/subwooferInstanceMigration";
import { generateStage1Candidates } from "@/components/room/bass/stage1/stage1CandidateGenerator";
import { generateAddedCoverageCandidates } from "@/components/room/bass/stage1/stage1AddedCoverage";
import { runStage1SearchForQuantity } from "@/components/room/bass/stage1/stage1PlacementEngine";
import { prepareStage1Context, evaluateCandidate } from "@/components/room/bass/stage1/stage1CandidateEvaluation";
import { compareScreeningResults } from "@/components/room/bass/stage1/stage1Screening";
import { DEFAULT_BEST_SUB_LAYOUT_PHYSICS } from "@/components/room/bass/best-layout/bestSubLayoutPhysicsSnapshot";

// The project in which the overlapping recommendation was seen.
const ROOM = { widthM: 4.4, lengthM: 6, heightM: 2.4 };
const cand = (points) => ({ sources: points.map(([xNorm, yNorm]) => ({ xNorm, yNorm })) });
const near = (a, b, e = 1e-9) => Math.abs(a - b) < e;

test("the physical reference is the SUB3-12 footprint, 600 x 255 mm", () => {
  assert.ok(near(getCabinetWidthM("sub3-12", "vertical"), 0.6));
  assert.ok(near(getCabinetDepthM("sub3-12"), 0.255));
  const f = stage1CabinetFootprint({ x: 2.2, y: 0 }, ROOM);
  assert.ok(near(f.width, 0.6) && near(f.height, 0.255));
});

test("the recommended 'four on one wall' row (x = 1.10, 1.54, 2.86, 3.30 m) overlaps and is infeasible", () => {
  // 0.44 m between neighbours, but each SUB3-12 is 0.60 m wide.
  const result = stage1CandidateFeasibility(cand([[0.25, 1], [0.75, 1], [0.35, 1], [0.65, 1]]), ROOM);
  assert.deepEqual(result, { feasible: false, reason: "cabinet-overlap" });
});

test("a row that clears the cabinets is feasible; touching is not an overlap", () => {
  assert.equal(stage1CandidateFeasibility(cand([[0.15, 1], [0.85, 1], [0.35, 1], [0.65, 1]]), ROOM).feasible, true);
  // Exactly one cabinet width between centres: touching, not overlapping.
  const touching = { widthM: 6, lengthM: 6 };
  assert.equal(stage1CandidateFeasibility(cand([[0.4, 0], [0.5, 0]]), touching).feasible, true);
  assert.equal(stage1CandidateFeasibility(cand([[0.4, 0], [0.49, 0]]), touching).reason, "cabinet-overlap");
});

test("a cabinet that cannot be centred on its source without leaving the room is infeasible", () => {
  // 0.05 x 4.4 m = 0.22 m from the side wall, inside half a cabinet width.
  assert.equal(stage1CandidateFeasibility(cand([[0.05, 0], [0.95, 0]]), ROOM).reason, "cabinet-outside-room");
  assert.equal(stage1CandidateFeasibility(cand([[0.02, 0], [0.98, 0]]), ROOM).feasible, false);
});

test("a source exactly in a corner stands the cabinet flush in that corner", () => {
  const corners = cand([[0, 0], [1, 0], [0, 1], [1, 1]]);
  assert.equal(stage1CandidateFeasibility(corners, ROOM).feasible, true);
  const p = stage1CabinetPlacement({ x: 0, y: 0 }, ROOM);
  assert.ok(p.fits && p.x < 0.02 && p.y < 0.02);
});

test("side-wall cabinets are turned 90 degrees: their long edge runs along the wall", () => {
  const p = stage1CabinetPlacement({ x: 0, y: 3 }, ROOM);
  assert.ok(near(p.width, 0.255) && near(p.height, 0.6) && p.wall === "left");
  // 0.45 / 0.55 of a 6 m wall: 0.6 m between centres, cabinets touch.
  assert.equal(stage1CandidateFeasibility(cand([[0, 0.45], [0, 0.55]]), ROOM).feasible, true);
  assert.equal(stage1CandidateFeasibility(cand([[0, 0.46], [0, 0.55]]), ROOM).reason, "cabinet-overlap");
});

test("a front-wall and a side-wall cabinet near a corner are checked against each other", () => {
  // Front cabinet mid-wall; side cabinet 0.36 m from the front wall: clear of each other.
  assert.equal(stage1CandidateFeasibility(cand([[0.5, 0], [0, 0.06]]), ROOM).feasible, true);
  // Front cabinet close to the side wall: the side cabinet's long edge reaches into it.
  assert.deepEqual(stage1CandidateFeasibility(cand([[0.08, 0], [0, 0.06]]), ROOM),
    { feasible: false, reason: "cabinet-overlap" });
});

test("the illustration is drawn where feasibility was checked: centred on the simulated source along the wall", () => {
  for (const [x, y] of [[1.54, 6], [2.2, 0], [0.85, 0]]) {
    const f = stage1CabinetFootprint({ x, y }, ROOM);
    assert.ok(f.fits, "fits");
    assert.ok(near(f.x + f.width / 2, x), `centred on x = ${x}`);
  }
  const side = stage1CabinetFootprint({ x: 0, y: 3 }, ROOM);
  assert.ok(side.fits && near(side.y + side.height / 2, 3));
  // An infeasible source is not silently moved and still presented as acceptable.
  assert.equal(stage1CabinetFootprint({ x: 0.22, y: 0 }, ROOM).fits, false);
});

test("the added-coverage generator no longer offers rows SUB3-12 cabinets would overlap", () => {
  const rows = generateAddedCoverageCandidates(4, generateStage1Candidates(4).candidates, ROOM);
  assert.ok(rows.length > 0);
  for (const row of rows) assert.equal(stage1CandidateFeasibility(row, ROOM).feasible, true, row.id);
  assert.ok(!rows.some((r) => r.id === "FOUR_SINGLE_WALL_ROW:0.25_1|0.75_1|0.35_1|0.65_1"));
});

test("engine: no finalist, refinement or recommendation is an overlapping layout", async () => {
  const seats = [1.3, 1.9, 2.5, 3.1].map((x, i) => ({
    id: `seat-r1-c${i + 1}`, x, y: 3.053, z: 1.2, earHeightM: 1.2, rowNumber: 1,
    priority: i === 1 || i === 2 ? "primary" : "secondary",
  }));
  const rsp = { x: 2.2, y: 3.053, z: 1.2 };
  const physicsOptions = DEFAULT_BEST_SUB_LAYOUT_PHYSICS;
  const ctx = prepareStage1Context({ roomDims: ROOM, rspPosition: rsp, seatingPositions: seats, physicsOptions });
  const pool = { evaluate: async (c, o) => evaluateCandidate(c, ctx, o) };
  const result = await runStage1SearchForQuantity({
    roomDims: ROOM, rspPosition: rsp, seatingPositions: seats, physicsOptions, quantity: 4, generationId: null, pool,
  });
  assert.ok(result.physicallyInfeasibleCount > 0, "infeasible candidates were excluded before evaluation");
  assert.ok(result.finalists.length > 0);
  const toCandidate = (f) => ({ sources: f.sources.map((s) => ({ xNorm: s.xNorm, yNorm: s.yNorm })) });
  for (const f of result.finalists) assert.equal(stage1CandidateFeasibility(toCandidate(f), ROOM).feasible, true, f.id);
  if (result.recommendationFinalist) {
    assert.equal(stage1CandidateFeasibility(toCandidate(result.recommendationFinalist), ROOM).feasible, true);
  }
  const all = [...result.finalists, ...(result.refinedCandidates || [])];
  for (const f of all) {
    assert.equal(stage1CandidateFeasibility(toCandidate(f), ROOM).feasible, true, f.id);
    assert.deepEqual(f.sources.map(s => s.yNorm).sort(), [0,0,1,1], f.id);
  }
  assert.notEqual(result.recommendationId, "FOUR_SINGLE_WALL_ROW:0.25_1|0.75_1|0.35_1|0.65_1");
});

test("ranking: the absolute RSP transfer level (summed output) never ranks a placement", () => {
  const base = {
    primarySevereProblemCount: 0, worstPrimarySpatialVariation: 0.5, primaryResponseSmoothness: -3,
    primaryRspCoherence: -0.1, secondarySpatialConsistency: 1, familyPreferenceRank: 2,
  };
  const quiet = { id: "A", screening: { ...base, efficiencyIndicator: 98.6 } };
  const loud = { id: "B", screening: { ...base, efficiencyIndicator: 104.6 } };
  // Identical placement evidence: order is decided by identity, never by +6 dB of summed output.
  assert.ok(compareScreeningResults(quiet, loud) < 0);
  assert.ok(compareScreeningResults({ ...loud, id: "A" }, { ...quiet, id: "B" }) < 0, "louder does not win when it is first alphabetically either way");
  const loudWins = compareScreeningResults({ id: "Z", screening: { ...base, efficiencyIndicator: 130 } }, { id: "A", screening: { ...base, efficiencyIndicator: 90 } });
  assert.ok(loudWins > 0, "a 40 dB louder placement does not outrank an equal one");
  // A real placement difference still decides.
  const better = { id: "Z", screening: { ...base, worstPrimarySpatialVariation: 0.1, efficiencyIndicator: 90 } };
  assert.ok(compareScreeningResults(better, { id: "A", screening: { ...base, efficiencyIndicator: 130 } }) < 0);
});