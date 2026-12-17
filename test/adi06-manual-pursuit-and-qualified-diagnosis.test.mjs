// ADI-06: manual-pursuit instructions for Calculated improvements, and qualified
// (never definitive) modal wording. Presentation only.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  buildCalculatedImprovementPursuit,
  PURSUIT_TUNING_LIMITATION,
  PURSUIT_NO_MOVEMENT_LIMITATION,
} from "@/components/room/bass/optimiserPlan/calculatedImprovementPursuit";
import { buildOptimiserRoomGuidance } from "@/components/room/bass/optimiserPlan/optimiserRoomGuidance";
import { buildStage1RoomGuidance } from "@/components/room/bass/bda/stage1RoomGuidance";
import { markAcousticRanking } from "@/components/room/bass/bda/stage1RecommendationVerdict";
import { resolveAbsorptionAdvice } from "@/components/room/bass/optimiserPlan/absorptionAdviceAuthority";

test("pursuit steps are candidate-specific and state what the application cannot do", () => {
  const placement = buildCalculatedImprovementPursuit({ kindLabel: "Subwoofer placement", change: "Front-left sub moved 0.4 m towards the centre", tuningChanges: [] });
  assert.match(placement[0], /Move the subwoofer position in the System Designer room plan: Front-left sub moved 0.4 m towards the centre\./);
  assert.ok(placement.some((s) => /ADI then assesses the design as changed/i.test(s)));
  assert.ok(!placement.some((s) => /run ADI again/i.test(s)), "no manual re-run instruction");

  const seating = buildCalculatedImprovementPursuit({ kindLabel: "Seating position", change: "Row 2 moved 0.3 m forward", tuningChanges: [] });
  assert.match(seating[0], /Move the seat position/);

  const tuning = buildCalculatedImprovementPursuit({ kindLabel: "Electronic tuning", change: null, tuningChanges: ["sub-2: delay +1.5 ms, gain -1.0 dB, polarity inverted"] });
  assert.equal(tuning[0], "Set sub-2 to delay +1.5 ms, gain -1.0 dB, polarity inverted.");
  assert.ok(tuning.includes(PURSUIT_TUNING_LIMITATION));

  const combined = buildCalculatedImprovementPursuit({ kindLabel: "Combined change", change: "Seats moved 0.2 m", tuningChanges: ["sub-1: gain +1.0 dB"] });
  assert.match(combined[0], /Move the position/);
  assert.match(combined[1], /Set sub-1 to gain \+1\.0 dB\./);

  const unrecorded = buildCalculatedImprovementPursuit({ kindLabel: "Subwoofer placement", change: null, tuningChanges: [] });
  assert.equal(unrecorded[0], PURSUIT_NO_MOVEMENT_LIMITATION);
  assert.ok(!unrecorded.some((s) => /Make every listed change/.test(s)));
});

test("the options UI shows the pursuit steps and still has no Apply control", () => {
  const ui = readFileSync(new URL("../src/components/room/bass/optimiserPlan/CalculatedImprovementOptions.jsx", import.meta.url), "utf8");
  assert.match(ui, /buildCalculatedImprovementPursuit/);
  assert.match(ui, /To pursue it manually/);
  assert.doesNotMatch(ui, /onApply|<button|Button|apply\(/i);
});

test("modal behaviour is suggested, never diagnosed, in the guidance copy", () => {
  const evidence = {
    outcome: "no_useful_improvement", calculatedImprovementOptions: [], families: [],
    baselineSeats: [
      { seatId: "a", isPrimary: true, deviationDb: 9, worstFrequencyHz: 58 },
      { seatId: "b", isPrimary: true, deviationDb: 8, worstFrequencyHz: 61 },
    ],
  };
  assert.match(buildOptimiserRoomGuidance(evidence)[0], /may indicate a room-mode effect\. This is a suggestion .* not a confirmed diagnosis/);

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
  assert.match(buildStage1RoomGuidance(options)[1], /may indicate a room-mode effect.*not a confirmed diagnosis/);

  const advice = resolveAbsorptionAdvice({ p20Level: 1, seats: [{ worstFrequencyHz: 69 }, { worstFrequencyHz: 70 }] });
  assert.match(advice.reason, /^Possible modal issue around/);
  assert.match(advice.headline, /may be modal behaviour \(not a confirmed diagnosis\)/);
});

test("no definitive modal diagnosis remains in the copy sources", () => {
  for (const file of ["optimiserPlan/absorptionAdviceAuthority.js", "optimiserPlan/optimiserRoomGuidance.js", "improveBassV2/improveBassV2Treatment.js", "bda/stage1RoomGuidance.js"]) {
    const src = readFileSync(new URL(`../src/components/room/bass/${file}`, import.meta.url), "utf8");
    assert.doesNotMatch(src, /Persistent modal issue|points to a room-mode|longitudinal-mode feature|lateral-mode feature|vertical-mode feature|Hz modal feature/);
  }
});