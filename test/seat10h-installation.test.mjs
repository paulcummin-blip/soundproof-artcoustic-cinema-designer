// SEAT-10H: one installation convention for the Guide, the Optimiser and the product stage.
import test from 'node:test';
import assert from 'node:assert/strict';
import { stage1Installation } from '@/components/room/bass/stage1/stage1Installation';
import { prepareStage1Context, computeStage1SourceTransfer } from '@/components/room/bass/stage1/stage1CandidateEvaluation';
import { computeStage1Fingerprint } from '@/components/room/bass/stage1/stage1Fingerprint';
import { buildStage2Sources } from '@/components/room/bass/stage2/stage2CanonicalEvaluation';
import { installedBottomHeights, bottomHeightIdentity } from '@/components/utils/subwooferMounting';

const room = {widthM: 5, lengthM: 7, heightM: 2.6, screenWidthM: 3};
const on = (...sources) => ({sources: sources.map(([xNorm, yNorm]) => ({xNorm, yNorm}))});

test('cabinets mount at 800 mm front, 100 mm rear and side, standing inside the wall', () => {
  const {accept, centre} = stage1Installation(room);
  assert.deepEqual(centre({xNorm: 0.3, yNorm: 0}), {x: 1.5, y: 0.1375, z: 1.1});
  assert.deepEqual(centre({xNorm: 0.3, yNorm: 1}), {x: 1.5, y: 6.8625, z: 0.4});
  assert.deepEqual(centre({xNorm: 0, yNorm: 0.5}), {x: 0.1375, y: 3.5, z: 0.4});
  assert.ok(accept(on([0.3, 0], [0.7, 1])) && accept(on([0, 0.5], [1, 0.5])));
  assert.ok(accept(on([0, 1], [1, 1])), 'rear corners are not screen limited');
  assert.ok(!accept(on([0, 0], [1, 0])), 'front cabinets stay behind the screen');
  assert.ok(!accept(on([0.3, 0.3])), 'free standing');
});

test('the search evaluates the installed acoustic centre, and the screen is part of its identity', () => {
  const inputs = {roomDims: room, rspPosition: {x: 2.5, y: 4, z: 1.2}, seatingPositions: [{id: 'a', x: 2.5, y: 4, z: 1.2}]};
  const source = {xNorm: 0.3, yNorm: 0};
  const context = prepareStage1Context(inputs);
  const lowered = {...context, installation: {...context.installation, centre: () => ({x: 1.5, y: 0, z: 0.05})}};
  assert.notDeepEqual(computeStage1SourceTransfer(source, context, 8), computeStage1SourceTransfer(source, lowered, 8));
  assert.notEqual(computeStage1Fingerprint(inputs),
    computeStage1Fingerprint({...inputs, roomDims: {...room, screenWidthM: 4}}));
});

test('specified heights are kept; the convention fills only what is unset', () => {
  assert.deepEqual(installedBottomHeights([], null, null), {front: 0.8, rear: 0.1});
  const instances = [{legacyGroup: 'front', enabled: true, bottomHeightM: 0.05}];
  const snapshot = JSON.stringify(instances);
  const heights = installedBottomHeights(instances, {bottomHeightM: 0.9}, {bottomHeightM: 0.3});
  assert.deepEqual(heights, {front: 0.05, rear: 0.3});
  assert.equal(heights, installedBottomHeights(instances, null, {bottomHeightM: 0.3}), 'stable identity');
  assert.equal(JSON.stringify(instances), snapshot);
  assert.equal(bottomHeightIdentity(heights), '0.05|0.3');
});

test('the product stage uses each wall height and the actual cabinet for the acoustic centre', () => {
  const finalist = {id: 'f', sources: [0, 1].map(yNorm => ({xNorm: 0.3, yNorm, coordinateSpace: 'wall_reference'}))};
  const rsp = {x: 2.5, y: 4, z: 1.2};
  const z = (model, heights) => buildStage2Sources(finalist, room, model, 500, heights, rsp, true)
    .map(s => Math.round(s.z * 1000) / 1000);
  assert.deepEqual(z('SUB3-12', null), [1.1, 0.4]);
  assert.deepEqual(z('SUB2-12', null), [1.05, 0.35]);
  assert.deepEqual(z('SUB3-12', {front: 0.5, rear: 0.2}), [0.8, 0.5]);
});