import test from "node:test";
import assert from "node:assert/strict";
import { evaluateStage2Placement } from "../src/components/room/bass/stage2/stage2CanonicalEvaluation.js";
import { currentPlacementFailure } from "../src/components/room/bass/improveBassV2/currentPlacementEvidence.js";
import { classifyCandidateAssessability } from "../src/components/room/bass/improveBassV2/confirmedCandidateValidity.js";

const roomDims = { widthM: 3.53, lengthM: 5.24, heightM: 2.4 };
const seats = [1.72, 2.32, 2.92, 3.52].map((x, i) => ({
  id: `seat-r1-c${i + 1}`, x, y: 2.2994650034533173, z: 1.2,
  priority: i === 1 || i === 2 ? "primary" : "secondary",
}));
function evaluate(xs) {
  return evaluateStage2Placement({
    finalist: { id: "current-design", familyId: "current", sources: xs.map((x, i) => ({
      xNorm: x / roomDims.widthM, yNorm: 3.3925 / roomDims.lengthM,
      coordinateSpace: "cabinet_centre", sourceId: `sub-rear-${i+1}`,
      modelKey: "sub3-12", bottomHeightM: 0.05,
    })) },
    roomDims, seatingPositions: seats, rspPosition: { x: 1.765, y: 2.924, z: 1.2 },
    selectedSubModel: "sub3-12", amplifierPowerPerSubW: 1000, subwooferBottomHeightM: 0.05,
  });
}
test("live Yarm geometry preserves physical rejection across the worker boundary", () => {
  const produced = evaluate([0.31, 4.93]);
  const received = structuredClone(produced);
  assert.deepEqual(received.physicalRejection.violations, ["right-wall-intersection"]);
  assert.equal(received.perSourcePerSeatComplexTransfers, undefined);
  const terminal = currentPlacementFailure(received);
  assert.equal(terminal.code, "CURRENT_PLACEMENT_REJECTED");
  assert.match(terminal.error, /right-wall-intersection/);
  assert.match(terminal.error, /positions and room dimensions/);
  assert.doesNotMatch(terminal.error, /seat-response|missing/);
  assert.equal(terminal.physicalRejection, received.physicalRejection);
  // Individual alternative rejection semantics remain unchanged.
  assert.equal(classifyCandidateAssessability(received).reason, "PHYSICAL_PLACEMENT_REJECTED");
});
test("valid Current retains all genuine source/receiver evidence unchanged", () => {
  const produced = evaluate([0.31, 3.22]);
  const before = JSON.stringify(produced);
  assert.equal(currentPlacementFailure(produced), null);
  assert.equal(produced.sources.length, 2);
  assert.deepEqual(produced.seatIds, ["rsp", ...seats.map(s=>s.id)]);
  assert.equal(produced.perSourcePerSeatComplexTransfers.length, 10);
  assert.ok(produced.perSourcePerSeatComplexTransfers.every(t => t.points.length === 360));
  assert.equal(JSON.stringify(produced), before);
});
test("absent evidence is never relabelled as a physical rejection", () => {
  assert.equal(currentPlacementFailure(null), null);
  assert.equal(currentPlacementFailure({ sources: [], perSourcePerSeatComplexTransfers: [] }), null);
});

