// SEAT-10H: assessed, applied, saved and reopened arrangements stand at the same heights.
// An existing subwoofer keeps its own height; a newly introduced source takes its wall's default.
import test from 'node:test';
import assert from 'node:assert/strict';
import { stage1Installation, planningHeightM } from '@/components/room/bass/stage1/stage1Installation';
import { computeStage1Fingerprint } from '@/components/room/bass/stage1/stage1Fingerprint';
import { buildStage2Sources } from '@/components/room/bass/stage2/stage2CanonicalEvaluation';
import { buildQuantityApplyInstances } from '@/components/room/bass/optimiserPlan/quantityPlacementApplyAuthority';
import { resolveStage1InstalledInstances } from '@/components/room/bass/bda/stage1InstalledGeometry';
import { buildCandidateDesignContext } from '@/components/room/bass/improveBassV2/candidateDesignContext';
import { mirrorInstancesToCfg } from '@/components/utils/subwooferInstanceCompatibility';
import { getCabinetHeightM } from '@/components/utils/subwooferInstanceMigration';
import { serializeProject } from '@/components/utils/serializeProject';
import { installedBottomHeights } from '@/components/utils/subwooferMounting';

const room = {widthM: 5, lengthM: 7, heightM: 2.6, screenWidthM: 3};
const listeners = {rspPosition: {x: 2.5, y: 4, z: 1.2}, seatingPositions: [{id: 'a', x: 2.5, y: 4, z: 1.2}]};
const at = (x, y) => ({x, y, placement: y ? 'rear' : 'front'});
const layouts = {
  1: [at(1.5, 0)],
  2: [at(1.5, 0), at(3.5, 0)],
  4: [at(1.5, 0), at(3.5, 0), at(1.5, 7), at(3.5, 7)],
};
const fingerprint = heights => computeStage1Fingerprint({roomDims: {...room, bottomHeights: heights}, ...listeners});
const mm = value => Math.round(value * 1000) / 1000;
const enabledHeights = instances => instances.filter(i => i.enabled !== false).map(i => i.bottomHeightM);
const assessedBottoms = (coords, heights) => coords.map(c => mm(stage1Installation({...room, bottomHeights: heights})
  .centre({xNorm: c.x / room.widthM, yNorm: c.y / room.lengthM}).z - planningHeightM / 2));
const finalist = coords => ({id: 'f', sources: coords.map(c => ({xNorm: c.x / room.widthM,
  yNorm: c.y / room.lengthM, coordinateSpace: 'wall_reference'}))});
const productBottoms = (coords, heights, model = 'SUB2-12') =>
  buildStage2Sources(finalist(coords), room, model, 500, heights, listeners.rspPosition, true)
    .map(s => mm(s.z - getCabinetHeightM(model, 'vertical') / 2));

/** Installed subwoofers standing at mounted cabinet centres. */
const install = entries => resolveStage1InstalledInstances(entries.map(([coord, bottomHeightM], i) => ({
  id: `kept-${i}`, model: 'SUB2-12', enabled: true, orientation: 'vertical',
  legacyGroup: coord.placement, bottomHeightM, position: {x: coord.x, y: coord.y},
})), room);

function roundTrip(instances, quantity) {
  const coords = layouts[quantity];
  const assessed = installedBottomHeights(instances);
  const built = buildQuantityApplyInstances({coordinates: coords, quantity, instances,
    defaults: {model: 'SUB2-12', bottomHeightM: assessed, roomDims: room,
      frontOrientation: 'vertical', rearOrientation: 'vertical'},
    frontCoords: coords.filter(c => c.placement === 'front'), rearCoords: coords.filter(c => c.placement === 'rear')});
  assert.equal(built.valid, true);
  const applied = resolveStage1InstalledInstances(built.instances, room);
  const mirrored = mirrorInstancesToCfg(applied, {model: 'SUB2-12'}, {model: 'SUB2-12'});
  const saved = JSON.parse(JSON.stringify(serializeProject({
    subwooferInstances: applied, frontSubsCfg: mirrored.front, rearSubsCfg: mirrored.rear})));
  return {assessed, applied, saved, reopened: installedBottomHeights(saved.subwooferInstances)};
}

function assertConsistent(instances, quantity, expected) {
  const coords = layouts[quantity];
  const r = roundTrip(instances, quantity);
  assert.deepEqual(assessedBottoms(coords, r.assessed), expected);
  assert.deepEqual(productBottoms(coords, r.assessed), expected);
  assert.deepEqual(enabledHeights(r.applied), expected);
  assert.deepEqual(enabledHeights(r.saved.subwooferInstances), expected);
  assert.equal(fingerprint(r.reopened), fingerprint(r.assessed), 'applying does not invalidate its own result');
  return r;
}

test('a new design uses the wall defaults and keeps the existing identity', () => {
  const r = assertConsistent([], 4, [0.8, 0.8, 0.1, 0.1]);
  assert.equal(fingerprint(r.assessed), computeStage1Fingerprint({roomDims: room, ...listeners}));
});

test('mixed heights on one wall are kept individually, including a legacy 50 mm value', () => {
  const instances = install([[layouts[2][0], 0.45], [layouts[2][1], 0.05]]);
  assertConsistent(instances, 2, [0.45, 0.05]);
  assert.deepEqual(enabledHeights(instances), [0.45, 0.05], 'installed values are not rewritten');
});

test('added sources take the wall default, never a neighbour\'s height', () => {
  const instances = install([[layouts[2][0], 0.45], [layouts[2][1], 0.05]]);
  assertConsistent(instances, 4, [0.45, 0.05, 0.1, 0.1]);
  assertConsistent(install([[layouts[1][0], 0.5]]), 4, [0.5, 0.8, 0.1, 0.1]);
});

test('removing sources keeps the remaining heights and retains the others', () => {
  const instances = install(layouts[4].map((c, i) => [c, [0.45, 0.05, 0.3, 0.2][i]]));
  const r = assertConsistent(instances, 2, [0.45, 0.05]);
  assert.deepEqual(r.applied.filter(i => i.enabled === false).map(i => i.bottomHeightM), [0.3, 0.2]);
});

test('Improve Bass alternative quantities carry the same per-source heights', () => {
  const instances = install([[layouts[2][0], 0.45], [layouts[2][1], 0.05]]);
  const coords = layouts[4].map((c, i) => i < 2 ? instances[i].position : c);
  const context = buildCandidateDesignContext({finalistId: 'f', quantity: 4, coordinates: coords,
    selectedSubModel: 'SUB2-12', subwooferBottomHeightM: installedBottomHeights(instances)});
  assert.deepEqual(context.instances.map(i => i.bottomHeightM), [0.45, 0.05, 0.1, 0.1]);
});

test('the acoustic centre uses the actual product dimensions', () => {
  for (const model of ['SUB2-12', 'SUB3-12']) {
    assert.deepEqual(productBottoms(layouts[4], null, model), [0.8, 0.8, 0.1, 0.1]);
  }
});