// The commissioned (Primary-led) selection as the dealer-facing recommendation.
// It chooses which finalist the card presents; the card still reads that
// finalist's own keyed Stage 1 evidence. No Stage 1 state is mutated.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { buildFrequencyAxis } from "@/bass/core/rewCorePrimitives";
import { STAGE1_REFINEMENT_POINTS_PER_OCTAVE as PPO } from "@/components/room/bass/stage1/stage1Constants";
import { finalistKey } from "@/components/room/bass/stage1/stage1FinalistEvidence";
import { buildStage1Recommendations } from "@/components/room/bass/bda/stage1RecommendationSelection";
import { applyCommissionedSelection, COMMISSIONED_ADOPTION as A } from "@/components/room/bass/primaryLed/commissionedAuthority";
import { PRIMARY_LED_STATUS } from "@/components/room/bass/primaryLed/primaryLedStore";
import { OUTCOME } from "@/components/room/bass/primaryLed/primaryLedConstants";
import { ADI_EVIDENCE_METHOD_VERSION } from "@/components/room/bass/stage1/stage1EvidenceMethod";
import { QUALIFICATION_CRITERIA_VERSION } from "@/components/room/bass/stage1/stage1AcousticQualification";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const FP = "fp1|x";
const GRID = buildFrequencyAxis(15, 200, PPO).filter((hz) => hz >= 20 && hz <= 80);
const SEATS = [{ id: "s1", x: 1, y: 2, priority: "primary" }];
const ROOM = { widthM: 4, lengthM: 6, heightM: 2.5 };
const curve = () => GRID.map((frequency) => ({ frequency, spl: 90 }));

function finalist(id, xs, status = "qualifies") {
  const sources = xs.map((xNorm) => ({ xNorm, yNorm: 0 }));
  const key = finalistKey({ id, sources }, sources.length, FP);
  return {
    id, familyId: "front-pair", sources,
    responseEvidence: { key, ppo: PPO, frequencies: GRID, rspCurve: curve(), seatCurves: [{ originalSeatId: "s1", responseData: curve() }] },
    screening: {
      key, sourceCount: sources.length, rspAvailable: true, deepestRspDepression: { depthDb: 1, centreHz: 50 },
      deepestPrimaryDepression: { depthDb: 1, centreHz: 50 }, primarySeatCount: 1, secondarySeatCount: 0,
      primarySevereProblemCount: 0, primarySeatsWithSevereBroadNulls: 0, worstPrimarySpatialVariation: 1,
      primaryResponseSmoothness: 1, primaryRspCoherence: 1, secondarySpatialConsistency: 1, efficiencyIndicator: 1,
    },
    qualification: {
      version: QUALIFICATION_CRITERIA_VERSION, methodVersion: ADI_EVIDENCE_METHOD_VERSION, key, status, worstDeviationDb: 4, failures: [],
      p19: { deviationDb: 2 }, p20: { primary: { worstDb: 3 }, secondary: null }, curves: null,
    },
  };
}

const stage1 = (recommendationId, finalists, searchStatus = "recommended") => ({
  status: "complete", fingerprint: FP,
  two_sub_result: { recommendationId, recommendationStatus: searchStatus, finalists, quantity: 2 },
});
const commissioned = (selectedId, over = {}) => ({
  status: PRIMARY_LED_STATUS.COMPLETE, identity: "id",
  result: { quantity: 2, stage1Fingerprint: FP, outcome: OUTCOME.PASSING, selected: { layoutId: selectedId }, ...over },
});

const incumbent = finalist("inc", [0.3, 0.7]);
const better = finalist("pl", [0.35, 0.65]);

