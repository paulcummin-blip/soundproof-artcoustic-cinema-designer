// Methodology versioning of saved Stage 1 recommendations (ADI M-005 follow-up).
//
// A recommendation saved before Primary response quality existed is valid engineering
// evidence for its own design. It must be recognised as produced by an earlier method,
// refreshed automatically when the design is opened, and the refresh must keep the
// recommendation, its identity and its other evidence. A recommendation already on the
// current method must not be refreshed at all.
//
// Reference design: "test 12/12" (fingerprint stage1:v1:99482e238357fd85).
// Run: node --import ./test/_alias-register.mjs --test test/stage1-evidence-method-refresh.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { prepareStage1Context, evaluateCandidate } from "@/components/room/bass/stage1/stage1CandidateEvaluation";
import { STAGE1_REFINEMENT_POINTS_PER_OCTAVE } from "@/components/room/bass/stage1/stage1Constants";
import { DEFAULT_BEST_SUB_LAYOUT_PHYSICS } from "@/components/room/bass/best-layout/bestSubLayoutPhysicsSnapshot";
import { ADI_EVIDENCE_METHOD_VERSION, finalistMethodCurrent } from "@/components/room/bass/stage1/stage1EvidenceMethod";
import { qualifyStage1Response } from "@/components/room/bass/stage1/stage1AcousticQualification";
import { verifiedFinalist } from "@/components/room/bass/stage1/stage1FinalistEvidence";
import { buildStage1Recommendations } from "@/components/room/bass/bda/stage1RecommendationSelection";
import { refineMissingResponse, replaceRecommendation, resultField } from "@/components/room/bass/bda/repairStage1Recommendation";
import { resolveSimplerLayoutPreference } from "@/components/room/bass/bda/stage1SimplerLayoutPreference";

const room = { widthM: 4.5, lengthM: 6, heightM: 2.4 };
const y = 2.6499616583000143;
const seat = (n, x, priority) => ({ id: `seat-r1-c${n}`, x, y, z: 1.2, rowNumber: 1, positionSource: "user", platformHeightM: 0, priority });
const seats = [seat(1, 1.65, "secondary"), seat(2, 2.25, "primary"), seat(3, 2.85, "secondary")];
const rsp = { x: 2.25, y: 2.648, z: 1.2 };
const ctx = prepareStage1Context({ roomDims: room, rspPosition: rsp, seatingPositions: seats, physicsOptions: DEFAULT_BEST_SUB_LAYOUT_PHYSICS });
const context = { roomDims: room, rspPosition: rsp, seatingPositions: seats };
const src = (xNorm, yNorm) => ({ xNorm, yNorm });
const arrangements = [
  { id: "ONE_FRONT_MID:0.5_0", familyId: "ONE_FRONT_MID", sources: [src(0.5, 0)] },
  { id: "TWO_SYMMETRIC_BOUNDARY_CUSTOM:0.4_0|0.6_1", familyId: "TWO_SYMMETRIC_BOUNDARY_CUSTOM", sources: [src(0.4, 0), src(0.6, 1)] },
  { id: "RP22_C:0.33_0|0.67_0|0.33_1|0.67_1", familyId: "RP22_C", sources: [src(0.33, 0), src(0.67, 0), src(0.33, 1), src(0.67, 1)] },
];
const evaluate = (candidate, options) => evaluateCandidate(candidate, ctx, options);
const refined = arrangements.map((a) => evaluate(a, { pointsPerOctave: STAGE1_REFINEMENT_POINTS_PER_OCTAVE, returnResponseEvidence: true, electronic: true }));

// What a saved discovery holds for a finalist: no runtime transfer.
const saved = (f) => { const { transfer, ...rest } = f; return JSON.parse(JSON.stringify(rest)); };
// What the same finalist looked like before Primary response quality existed.
const legacy = (f) => {
  const copy = saved(f);
  delete copy.qualification.methodVersion;
  delete copy.qualification.responseQuality;
  return copy;
};
const stateOf = (finalists) => ({
  status: "complete",
  fingerprint: ctx.fingerprint,
  one_sub_result: { quantity: 1, finalists: [finalists[0]], recommendationId: finalists[0].id, recommendationFinalist: finalists[0] },
  two_sub_result: { quantity: 2, finalists: [finalists[1]], recommendationId: finalists[1].id, recommendationFinalist: finalists[1] },
  four_sub_result: { quantity: 4, finalists: [finalists[2]], recommendationId: finalists[2].id, recommendationFinalist: finalists[2] },
});

