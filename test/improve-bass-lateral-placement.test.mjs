import './_alias-register.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { allowsAutomaticPlacement, automaticPositionPhases } from '../src/components/room/bass/improveBassV2/lateralPlacementPolicy.js';
import { generateMirroredWallCandidates, resolvedCandidateSources, standardMirroredFinalists } from '../src/components/room/bass/improveBassV2/mirroredPlacementCandidates.js';
import { runPositionScreenPhase } from '../src/components/room/bass/improveBassV2/improveBassV2Escalation.js';
import { eligibleCrossQuantityPlacements } from '../src/components/room/bass/improveBassV2/eligibleCrossQuantityPlacements.js';
import { assessPlacementPlausibility } from '../src/components/room/bass/optimiserPlan/placementPlausibilityAuthority.js';

const roomDims = { widthM: 5.5, lengthM: 7.2, heightM: 2.7 };
const rspPosition = { x: 2.75, y: 2.98, z: 1.2 };
const model = 'sub2-12';
const cabinetDims = {widthM: 0.5, depthM: 0.255, heightM: 0.5};
const seats = [{ id: 'p', ...rspPosition, x: 2.44, priority: 'primary' }, { id: 's', x: 3.68, y: 4.78, z: 1.6, priority: 'secondary' }];
const positions = [[1.71, .1375, .8], [3.63, .1375, .6], [1.732, 7.0625, .1], [3.94, 7.0625, .05]]
  .map(([x, y, bottomHeightM], i) => ({x, y, model, bottomHeightM, sourceId: `sub-${i}`}));

const generate = (currentPositions, room = roomDims) => generateMirroredWallCandidates({currentPositions,
  roomDims: room, cabinetDims, rspPosition, mounts: { model }});

test('policy checks real geometry, ignores source order, allows centred split and does not constrain singles or triads', () => {
  assert.equal(allowsAutomaticPlacement(positions, roomDims), false);
  assert.equal(allowsAutomaticPlacement([{x: 2.75, y: .14}, {x: 2.75, y: 6.9}], roomDims), true);
  assert.equal(allowsAutomaticPlacement([{x: 1, y: .14}, {x: 4.5, y: 6.9}], roomDims), false);
  assert.equal(allowsAutomaticPlacement(positions.slice(0, 1), roomDims), true);
  assert.equal(allowsAutomaticPlacement(positions.slice(0, 3), roomDims), true);
  assert.deepEqual(automaticPositionPhases(2), ['symmetric']);
  assert.deepEqual(automaticPositionPhases(4), ['symmetric']);
  assert.ok(automaticPositionPhases(1).includes('individual'));
});

test('an asymmetric installed quad is never moved; its candidate grid mirrors both walls independently and retains each height', () => {
  const baseline = structuredClone(positions);
  const candidates = generate(positions);
  assert.deepEqual(positions, baseline);
  for (const front of ['corners', 'quarter', 'third']) for (const rear of ['corners', 'quarter', 'third']) {
    assert.ok(candidates.some(c => c.id === `mirrored-wall-${front}-${rear}`), `${front}/${rear}`);
  }
  assert.ok(candidates.some(c => c.id === 'mirrored-wall-spread-0.05-spread-0.05'));
  assert.ok(candidates.some(c => c.id === 'mirrored-wall-spread-0.35-refine-0'));
  assert.ok(candidates.every(c => allowsAutomaticPlacement([...c.coordinates].reverse(), roomDims)));
  const mixed = candidates.find(c => c.id === 'mirrored-wall-quarter-corners');
  assert.deepEqual(mixed.coordinates.map(p => p.x), [1.375, 4.125, .26, 5.24]);
  assert.deepEqual(mixed.coordinates.map(p => p.z), [1.05, .85, .35, .3]);
  const cramped = generate(positions.slice(0, 2), {...roomDims, widthM: .6});
  assert.equal(cramped.length, 0);
});

test('real screening promotes only mirrored arrangements for both installed quantities', () => {
  for (const count of [2, 4]) {
    for (const phase of ['individual', 'asymmetric-pair']) {
      assert.equal(runPositionScreenPhase(phase, positions.slice(0, count), roomDims, cabinetDims, seats, rspPosition, .8).funnel.generated, 0);
    }
    const result = runPositionScreenPhase('symmetric', positions.slice(0, count), roomDims, cabinetDims, seats, rspPosition, .8, [], { model });
    assert.ok(result.promoted.length > 0);
    assert.ok(result.promoted.every(c => allowsAutomaticPlacement(c.coordinates, roomDims, count)));
  }
});

test('cross-quantity grids contain the mixed seed at cabinet-clear positions with independent heights', () => {
  assert.equal(standardMirroredFinalists(2).length, 7);
  assert.equal(standardMirroredFinalists(4).length, 9);
  const mixed = standardMirroredFinalists(4).find(f => f.id.endsWith('front-quarter-rear-corners'));
  const sources = resolvedCandidateSources(mixed, roomDims, model, undefined, rspPosition);
  assert.deepEqual(sources.map(p => p.x), [1.375, 4.125, .26, 5.24]);
  assert.deepEqual(sources.map(p => p.z), [1.05, 1.05, .35, .35]);
  const finalists = [{id: 'old-asymmetric', coordinates: positions}];
  const eligible = eligibleCrossQuantityPlacements({finalists, quantity: 4, roomDims, selectedSubModel: model,
    rspPosition, seatingPositions: seats});
  assert.ok(eligible.length > 0 && eligible.every(c => allowsAutomaticPlacement(c.coordinates, roomDims, 4)));
  assert.ok(!eligible.some(c => c.id === 'old-asymmetric'));
});

test('a confirmed front-only paired move does not require matching rear movement or weaken acoustic checks', () => {
  const opts = { effect: {p20DeltaDb: -5}, move: {practical: true, unambiguous: true, movesByGroup: { front: 2, rear: 0 }},
    layoutCounts: {known: true, front: 2, rear: 2} };
  assert.equal(assessPlacementPlausibility(opts).symmetryOk, false);
  assert.equal(assessPlacementPlausibility({...opts, lateralSymmetryVerified: true}).symmetryOk, true);
  assert.notEqual(assessPlacementPlausibility({...opts, effect: {p20DeltaDb: -1}, lateralSymmetryVerified: true}).credibility, 'approved');
});