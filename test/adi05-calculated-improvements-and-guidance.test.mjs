// ADI-05: Calculated improvement options and room-specific guidance.
// Presentation policy over existing candidate results: no threshold, calculation
// or Apply path is touched, and subwoofer quantity never orders or labels.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  assessCalculatedImprovement,
  orderCalculatedImprovements,
  MAX_CALCULATED_IMPROVEMENT_OPTIONS,
} from "@/components/room/bass/improveBassV2/calculatedImprovementOptions";
import { selectConfirmedRecommendations } from "@/components/room/bass/improveBassV2/confirmedRecommendationSelection";
import { buildOptimiserRunEvidence } from "@/components/room/bass/optimiserPlan/buildOptimiserRunEvidence";
import { buildOptimiserRoomGuidance } from "@/components/room/bass/optimiserPlan/optimiserRoomGuidance";
import { buildStage1RoomGuidance } from "@/components/room/bass/bda/stage1RoomGuidance";
import { markAcousticRanking } from "@/components/room/bass/bda/stage1RecommendationVerdict";
import { STAGE2_CANONICAL_VERSION } from "@/components/room/bass/stage2/stage2Constants";

const seat = (seatId, db, level, isPrimary = false, hz = 60) => ({
  seatId, isPrimary, level, variationDbRaw: db, worstFrequencyHz: hz,
});
const result = (over = {}) => ({
  candidateId: "c1", candidateKind: "calibration", requestedP14Pass: true,
  achievedP19VariationDb: 4, achievedP19Level: 2,
  achievedP20VariationDb: 10, achievedP20Level: 1,
  perSeatP19: [seat("a", 4, 2, true)],
  perSeatP20: [seat("a", 4, 2, true), seat("b", 10, 1, false, 62)],
  ...over,
});
const baseline = result({ candidateId: "current", candidateKind: "current" });

test("a safe, better candidate that changes no RP22 level is a Calculated improvement, never recommended or applicable", () => {
  const better = result({ achievedP20VariationDb: 8.6, perSeatP20: [seat("a", 4, 2, true), seat("b", 8.6, 1, false, 62)] });
  const option = assessCalculatedImprovement(baseline, better);
  assert.ok(option);
  assert.equal(option.recommended, false);
  assert.equal(option.canApply, false);
  assert.ok(option.improvement.p20Db > 1.3);
  assert.equal(option.qualification.met, false);
  assert.equal(option.qualification.seatsBeyondLimit[0].seatId, "b");
});

test("a sub-1 dB gain at full precision is still reported (rounding does not hide it)", () => {
  const tiny = result({ achievedP20VariationDb: 9.6, perSeatP20: [seat("a", 4, 2, true), seat("b", 9.6, 1, false, 62)] });
  assert.ok(assessCalculatedImprovement(baseline, tiny));
});

test("safety is not relaxed: a worse seat, a new failing seat, a dropped level or no gain yields no option", () => {
  const seatWorse = result({ achievedP20VariationDb: 9, perSeatP20: [seat("a", 6, 2, true), seat("b", 9, 1, false, 62)] });
  assert.equal(assessCalculatedImprovement(baseline, seatWorse), null);
  const newFail = result({ achievedP20VariationDb: 9, perSeatP20: [seat("a", 4, 0, true), seat("b", 9, 1, false, 62)] });
  assert.equal(assessCalculatedImprovement(baseline, newFail), null);
  const levelDrop = result({ achievedP19Level: 1, achievedP20VariationDb: 9 });
  assert.equal(assessCalculatedImprovement(baseline, levelDrop), null);
  assert.equal(assessCalculatedImprovement(baseline, result()), null);
  assert.equal(assessCalculatedImprovement(null, result()), null);
});

test("options are ordered acoustically, capped, and never by quantity or kind", () => {
  const opt = (id, p20, p19, kind) => ({ candidateId: id, kindLabel: kind, improvement: { p20Db: p20, p19Db: p19 } });
  const ordered = orderCalculatedImprovements([
    opt("a", 1, 0, "Electronic tuning"), opt("b", 3, 0, "Subwoofer placement"),
    opt("c", 3, 2, "Physical change"), opt("d", 0.5, 0, "Seating position"),
  ]);
  assert.deepEqual(ordered.map((o) => o.candidateId), ["c", "b", "a"]);
  assert.equal(ordered.length, MAX_CALCULATED_IMPROVEMENT_OPTIONS);
});

