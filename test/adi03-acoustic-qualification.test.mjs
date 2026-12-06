// ADI-03 acceptance. Two kinds of fixture, kept distinct:
//   NATURAL  - the real refined Stage 1 evaluation of a real room.
//   COMPOSED - synthetic response curves / candidate records built to exercise
//              exactly one policy rule. They prove the policy, not the acoustics.
import test from "node:test";
import assert from "node:assert/strict";
import { prepareStage1Context, evaluateCandidate } from "@/components/room/bass/stage1/stage1CandidateEvaluation";
import { DEFAULT_BEST_SUB_LAYOUT_PHYSICS as physicsOptions } from "@/components/room/bass/best-layout/bestSubLayoutPhysicsSnapshot";
import {
  qualifyStage1Response, selectQualifiedCandidate, selectPreferredQuantity,
  QUALIFICATION_STATUS as QS, RECOMMENDATION_STATUS as RS, PROVISIONAL_P20_LIMIT_DB,
  QUALIFICATION_CRITERIA_VERSION,
} from "@/components/room/bass/stage1/stage1AcousticQualification";
import { buildRecommendationVerdict } from "@/components/room/bass/bda/stage1RecommendationVerdict";

const grid = [];
for (let f = 15; f <= 200; f *= 2 ** (1 / 32)) grid.push(Number(f.toFixed(4)));
const curve = (fn) => grid.map((frequency) => ({ frequency, spl: fn(frequency) }));
const flat = (db = 80) => curve(() => db);
const notch = (db, centre, depth, widthOct = 0.4) => curve((f) => db - depth * Math.exp(-((Math.log2(f / centre) / widthOct) ** 2)));
const seats = (priorities) => priorities.map((priority, i) => ({ id: `s${i + 1}`, x: 1 + i, y: 3, z: 1.2, priority }));
const seatCurves = (list) => list.map((c, i) => ({ seatKey: `k${i}`, originalSeatId: `s${i + 1}`, responseData: c }));
const qualify = (rsp, seatList, seatPositions) =>
  qualifyStage1Response({ rspCurve: rsp, seatCurves: seatCurves(seatList), seatingPositions: seatPositions, key: "k" });

test("COMPOSED: a flat, consistent response qualifies on every group", () => {
  const q = qualify(flat(), [flat(), flat(), flat()], seats(["primary", "primary", "secondary"]));
  assert.equal(q.status, QS.QUALIFIES);
  assert.deepEqual(q.band, { startHz: 20, endHz: 120 });
  assert.equal(q.provisional, true);
});

test("COMPOSED: secondary seating far from the RSP does not qualify, with a specific reason", () => {
  const q = qualify(flat(), [flat(), flat(), notch(80, 50, 14)], seats(["primary", "primary", "secondary"]));
  assert.equal(q.status, QS.DOES_NOT_QUALIFY);
  const failure = q.failures.find((f) => f.parameter === "P20" && f.group === "secondary");
  assert.ok(failure, "secondary P20 failure expected");
  assert.match(failure.text, /Secondary seating/);
  assert.match(failure.text, /not an RP22 criterion/);
  assert.ok(failure.valueDb > PROVISIONAL_P20_LIMIT_DB);
});

test("COMPOSED: a Primary seat far from the RSP is attributed to the Primary group", () => {
  const q = qualify(flat(), [flat(), notch(80, 40, 14)], seats(["primary", "primary"]));
  assert.equal(q.status, QS.DOES_NOT_QUALIFY);
  assert.ok(q.failures.some((f) => f.parameter === "P20" && f.group === "primary"));
});

test("COMPOSED: a deep RSP null fails canonical P19 and a bounded shared correction cannot hide it", () => {
  const q = qualify(notch(80, 45, 28), [notch(80, 45, 28)], seats(["primary"]));
  assert.equal(q.status, QS.DOES_NOT_QUALIFY);
  const failure = q.failures.find((f) => f.parameter === "P19");
  assert.ok(failure && failure.basis === "rp22");
  assert.ok(q.p19.level < 1);
});

test("COMPOSED: a good Secondary result cannot compensate for a Primary failure", () => {
  const q = qualify(flat(), [notch(80, 40, 14), flat()], seats(["primary", "secondary"]));
  assert.equal(q.status, QS.DOES_NOT_QUALIFY);
  assert.ok(q.failures.every((f) => f.group !== "secondary"));
});

test("COMPOSED: missing or short evidence is Unable, never a pass", () => {
  assert.equal(qualify([], [], []).status, QS.UNABLE);
  const preview = flat().filter((p) => p.frequency >= 20 && p.frequency <= 80);
  assert.equal(qualify(preview, [preview], seats(["primary"])).status, QS.UNABLE, "20-80 Hz preview is not enough");
  assert.equal(qualify(flat(), [], seats(["primary"])).status, QS.UNABLE, "a seat without a response");
});

