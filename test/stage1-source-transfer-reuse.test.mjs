// Source transfers are calculated once and reused (calculation efficiency).
//
// The reuse is exact: a candidate that sums a supplied transfer must produce the
// identical response, screening and qualification to the last bit, at the same
// resolution. And a search that reuses them must find the identical recommendation.
//
// Run: node --import ./test/_alias-register.mjs --test test/stage1-source-transfer-reuse.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import {
  prepareStage1Context, evaluateCandidate, computeStage1SourceTransfer, stage1SourceTransferKey,
} from "@/components/room/bass/stage1/stage1CandidateEvaluation";
import { createSourceTransferStore } from "@/components/room/bass/stage1/stage1SourceTransferStore";
import { runStage1SearchForQuantity } from "@/components/room/bass/stage1/stage1PlacementEngine";
import { STAGE1_REFINEMENT_POINTS_PER_OCTAVE, STAGE1_POINTS_PER_OCTAVE } from "@/components/room/bass/stage1/stage1Constants";
import { DEFAULT_BEST_SUB_LAYOUT_PHYSICS } from "@/components/room/bass/best-layout/bestSubLayoutPhysicsSnapshot";

const room = { widthM: 4.5, lengthM: 6, heightM: 2.4 };
const y = 2.6499616583000143;
const seat = (n, x, priority) => ({ id: `seat-r1-c${n}`, x, y, z: 1.2, rowNumber: 1, positionSource: "user", platformHeightM: 0, priority });
const seats = [seat(1, 1.65, "secondary"), seat(2, 2.25, "primary"), seat(3, 2.85, "secondary")];
const rsp = { x: 2.25, y: 2.648, z: 1.2 };
const base = { roomDims: room, rspPosition: rsp, seatingPositions: seats, physicsOptions: DEFAULT_BEST_SUB_LAYOUT_PHYSICS };
const ctx = prepareStage1Context(base);
const src = (xNorm, yNorm) => ({ xNorm, yNorm });

const transfersFor = (candidate, ppo) => Object.fromEntries(
  candidate.sources.map((s) => [stage1SourceTransferKey(s, ppo), computeStage1SourceTransfer(s, ctx, ppo)]),
);

test("a supplied source transfer gives the identical response, screening and qualification", () => {
  const candidates = [
    { id: "a", familyId: "F", sources: [src(0.4, 0), src(0.6, 1)] },
    // The same positions at different source indices: a transfer does not depend on its index.
    { id: "b", familyId: "F", sources: [src(0.6, 1), src(0.33, 0), src(0.4, 0)] },
  ];
  for (const ppo of [STAGE1_POINTS_PER_OCTAVE, STAGE1_REFINEMENT_POINTS_PER_OCTAVE]) {
    for (const candidate of candidates) {
      const options = { pointsPerOctave: ppo, returnResponseEvidence: ppo === STAGE1_REFINEMENT_POINTS_PER_OCTAVE };
      const plain = evaluateCandidate(candidate, ctx, options);
      const reused = evaluateCandidate(candidate, ctx, { ...options, sourceTransfers: transfersFor(candidate, ppo) });
      assert.deepEqual(reused.transfer.rspCurve, plain.transfer.rspCurve);
      assert.deepEqual(reused.transfer.seatCurves, plain.transfer.seatCurves);
      assert.deepEqual(reused.screening, plain.screening);
      assert.deepEqual(reused.qualification, plain.qualification);
    }
  }
});

test("a transfer is only reused at the resolution it was calculated at", () => {
  const s = src(0.4, 0);
  assert.notEqual(stage1SourceTransferKey(s, 8), stage1SourceTransferKey(s, 32));
  const coarse = computeStage1SourceTransfer(s, ctx, 8);
  const fine = computeStage1SourceTransfer(s, ctx, 32);
  assert.ok(fine.__rsp__.freqsHz.length > 3 * coarse.__rsp__.freqsHz.length, "32 PPO is not a reduced-resolution transfer");
});

test("a source the store does not hold is simply calculated by the candidate", () => {
  const candidate = { id: "c", familyId: "F", sources: [src(0.4, 0), src(0.6, 1)] };
  const partial = transfersFor({ sources: [candidate.sources[0]] }, 8);
  const plain = evaluateCandidate(candidate, ctx, {});
  const mixed = evaluateCandidate(candidate, ctx, { sourceTransfers: partial });
  assert.deepEqual(mixed.transfer.rspCurve, plain.transfer.rspCurve);
});

test("a store without a calculating pool is inert", async () => {
  const store = createSourceTransferStore({ evaluate: async () => null });
  assert.equal(store.enabled, false);
  await store.ensure([{ sources: [src(0.4, 0)] }], 8);
  assert.equal(store.forCandidate({ sources: [src(0.4, 0)] }, 8), undefined);
});

test("a search that reuses source transfers finds the identical recommendation with far fewer calculations", async () => {
  const calls = { sources: [], instances: 0 };
  const makePool = (withSources) => ({
    evaluate: async (c, o) => { calls.instances += c.sources.length; return evaluateCandidate(c, ctx, o); },
    ...(withSources ? { computeSource: async (s, o) => { calls.sources.push(`${o.pointsPerOctave}|${s.xNorm}|${s.yNorm}`); return computeStage1SourceTransfer(s, ctx, o.pointsPerOctave); } } : {}),
  });
  const plain = await runStage1SearchForQuantity({ ...base, quantity: 2, generationId: null, pool: makePool(false) });
  const reused = await runStage1SearchForQuantity({ ...base, quantity: 2, generationId: null, pool: makePool(true) });

  assert.equal(reused.recommendationId, plain.recommendationId);
  assert.equal(reused.recommendationStatus, plain.recommendationStatus);
  assert.deepEqual(reused.finalists.map((f) => f.id), plain.finalists.map((f) => f.id));
  assert.deepEqual(reused.finalists.map((f) => f.screening), plain.finalists.map((f) => f.screening));
  assert.deepEqual(reused.finalists.map((f) => f.qualification), plain.finalists.map((f) => f.qualification));
  assert.equal(reused.candidateCount, plain.candidateCount, "no candidate is dropped");

  // Each distinct position is calculated once per resolution, and both resolutions are used.
  assert.equal(new Set(calls.sources).size, calls.sources.length);
  const resolutions = new Set(calls.sources.map((k) => k.split("|")[0]));
  assert.deepEqual([...resolutions].sort(), ["32", "8"]);
  // Every evaluated candidate source was a calculation before; now only distinct ones are.
  const instancesPerRun = calls.instances / 2;
  assert.ok(calls.sources.length < 0.75 * instancesPerRun, `${calls.sources.length} calculations for ${instancesPerRun} source instances`);
});