test("the options UI has no Apply control and the recommendation tiers have no winner tier", () => {
  const ui = readFileSync(new URL("../src/components/room/bass/optimiserPlan/CalculatedImprovementOptions.jsx", import.meta.url), "utf8");
  assert.doesNotMatch(ui, /onApply|<button|Button|apply\(/i);
  const status = readFileSync(new URL("../src/components/room/bass/bda/Stage1RecommendationStatus.jsx", import.meta.url), "utf8");
  assert.doesNotMatch(status, /best_performing|Best Performing/);
  const verdict = readFileSync(new URL("../src/components/room/bass/bda/stage1RecommendationVerdict.js", import.meta.url), "utf8");
  assert.doesNotMatch(verdict, /best_performing/);
});

test("optimiser guidance is room-specific, concise and free of quantity or price advice", () => {
  const evidence = {
    outcome: "no_useful_improvement",
    baselineSeats: [
      { seatId: "R1S1", isPrimary: true, deviationDb: 9.2, worstFrequencyHz: 58 },
      { seatId: "R1S2", isPrimary: true, deviationDb: 7.4, worstFrequencyHz: 61 },
      { seatId: "R2S1", isPrimary: false, deviationDb: 3, worstFrequencyHz: 90 },
    ],
    calculatedImprovementOptions: [],
    families: [{ family: "placement", tested: true }],
  };
  const lines = buildOptimiserRoomGuidance(evidence);
  assert.equal(lines.length, 3);
  assert.match(lines[0], /Primary seats R1S1, R1S2 remain beyond ±6 dB/);
  assert.match(lines[0], /around 58 Hz/);
  assert.match(lines[1], /placement were searched without finding a safe gain/);
  assert.doesNotMatch(lines.join(" "), /cheaper|cost|price|budget|fewer|more subwoofers|add a sub/i);
});

test("with a calculated improvement, guidance states what would remain and that electronic tuning is exhausted", () => {
  const option = { physical: false, qualification: { seatsBeyondLimit: [{ seatId: "b", isPrimary: false, afterHz: 62 }] } };
  const lines = buildOptimiserRoomGuidance({ outcome: "no_useful_improvement", calculatedImprovementOptions: [option], baselineSeats: [] });
  assert.match(lines[0], /seat b would remain beyond ±6 dB/);
  assert.match(lines[1], /Electronic tuning has improved this as far as it safely can/);
});

test("no guidance when the run is incomplete, has a plan, or no seat is limited", () => {
  assert.deepEqual(buildOptimiserRoomGuidance(null), []);
  assert.deepEqual(buildOptimiserRoomGuidance({ actionablePlanProduced: true }), []);
  assert.deepEqual(buildOptimiserRoomGuidance({ outcome: "evaluation_incomplete", baselineSeats: [{ seatId: "a", deviationDb: 9 }] }), []);
  assert.deepEqual(buildOptimiserRoomGuidance({ outcome: "no_useful_improvement", baselineSeats: [{ seatId: "a", deviationDb: 3 }] }), []);
});

test("Stage 1 guidance appears only with a Best Available card and states the limiting seat group and frequency", () => {
  const failing = {
    p19: { deviationDb: 2, hz: 60 },
    p20: { primary: { worstDb: 7.2, worstHz: 58 }, secondary: { worstDb: 9, worstHz: 61 } },
    limit: 6,
    failures: [
      { parameter: "P20", group: "primary", valueDb: 7.2, hz: 58 },
      { parameter: "P20", group: "secondary", valueDb: 9, hz: 61 },
    ],
  };
  const options = markAcousticRanking([{ quantity: 2, ready: true, recommendation: { status: "not_recommended", evidence: failing, reasons: [] } }]);
  const lines = buildStage1RoomGuidance(options);
  assert.match(lines[0], /a Primary seat \(±7 dB at 58 Hz\), a Secondary seat \(±9 dB at 61 Hz\)/);
  assert.match(lines[1], /around 58 Hz.*room-mode/);
  assert.doesNotMatch(lines.join(" "), /fewer|more subwoofers|cost|price/i);
  const qualifying = markAcousticRanking([{ quantity: 2, ready: true, recommendation: { status: "recommended", evidence: failing, reasons: [] } }]);
  assert.deepEqual(buildStage1RoomGuidance(qualifying), []);
});

// --- integration with the real selection (no thresholds touched) -----------

const p20Level = (raw) => { const w = Math.floor(Math.abs(raw)); return w <= 2 ? "L4" : w <= 3 ? "L3" : w <= 4 ? "L2" : "L1"; };
const p19Level = (raw) => { const w = Math.floor(Math.abs(raw)); return w <= 2 ? "L4" : w <= 3 ? "L3" : w <= 4 ? "L2" : w <= 5 ? "L1" : "FAIL"; };
function full(candidateId, kind, seats, p19 = 3.2, extra = {}) {
  const worst = Math.max(...seats.map((s) => s.db));
  return {
    candidateId, candidateKind: kind, inputIdentity: "fp", timingVersion: STAGE2_CANONICAL_VERSION, requestedP14Pass: true,
    p14NotAchievedReason: null, p14AchievedDb: 117, p14AchievedLevel: 2, p14TargetDb: 117, operatingOutputDb: 117,
    achievedP18Hz: 20, p18AchievedLevel: 3, assessmentStartHz: 20, assessmentEndHz: 200, transitionHz: 80,
    canonicalAuthorityReceipt: { selectedCandidateId: candidateId, postEqCurveSignature: "sig" },
    physicalValidation: { passed: true },
    appliedTuning: [{ sourceId: "sub-1", delayMs: 0, gainDb: 0, polarity: 1 }, { sourceId: "sub-2", delayMs: 0, gainDb: 0, polarity: 1 }],
    achievedP19VariationDb: p19, achievedP19Level: p19Level(p19),
    achievedP20VariationDb: worst, achievedP20Level: p20Level(worst),
    perSeatP20: seats.map((s) => ({ seatId: s.id, isPrimary: s.primary, variationDbRaw: s.db, level: p20Level(s.db), worstFrequencyHz: 60 })),
    ...extra,
  };
}
const seatsOf = (a, b) => [{ id: "s1", primary: true, db: a }, { id: "s2", primary: false, db: b }];
const snap = { effectiveConfiguration: null, evaluationIncomplete: false, validationContext: { seats: [{ id: "s1", isPrimary: true }, { id: "s2", isPrimary: false }] } };

test("selection: a safe, better, non-qualifying candidate surfaces as a Calculated improvement and no winner", () => {
  const current = full("current", "current", seatsOf(4, 9));
  const small = full("cal-1", "calibration", seatsOf(4, 8.4), 3.2, { configurationKey: "k1" });
  const selection = selectConfirmedRecommendations([small], snap, current);
  assert.equal(selection.winner, null);
  assert.equal(selection.terminalOutcome, "below-materiality");
  assert.equal(selection.calculatedImprovements.length, 1);
  assert.equal(selection.calculatedImprovements[0].recommended, false);
  assert.match(selection.message, /Calculated improvement options are available\. None is recommended for application\./);
});

test("selection: an unsafe or non-improving candidate yields no option", () => {
  const current = full("current", "current", seatsOf(4, 9));
  const worse = full("cal-2", "calibration", seatsOf(5.5, 8.9), 3.2, { configurationKey: "k2" });
  assert.equal(selectConfirmedRecommendations([worse], snap, current).calculatedImprovements.length, 0);
  const same = full("cal-3", "calibration", seatsOf(4, 9), 3.2, { configurationKey: "k3" });
  assert.equal(selectConfirmedRecommendations([same], snap, current).calculatedImprovements.length, 0);
});

test("run evidence carries the options and the baseline seats without changing the outcome", () => {
  const current = full("current", "current", seatsOf(4, 9));
  const small = full("cal-1", "calibration", seatsOf(4, 8.4), 3.2, { configurationKey: "k1" });
  const selection = selectConfirmedRecommendations([small], snap, current);
  const evidence = buildOptimiserRunEvidence({ selection, diagnostics: null, identity: {} });
  const run = evidence.run;
  assert.equal(run.actionablePlanProduced, false);
  assert.equal(run.calculatedImprovementOptions.length, 1);
  assert.equal(run.baselineSeats.length, 2);
  assert.equal(run.baselineSeats[1].seatId, "s2");
  // The same evidence drives the guidance the panel shows.
  assert.match(buildOptimiserRoomGuidance(run)[0], /seat s2 would remain/);
});