// No Stage 1 search is started while no Primary seat has been chosen: the result would
// be discarded the moment the designer chooses one. A saved result is still restored
// (that path does not depend on the search being enabled).
//
// Run: node --import ./test/_alias-register.mjs --test test/stage1-no-primary-seats-search.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { deriveEvaluatedInputs } from "@/components/room/bass/bda/useEvaluatedPlacementRecommendations";

const room = { widthM: 4.5, lengthM: 6, heightM: 2.4 };
const rsp = { x: 2.25, y: 2.648, z: 1.2 };
const seat = (n, priority) => ({ id: `s${n}`, x: 1.5 + n * 0.6, y: 2.65, z: 1.2, priority });
const derive = (seatingPositions) => deriveEvaluatedInputs({
  roomDims: room, rspPosition: rsp, seatingPositions, frontSubsCfg: null, rearSubsCfg: null,
  subwooferInstances: [], appState: {}, amplifierPowerPerSubW: null,
});

test("new seats are all Secondary: geometry is ready but nothing is searched yet", () => {
  const inputs = derive([seat(1, "secondary"), seat(2, "secondary")]);
  assert.equal(inputs.geometryReady, true);
  assert.equal(inputs.hasPrimarySeat, false);
});

test("choosing one Primary seat allows the search", () => {
  assert.equal(derive([seat(1, "secondary"), seat(2, "primary")]).hasPrimarySeat, true);
});

test("legacy seats with no stored priority are Primary and are searched as before", () => {
  assert.equal(derive([seat(1, undefined), seat(2, undefined)]).hasPrimarySeat, true);
});

test("a design with no seats is not blocked by this rule (it waits for seating instead)", () => {
  const inputs = derive([]);
  assert.equal(inputs.geometryReady, false);
  assert.equal(inputs.hasPrimarySeat, true);
});