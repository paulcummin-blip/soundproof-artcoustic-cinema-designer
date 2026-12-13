// Abfuser data within ADI's acoustic treatment advice (EP-14, ADI-L017, M-011).
//
// Run: node --import ./test/_alias-register.mjs --test test/adi-abfuser-treatment-advice.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { ROOMS } from "./fixtures/primaryLedBenchmark.mjs";
import { ABFUSER_PRODUCT } from "@/components/utils/adiAbfuserProduct";
import { calculateAbfuserRecommendation } from "@/components/utils/adiAbfuserRecommendation";
import {
  allocateIncludedByZone, abfuserSurfaceUplift, applyAbfuserUplift, buildAbfuserSuggestion,
  composeTreatmentAdvice, ABFUSER_BASS_CLARIFICATION, ABFUSER_LOWEST_PUBLISHED_BAND_HZ,
} from "@/components/room/bass/absorption/abfuserTreatmentAdvice";
import { buildAbsorptionPayload, absorptionAdviceKey } from "@/components/room/bass/absorption/useAbsorptionAdvice";
import { DEFAULT_BEST_SUB_LAYOUT_PHYSICS } from "@/components/room/bass/best-layout/bestSubLayoutPhysicsSnapshot";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

const uniform = (v) => ({ front: v, back: v, left: v, right: v, ceiling: v, floor: v });
const roomDims = { widthM: 4.4, lengthM: 6, heightM: 2.4 };
const byZone = { left: 2, right: 2, rear: 2 };
const LF_SENTENCE = "ADI suggests additional low-frequency absorption on the front wall to improve bass performance.";

