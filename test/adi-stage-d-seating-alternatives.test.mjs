// ADI Stage D: calculated seating alternatives kept beside the recommendation.
// Presentation over the existing seating search and safety authorities: no
// threshold, calculation, seating position or saved design is touched.
import test from "node:test";
import assert from "node:assert/strict";
import { selectConfirmedRecommendations } from "@/components/room/bass/improveBassV2/confirmedRecommendationSelection";
import { describeSeatingAlternative } from "@/components/room/bass/improveBassV2/seatingAlternatives";
import { shouldShowSeatingAlternatives } from "@/components/room/bass/optimiserPlan/coordinatedPhysicalAlternativePresentation";
import { seatingMovementText, seatingBenefitLines, seatingRemainingText } from "@/components/room/bass/optimiserPlan/seatingAlternativeCopy";
import { STAGE2_CANONICAL_VERSION } from "@/components/room/bass/stage2/stage2Constants";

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
const seating = (offsetMm, seats, extra = {}) => full(`seating:${offsetMm}`, "seating", seats, 3.2,
  { seatingOffsetMm: offsetMm, configurationKey: `k${offsetMm}`, ...extra });

test("a safe, better seating movement is kept as an information-only alternative with its evidence", () => {
  const current = full("current", "current", seatsOf(4, 9));
  const selection = selectConfirmedRecommendations([seating(-100, seatsOf(4, 8.2))], snap, current);
  assert.equal(selection.seatingAlternatives.length, 1);
  const alt = selection.seatingAlternatives[0];
  assert.equal(alt.offsetMm, -100);
  assert.equal(alt.direction, "toward screen");
  assert.equal(alt.p14.beforeDb, 117);
  assert.equal(alt.p18.after.hz, 20);
  assert.ok(alt.improvement.p20Db > 0.7);
  assert.equal(alt.canApply, undefined);
});

test("an unsafe (worse Primary seat) or non-improving seating movement is never offered", () => {
  const current = full("current", "current", seatsOf(4, 9));
  const worsePrimary = seating(100, seatsOf(5.5, 8));
  const same = seating(200, seatsOf(4, 9));
  assert.equal(selectConfirmedRecommendations([worsePrimary, same], snap, current).seatingAlternatives.length, 0);
});

test("the seating alternative is independent of the winner and never repeats it", () => {
  const current = full("current", "current", seatsOf(4, 9));
  const small = seating(-100, seatsOf(4, 8.2));
  const selection = selectConfirmedRecommendations([small], snap, current);
  const winnerId = selection.winner?.candidateId || null;
  assert.ok(selection.seatingAlternatives.every((a) => a.candidateId !== winnerId));
});

test("an unmoved or non-seating candidate yields no alternative", () => {
  const current = full("current", "current", seatsOf(4, 9));
  assert.equal(describeSeatingAlternative(current, seating(0, seatsOf(4, 8)), "below-materiality"), null);
  const calibration = full("cal-1", "calibration", seatsOf(4, 8), 3.2, { configurationKey: "kc" });
  assert.equal(selectConfirmedRecommendations([calibration], snap, current).seatingAlternatives.length, 0);
});

test("movement follows the project's unit and the wording never claims cost or unsimulated benefit", () => {
  const current = full("current", "current", seatsOf(4, 9));
  const alt = describeSeatingAlternative(current, seating(-100, seatsOf(4, 8.2)), "below-materiality");
  assert.match(seatingMovementText(alt, "mm"), /100 mm toward the screen/);
  assert.match(seatingMovementText(alt, "cm"), /10 cm toward the screen/);
  assert.match(seatingMovementText(alt, "m"), /0\.10 m toward the screen/);
  const text = [...seatingBenefitLines(alt), seatingRemainingText(alt)].join(" ");
  assert.doesNotMatch(text, /cheap|cost|price|Dirac|Trinnov/i);
});

test("alternatives are shown only for a current plan", () => {
  const seatingAlternatives = [{ candidateId: "seating:-100" }];
  assert.equal(shouldShowSeatingAlternatives({ status: "current", seatingAlternatives }), true);
  assert.equal(shouldShowSeatingAlternatives({ status: "stale", seatingAlternatives }), false);
  assert.equal(shouldShowSeatingAlternatives({ status: "current", seatingAlternatives: [] }), false);
  assert.equal(shouldShowSeatingAlternatives(null), false);
});