test("NATURAL: a real refined evaluation carries a 20-120 Hz qualification keyed to its evidence", () => {
  const ctx = {
    roomDims: { widthM: 4.5, lengthM: 6, heightM: 2.4 }, rspPosition: { x: 2.25, y: 3.6, z: 1.2 },
    seatingPositions: [
      { id: "s1", x: 1.6, y: 3.6, z: 1.2, priority: "primary" },
      { id: "s2", x: 2.9, y: 3.6, z: 1.2, priority: "secondary" },
    ], physicsOptions,
  };
  const prepared = prepareStage1Context(ctx);
  const candidate = { id: "nat-1", familyId: "RP22_C", sources: [{ xNorm: 0.5, yNorm: 0 }] };
  const result = evaluateCandidate(candidate, prepared, { pointsPerOctave: 32, returnResponseEvidence: true });
  const q = result.qualification;
  assert.equal(q.version, QUALIFICATION_CRITERIA_VERSION);
  assert.equal(q.key, result.responseEvidence.key);
  assert.deepEqual(q.band, { startHz: 20, endHz: 120 });
  assert.notEqual(q.status, QS.UNABLE, q.unableReason);
  assert.ok(Number.isFinite(q.p19.deviationDb) && q.p20.primary && q.p20.secondary);
  // The 20-80 Hz preview evidence is still what the graph shows.
  assert.ok(result.responseEvidence.frequencies.at(-1) <= 80.01);
});

const cand = (id, status, worst = 3, key = id, failures = []) => ({
  id, qualification: { version: QUALIFICATION_CRITERIA_VERSION, key, status, worstDeviationDb: worst, failures },
});

test("COMPOSED: a lower-ranked finalist qualifies after the highest-ranked fails", () => {
  const pick = selectQualifiedCandidate([cand("a", QS.DOES_NOT_QUALIFY), cand("b", QS.DOES_NOT_QUALIFY), cand("c", QS.QUALIFIES)], (c) => c.id);
  assert.equal(pick.status, RS.RECOMMENDED);
  assert.equal(pick.target.id, "c");
  assert.equal(pick.counts.notQualified, 2);
});

test("COMPOSED: no qualifying candidate is Not Recommended only when every assessment completed", () => {
  const none = selectQualifiedCandidate([cand("a", QS.DOES_NOT_QUALIFY), cand("b", QS.DOES_NOT_QUALIFY)], (c) => c.id);
  assert.equal(none.status, RS.NOT_RECOMMENDED);
  assert.equal(none.target, null);
  const incomplete = selectQualifiedCandidate([cand("a", QS.DOES_NOT_QUALIFY), cand("b", QS.UNABLE)], (c) => c.id);
  assert.equal(incomplete.status, RS.UNABLE);
  assert.equal(selectQualifiedCandidate([], (c) => c.id).status, RS.UNABLE);
});

test("COMPOSED: evidence keyed to a different finalist, or absent, is Unable", () => {
  assert.equal(selectQualifiedCandidate([cand("a", QS.QUALIFIES, 3, "other")], (c) => c.id).status, RS.UNABLE);
  assert.equal(selectQualifiedCandidate([{ id: "a" }], (c) => c.id).status, RS.UNABLE);
});

const entry = (quantity, status, worst) => ({ quantity, status, worstDeviationDb: worst });

test("COMPOSED: one subwoofer sufficient stays preferred over a marginally better four", () => {
  assert.equal(selectPreferredQuantity([entry(1, RS.RECOMMENDED, 4), entry(2, RS.RECOMMENDED, 3.5), entry(4, RS.RECOMMENDED, 3)]), 1);
});

test("COMPOSED: one insufficient, two sufficient", () => {
  assert.equal(selectPreferredQuantity([entry(1, RS.NOT_RECOMMENDED, 9), entry(2, RS.RECOMMENDED, 4), entry(4, RS.RECOMMENDED, 3.5)]), 2);
});

test("COMPOSED: four recommended when it gives a meaningful additional benefit", () => {
  assert.equal(selectPreferredQuantity([entry(1, RS.RECOMMENDED, 5.5), entry(2, RS.RECOMMENDED, 5), entry(4, RS.RECOMMENDED, 2)]), 4);
  assert.equal(selectPreferredQuantity([entry(1, RS.NOT_RECOMMENDED, 9), entry(2, RS.NOT_RECOMMENDED, 8), entry(4, RS.RECOMMENDED, 4)]), 4);
});

test("COMPOSED: no tested quantity qualifying recommends none", () => {
  assert.equal(selectPreferredQuantity([entry(1, RS.NOT_RECOMMENDED, 9), entry(2, RS.NOT_RECOMMENDED, 8), entry(4, RS.UNABLE, null)]), null);
});

test("Verdict: card status follows the search result and explains the failure", () => {
  const failing = cand("a", QS.DOES_NOT_QUALIFY, 9, "k", [{ text: "Excessive bass variation across Secondary seating." }]);
  const v = buildRecommendationVerdict({ recommendationStatus: RS.NOT_RECOMMENDED }, failing, "k", true);
  assert.equal(v.status, RS.NOT_RECOMMENDED);
  assert.deepEqual(v.reasons, ["Excessive bass variation across Secondary seating."]);
  assert.equal(buildRecommendationVerdict({}, { id: "x" }, "k", true).status, RS.UNABLE, "legacy cache has no evidence");
  assert.equal(buildRecommendationVerdict({ recommendationStatus: RS.RECOMMENDED }, cand("a", QS.QUALIFIES, 3, "k"), "k", false).status, RS.UNABLE);
  assert.equal(buildRecommendationVerdict({ recommendationStatus: RS.RECOMMENDED }, cand("a", QS.QUALIFIES, 3, "k"), "k", true).status, RS.RECOMMENDED);
});