test("only published product data is used: nothing below the lowest published band", () => {
  assert.equal(ABFUSER_LOWEST_PUBLISHED_BAND_HZ, 125);
  assert.equal(ABFUSER_PRODUCT.absorption[125], 0.26);
  const source = read("src/components/room/bass/absorption/abfuserTreatmentAdvice.js");
  assert.doesNotMatch(source, /\b(?:63|31|40|50|80)\s*Hz|extrapolat\w+\(/i, "no invented bass absorption figures");
});

test("included panels are split over the walls in the ADI proportions and always add up", () => {
  assert.deepEqual(allocateIncludedByZone(6, byZone), { left: 2, right: 2, rear: 2 });
  assert.deepEqual(allocateIncludedByZone(3, byZone), { left: 1, right: 1, rear: 1 });
  for (let n = 0; n <= 12; n += 1) {
    const split = allocateIncludedByZone(n, { left: 3, right: 3, rear: 4 });
    assert.equal(split.left + split.right + split.rear, n);
  }
  assert.deepEqual(allocateIncludedByZone(4, {}), { left: 0, right: 0, rear: 0 });
});

test("existing room absorption is never double-counted or reduced", () => {
  // A typical furnished-room coefficient (0.30) already exceeds the Abfuser's 0.26 at 125 Hz.
  const typical = abfuserSurfaceUplift({ includedQuantity: 6, quantityByZone: byZone, roomDims, surfaceAbsorption: uniform(0.3) });
  assert.deepEqual(typical, {}, "no net gain: nothing is added on top");
  const base = uniform(0.3);
  assert.equal(applyAbfuserUplift(base, typical), base, "the same coefficients object, untouched");

  // A bare wall (0.10): only the NET gain on the covered area counts.
  const bare = abfuserSurfaceUplift({ includedQuantity: 6, quantityByZone: byZone, roomDims, surfaceAbsorption: uniform(0.1) });
  const expectedSide = (2 * ABFUSER_PRODUCT.areaM2 * (0.26 - 0.1)) / (6 * 2.4);
  const expectedRear = (2 * ABFUSER_PRODUCT.areaM2 * (0.26 - 0.1)) / (4.4 * 2.4);
  assert.ok(Math.abs(bare.left - expectedSide) < 1e-12 && Math.abs(bare.right - expectedSide) < 1e-12);
  assert.ok(Math.abs(bare.back - expectedRear) < 1e-12);
  assert.equal(bare.front, undefined, "the screen wall is never treated automatically");
  const applied = applyAbfuserUplift(uniform(0.1), bare);
  assert.ok(applied.left > 0.1 && applied.left < 0.26 && applied.back < 0.26, "never beyond the panel's own coefficient");
  assert.equal(applied.front, 0.1);
  assert.equal(applied.ceiling, 0.1);
});

test("no included Abfusers means no change to the assessment", () => {
  assert.deepEqual(abfuserSurfaceUplift({ includedQuantity: 0, quantityByZone: byZone, roomDims, surfaceAbsorption: uniform(0.1) }), {});
});

test("the suggestion is the existing ADI recommendation less what is already included", () => {
  const recommendation = { status: "OK", recommendedQuantity: 6, quantityByZone: byZone };
  assert.equal(buildAbfuserSuggestion({ recommendation, includedQuantity: 0 }).message,
    "ADI suggests 6 Abfusers on the side-wall first reflections and the rear wall to control mid and high-frequency reflections.");
  assert.equal(buildAbfuserSuggestion({ recommendation, includedQuantity: 4 }).message,
    "ADI suggests 2 additional Abfusers on the side-wall first reflections and the rear wall to control mid and high-frequency reflections.");
  assert.match(buildAbfuserSuggestion({ recommendation, includedQuantity: 5 }).message, /1 additional Abfuser on/);
  assert.equal(buildAbfuserSuggestion({ recommendation, includedQuantity: 6 }), null, "already included: nothing to suggest");
  assert.equal(buildAbfuserSuggestion({ recommendation, includedQuantity: 9 }), null);
  assert.equal(buildAbfuserSuggestion({ recommendation: { status: "NOT_CALCULATED", recommendedQuantity: 0 }, includedQuantity: 0 }), null);
  assert.equal(buildAbfuserSuggestion({ recommendation: null, includedQuantity: 0 }), null);
  assert.match(buildAbfuserSuggestion({ recommendation: { ...recommendation, status: "FULL_DESIGN_REQUIRED", recommendedQuantity: 12 }, includedQuantity: 0 }).message,
    /Full acoustic treatment design required\.$/);
});

test("dealer advice is the low-frequency advice only; the Abfuser limitation is Engineering Mode only", () => {
  const suggestion = { message: "ADI suggests 6 Abfusers on the rear wall to control mid and high-frequency reflections." };
  // Dealer-facing: never an Abfuser recommendation, never the frequency explanation.
  assert.equal(composeTreatmentAdvice({ lowFrequencyMessage: LF_SENTENCE, suggestion, includedQuantity: 4 }), LF_SENTENCE);
  assert.equal(composeTreatmentAdvice({ lowFrequencyMessage: null, suggestion, includedQuantity: 0 }), null,
    "no unsolicited Abfuser recommendation beneath the Absorption Coefficients panel");
  assert.equal(composeTreatmentAdvice({ lowFrequencyMessage: LF_SENTENCE, includedQuantity: 0 }), LF_SENTENCE);
  // Engineering Mode keeps the limitation, only where Abfusers are involved.
  assert.equal(composeTreatmentAdvice({ lowFrequencyMessage: LF_SENTENCE, suggestion: null, includedQuantity: 4, engineeringMode: true }),
    `${LF_SENTENCE} ${ABFUSER_BASS_CLARIFICATION}`);
  assert.equal(composeTreatmentAdvice({ lowFrequencyMessage: LF_SENTENCE, suggestion, includedQuantity: 0, engineeringMode: true }),
    `${LF_SENTENCE} ${ABFUSER_BASS_CLARIFICATION}`);
  assert.equal(composeTreatmentAdvice({ lowFrequencyMessage: LF_SENTENCE, suggestion: null, includedQuantity: 0, engineeringMode: true }), LF_SENTENCE,
    "no Abfuser involvement, no extra wording");
  assert.match(ABFUSER_BASS_CLARIFICATION, /500 Hz/);
});

test("a real benchmark room gets the existing recommendation as its suggestion", () => {
  const room = ROOMS[0];
  const recommendation = calculateAbfuserRecommendation({
    room: room.roomDims, speakers: [], seating: room.seats,
    acousticTreatmentSettings: { enabled: false, selectedQuantity: 0, quantitySource: "none" },
  });
  assert.ok(recommendation.recommendedQuantity > 0);
  const suggestion = buildAbfuserSuggestion({ recommendation, includedQuantity: 0 });
  assert.equal(suggestion.count, recommendation.recommendedQuantity);
  assert.equal(buildAbfuserSuggestion({ recommendation, includedQuantity: recommendation.recommendedQuantity }), null);
});

test("included Abfusers refresh the assessment identity; the room's own coefficients are untouched", () => {
  const physicsOptions = { ...DEFAULT_BEST_SUB_LAYOUT_PHYSICS, surfaceAbsorption: uniform(0.1) };
  const room = ROOMS[0];
  const authoritative = {
    roomDims: room.roomDims, rspPosition: room.rsp, seatingPositions: room.seats,
    sources: room.expected.cabinetCentres.map(([x, y, z], i) => ({ id: `s${i}`, x, y, z })),
    normalizedPhysicsOptions: physicsOptions,
  };
  const recommendation = { quantityByZone: byZone };
  const none = buildAbsorptionPayload(authoritative, { includedQuantity: 0, recommendation });
  const six = buildAbsorptionPayload(authoritative, { includedQuantity: 6, recommendation });
  assert.equal(none.physicsOptions.surfaceAbsorption, physicsOptions.surfaceAbsorption);
  assert.ok(six.physicsOptions.surfaceAbsorption.left > 0.1, "the included panels count in the assessment");
  assert.deepEqual(physicsOptions.surfaceAbsorption, uniform(0.1), "the design's coefficients are never altered");
  assert.notEqual(absorptionAdviceKey(six), absorptionAdviceKey(none), "advice refreshes when the included quantity changes");
  assert.equal(absorptionAdviceKey(buildAbsorptionPayload(authoritative)), absorptionAdviceKey(none), "no Abfusers, same as before");
  // At the typical 0.30 default there is no net gain, so the assessment is identical.
  const typical = { ...authoritative, normalizedPhysicsOptions: { ...physicsOptions, surfaceAbsorption: uniform(0.3) } };
  assert.equal(absorptionAdviceKey(buildAbsorptionPayload(typical, { includedQuantity: 6, recommendation })),
    absorptionAdviceKey(buildAbsorptionPayload(typical)));
});

test("the advice stays read-only: no product, price, quantity or coefficient is written", () => {
  for (const file of ["abfuserTreatmentAdvice.js", "useAbfuserTreatment.js", "AbsorptionAdvice.jsx", "useAbsorptionAdvice.js"]) {
    const source = read(`src/components/room/bass/absorption/${file}`);
    assert.doesNotMatch(source, /setSelectedAbfuserQty|setAcousticTreatmentEnabled|setAbfuserQtySource|setSurfaceAbsorptionInputs|base44\.|localStorage|setPrice|usePriceCalculation|ProductPrice/i, `${file} is read-only`);
  }
});