test("every assessment records the method that produced it", () => {
  for (const f of refined) assert.equal(f.qualification.methodVersion, ADI_EVIDENCE_METHOD_VERSION);
  const unable = qualifyStage1Response({ rspCurve: [], seatCurves: [], seatingPositions: seats, key: "k" });
  assert.equal(unable.methodVersion, ADI_EVIDENCE_METHOD_VERSION);
});

test("a recommendation saved before response quality is recognised as an earlier method", () => {
  assert.equal(finalistMethodCurrent(saved(refined[1])), true);
  assert.equal(finalistMethodCurrent(legacy(refined[1])), false);
  assert.equal(finalistMethodCurrent({ qualification: null }), false);
  assert.equal(finalistMethodCurrent(null), false);
});

test("current-method evidence is restored immediately: nothing is queued for refresh", () => {
  const options = buildStage1Recommendations(stateOf(refined.map(saved)), context);
  assert.deepEqual(options.map((o) => o.ready), [true, true, true]);
});

test("earlier-method evidence is queued for refresh, with the design and the rest of its evidence intact", () => {
  const finalists = refined.map(legacy);
  // Still valid engineering evidence for the design: only the method differs.
  finalists.forEach((f, i) => assert.equal(verifiedFinalist(f, arrangements[i].sources.length, ctx.fingerprint, seats), true));
  const options = buildStage1Recommendations(stateOf(finalists), context);
  assert.deepEqual(options.map((o) => o.ready), [false, false, false]);
  assert.deepEqual(options.map((o) => o.quantity), [1, 2, 4]);
  assert.deepEqual(options.map((o) => o.finalistId), arrangements.map((a) => a.id));
});

test("the refresh re-assesses only the recommended arrangement and the recommendation is unchanged", async () => {
  const finalists = refined.map(legacy);
  let state = stateOf(finalists);
  const before = buildStage1Recommendations(state, context);
  let evaluations = 0;
  const poolFactory = () => ({
    evaluate: async (c, o) => { evaluations += 1; return evaluate(c, o); },
    terminateAll() {},
  });
  const started = performance.now();
  for (const option of before) {
    const field = resultField[option.quantity];
    const evidence = await refineMissingResponse(state[field], option, context, null, poolFactory);
    state = { ...state, [field]: replaceRecommendation(state[field], option, evidence) };
  }
  const elapsedMs = performance.now() - started;
  assert.equal(evaluations, 3, "one re-assessment per quantity");
  console.log(`refresh of the three recommended arrangements: ${elapsedMs.toFixed(0)} ms`);

  const after = buildStage1Recommendations(state, context);
  assert.deepEqual(after.map((o) => o.ready), [true, true, true]);
  assert.deepEqual(after.map((o) => o.evidenceKey), before.map((o) => o.evidenceKey), "same recommendation, same identity");
  assert.deepEqual(after.map((o) => o.finalistId), before.map((o) => o.finalistId));
  assert.deepEqual(after.map((o) => o.coordinates), before.map((o) => o.coordinates));
  // The refreshed evidence is the full-precision evidence of the current method.
  after.forEach((o, i) => {
    const recommended = state[resultField[o.quantity]].recommendationFinalist;
    assert.equal(recommended.qualification.methodVersion, ADI_EVIDENCE_METHOD_VERSION);
    assert.equal(recommended.qualification.responseQuality.primary.worstDb, refined[i].qualification.responseQuality.primary.worstDb);
  });
  // And it now reaches the verdict: the second location earns its place for test 12/12.
  assert.equal(resolveSimplerLayoutPreference(after).preferredQuantity, 2);
});

test("a refresh that returns evidence from an earlier method is refused", async () => {
  const finalists = refined.map(legacy);
  const state = stateOf(finalists);
  const [option] = buildStage1Recommendations(state, context);
  const stale = { evaluate: async (c, o) => { const r = evaluate(c, o); delete r.qualification.methodVersion; return r; }, terminateAll() {} };
  await assert.rejects(() => refineMissingResponse(state.one_sub_result, option, context, null, () => stale));
});