test("wall-reference Stage 2 data cannot stand in for the installed wall-plane design", async () => {
  const { buildStage2Sources } = await import("../src/components/room/bass/stage2/stage2CanonicalEvaluation.js");
  const { findCurrentRawTransfer } = await import("../src/components/room/bass/improveBassV2/currentPlacementEvidence.js");
  const { runGroupedPhaseSearch } = await import("../src/components/room/bass/improveBassV2/groupedPhaseSearch.js");
  const room = { widthM: 5, lengthM: 7, heightM: 2.8 };
  const sources = [0, 1].map((yNorm, index) => ({
    xNorm: 0.5, yNorm, sourceId: ["sub-front-2", "sub-rear-1"][index],
    modelKey: "sub2-12", bottomHeightM: 0,
  }));
  const rsp = { x: 2.5, y: 4, z: 1.2 };
  const input = {
    roomDims: room, seatingPositions: [{ ...rsp, id: "seat-1", priority: "primary" }],
    rspPosition: rsp, selectedSubModel: "sub2-12", amplifierPowerPerSubW: 1000, subwooferBottomHeightM: 0,
  };
  const finalist = coordinateSpace => ({
    id: "fixture", familyId: "front-rear", sources: sources.map(s => ({ ...s, coordinateSpace })),
  });
  const wallRefs = finalist("wall_reference");
  const current = finalist("cabinet_centre");
  const captured = evaluateStage2Placement({ ...input, finalist: wallRefs });
  const expected = buildStage2Sources(current, room, "sub2-12", 1000, 0, rsp, true);
  assert.deepEqual(captured.sources.map(s => s.yNorm), expected.map(s => s.yNorm));
  assert.deepEqual(captured.sources.map(s => s.y), [0.1375, 6.8625]);
  assert.deepEqual(expected.map(s => s.y), [0, 7]);
  assert.equal(findCurrentRawTransfer(new Map([["stage-2", captured]]), expected, "sub2-12"), null);
  const invalidInstances = expected.map(s => ({ id: s.id, position: { x: s.x, y: s.y } }));
  assert.throws(() => runGroupedPhaseSearch({ rawTransfer: captured, instances: invalidInstances, roomDims: room }),
    /geometry\/order does not match Current: sub-front-2/);
  assert.equal(currentPlacementFailure(evaluateStage2Placement({ ...input, finalist: current })).code, "CURRENT_PLACEMENT_REJECTED");

  const validCurrent = { ...current, sources: current.sources.map((s, i) => ({ ...s, yNorm: captured.sources[i].y / room.lengthM })) };
  const validTransfer = evaluateStage2Placement({ ...input, finalist: validCurrent });
  assert.equal(findCurrentRawTransfer(new Map([["valid", validTransfer]]), validTransfer.sources, "sub2-12"), validTransfer);
  const reversed = [...validTransfer.sources].reverse();
  assert.equal(findCurrentRawTransfer(new Map([["valid", validTransfer]]), reversed, "sub2-12"), null);
  for (const source of [{ z: 0.3 }, { id: "other-id" }, { modelKey: "sub3-12" }]) {
    const altered = [{ ...validTransfer.sources[0], ...source }, validTransfer.sources[1]];
    assert.equal(findCurrentRawTransfer(new Map([["valid", validTransfer]]), altered, "sub2-12"), null);
  }
  const validInstances = validTransfer.sources.map((s, i) => ({
    id: s.id, legacyGroup: i ? "rear" : "front", position: { x: s.x, y: s.y },
  }));
  const effectiveBaseline = validInstances.map(s => ({ sourceId: s.id, delayMs: 0, gainDb: 0, polarity: 1, phaseControlDeg: 0 }));
  const result = runGroupedPhaseSearch({ rawTransfer: validTransfer, instances: validInstances, roomDims: room, effectiveBaseline });
  assert.ok(result.optionCount > 1);
  assert.ok(result.current.proxy);
});

test("source identity, per-source product, mounting height and orientation partition the full-transfer cache", async () => {
  const { fullTransferIdentity } = await import("../src/components/room/bass/stage2/stage2FullTransferReuse.js");
  const params = {
    finalist: { sources: [{ xNorm: 0.5, yNorm: 0.1, coordinateSpace: "cabinet_centre" }] },
    roomDims, seatingPositions: seats, selectedSubModel: "sub2-12",
  };
  const clone = structuredClone;
  const original = fullTransferIdentity(params);
  for (const patch of [
    { sourceId: "installed-sub" }, { modelKey: "sub3-12" },
    { bottomHeightM: 0.2 }, { orientation: "horizontal" },
  ]) {
    const changed = clone(params);
    Object.assign(changed.finalist.sources[0], patch);
    assert.notEqual(fullTransferIdentity(changed), original);
  }
  assert.notEqual(fullTransferIdentity({ ...params, frontOrientation: "horizontal" }), original);
});

test("Stage 1 Apply resolves selected cabinets to the same physical centres as Stage 2", async () => {
  const { buildQuantityApplyInstances } = await import("../src/components/room/bass/optimiserPlan/quantityPlacementApplyAuthority.js");
  const { resolveStage1InstalledInstances } = await import("../src/components/room/bass/bda/stage1InstalledGeometry.js");
  const room = { widthM: 5, lengthM: 7, heightM: 2.8 };
  const front = [{ x: 2.5, y: 0, placement: "front" }];
  const rear = [{ x: 2.5, y: 7, placement: "rear" }];
  const proposed = buildQuantityApplyInstances({
    coordinates: [...front, ...rear], quantity: 2, instances: [],
    frontCoords: front, rearCoords: rear, defaults: { model: "sub2-12" },
  });
  assert.equal(proposed.valid, true);
  const installed = resolveStage1InstalledInstances(proposed.instances, room);
  assert.deepEqual(installed.map(({ position }) => position.y), [0.1375, 6.8625]);
  assert.deepEqual(proposed.instances.map(({ position }) => position.y), [0, 7]);
  assert.deepEqual(resolveStage1InstalledInstances(installed, room), installed);
});