test("a complete, current commissioned selection becomes the dealer-facing option for its quantity", () => {
  const state = stage1("inc", [incumbent, better]);
  const { state: next, adoption } = applyCommissionedSelection(state, commissioned("pl"), SEATS);
  assert.equal(adoption.status, A.ADOPTED);
  const options = buildStage1Recommendations(next, { roomDims: ROOM, seatingPositions: SEATS });
  const two = options[1];
  assert.equal(two.finalistId, "pl");
  assert.equal(two.ready, true, "the card reads the adopted finalist's own verified evidence");
  assert.equal(two.evidenceKey, better.responseEvidence.key);
  assert.deepEqual(two.coordinates.map((c) => c.x), [1.4, 2.6]);
  assert.equal(two.recommendation.status, "recommended");
  assert.equal(state.two_sub_result.recommendationId, "inc", "the Stage 1 state itself is not mutated");
});

test("agreement with the saved recommendation changes nothing", () => {
  const state = stage1("pl", [incumbent, better]);
  const { state: next, adoption } = applyCommissionedSelection(state, commissioned("pl"), SEATS);
  assert.equal(adoption.status, A.AGREES);
  assert.equal(next, state);
});

test("a verdict that is not complete or not for this Stage 1 run is never consumed", () => {
  const state = stage1("inc", [incumbent, better]);
  for (const primaryLed of [
    { status: PRIMARY_LED_STATUS.RUNNING },
    { status: PRIMARY_LED_STATUS.WAITING, reason: "design-changed" },
    commissioned("pl", { stage1Fingerprint: "other|x" }),
    commissioned("pl", { outcome: OUTCOME.UNAVAILABLE, selected: null }),
  ]) {
    const { state: next, adoption } = applyCommissionedSelection(state, primaryLed, SEATS);
    assert.equal(adoption.status, A.NONE);
    assert.equal(next, state);
  }
});

test("an arrangement without verified retained evidence is not presented", () => {
  const state = stage1("inc", [incumbent]);
  const missing = applyCommissionedSelection(state, commissioned("pl"), SEATS);
  assert.equal(missing.adoption.reason, "no-retained-evidence");
  assert.equal(missing.state, state);
  const broken = { ...better, responseEvidence: { ...better.responseEvidence, key: "stale" } };
  const unverified = applyCommissionedSelection(stage1("inc", [incumbent, broken]), commissioned("pl"), SEATS);
  assert.equal(unverified.adoption.reason, "evidence-unverified");
});

test("a failing arrangement never replaces one that qualifies", () => {
  const failing = finalist("pl", [0.35, 0.65], "does_not_qualify");
  const state = stage1("inc", [incumbent, failing]);
  const { state: next, adoption } = applyCommissionedSelection(state, commissioned("pl"), SEATS);
  assert.equal(adoption.status, A.NOT_ADOPTED);
  assert.equal(adoption.reason, "would-replace-qualifying");
  assert.equal(next, state);
});

test("only the quantity the commissioned run assessed is affected", () => {
  const state = { ...stage1("inc", [incumbent, better]), one_sub_result: { recommendationId: null, finalists: [], quantity: 1 } };
  const { state: next } = applyCommissionedSelection(state, commissioned("pl"), SEATS);
  assert.equal(next.one_sub_result, state.one_sub_result);
});

test("the dealer-facing hook consumes it, and nothing is persisted or graded by it", () => {
  const hook = fs.readFileSync(path.join(root, "src/components/room/bass/bda/useEvaluatedPlacementRecommendations.js"), "utf8");
  assert.match(hook, /applyCommissionedSelection\(stage1State, commissioned, seatingPositions\)/);
  const authority = fs.readFileSync(path.join(root, "src/components/room/bass/primaryLed/commissionedAuthority.js"), "utf8");
  assert.ok(!/base44\.|localStorage|persist|updateStage1|setStage1/i.test(authority.replace(/\/\/.*$/gm, "")), "read-only: no storage or store writes");
});
test("a legacy finalist cannot supply a current commissioned card", () => {
  const legacy = structuredClone(better);
  delete legacy.qualification.methodVersion;
  const options = buildStage1Recommendations(stage1("pl", [legacy]), { roomDims: ROOM, seatingPositions: SEATS });
  assert.equal(options[1].ready, false);
});
