// SEAT-10H: assessed, applied, saved and reopened arrangements stand at the same heights.
import test from 'node:test';
import assert from 'node:assert/strict';
import { stage1Installation, planningHeightM } from '@/components/room/bass/stage1/stage1Installation';
import { computeStage1Fingerprint } from '@/components/room/bass/stage1/stage1Fingerprint';
import { buildStage2Sources } from '@/components/room/bass/stage2/stage2CanonicalEvaluation';
import { buildQuantityApplyInstances } from '@/components/room/bass/optimiserPlan/quantityPlacementApplyAuthority';
import { resolveStage1InstalledInstances } from '@/components/room/bass/bda/stage1InstalledGeometry';
import { mirrorInstancesToCfg } from '@/components/utils/subwooferInstanceCompatibility';
import { serializeProject } from '@/components/utils/serializeProject';
import { installedBottomHeights } from '@/components/utils/subwooferMounting';

const room = {widthM: 5, lengthM: 7, heightM: 2.6, screenWidthM: 3};
const listeners = {rspPosition: {x: 2.5, y: 4, z: 1.2}, seatingPositions: [{id: 'a', x: 2.5, y: 4, z: 1.2}]};
const front = [{x: 1.5, y: 0, placement: 'front'}, {x: 3.5, y: 0, placement: 'front'}];
const rear = [{x: 1.5, y: 7, placement: 'rear'}, {x: 3.5, y: 7, placement: 'rear'}];
const coordinates = [...front, ...rear];
const cfg = extra => ({model: 'SUB2-12', orientation: 'vertical', ...extra});
const fingerprint = heights => computeStage1Fingerprint({roomDims: {...room, bottomHeights: heights}, ...listeners});
const assessedBottoms = heights => coordinates.map(c => Math.round(1000 * (stage1Installation({...room, bottomHeights: heights})
  .centre({xNorm: c.x / room.widthM, yNorm: c.y / room.lengthM}).z - planningHeightM / 2)) / 1000);

function roundTrip({instances = [], frontCfg = cfg(), rearCfg = cfg()}) {
  const assessed = installedBottomHeights(instances, frontCfg, rearCfg);
  const built = buildQuantityApplyInstances({coordinates, quantity: 4, instances,
    defaults: {model: 'SUB2-12', bottomHeightM: assessed, frontOrientation: 'vertical', rearOrientation: 'vertical'},
    frontCoords: front, rearCoords: rear});
  assert.equal(built.valid, true);
  const applied = resolveStage1InstalledInstances(built.instances, room);
  const mirrored = mirrorInstancesToCfg(applied, frontCfg, rearCfg);
  const saved = JSON.parse(JSON.stringify(serializeProject({
    subwooferInstances: applied, frontSubsCfg: mirrored.front, rearSubsCfg: mirrored.rear})));
  const reopened = installedBottomHeights(saved.subwooferInstances, saved.front_subs_cfg, saved.rear_subs_cfg);
  return {assessed, applied, saved, reopened,
    after: installedBottomHeights(applied, mirrored.front, mirrored.rear)};
}

const heightsOf = instances => instances.filter(i => i.enabled !== false).map(i => i.bottomHeightM);

test('convention heights: assessed, applied, saved and reopened match', () => {
  const r = roundTrip({});
  assert.deepEqual(assessedBottoms(r.assessed), [0.8, 0.8, 0.1, 0.1]);
  assert.deepEqual(heightsOf(r.applied), [0.8, 0.8, 0.1, 0.1]);
  assert.deepEqual(heightsOf(r.saved.subwooferInstances), [0.8, 0.8, 0.1, 0.1]);
  assert.deepEqual(r.reopened, r.assessed);
  assert.equal(fingerprint(r.after), fingerprint(r.assessed), 'applying does not invalidate its own result');
  assert.equal(fingerprint(r.reopened), fingerprint(r.assessed));
  assert.equal(fingerprint(r.assessed), computeStage1Fingerprint({roomDims: room, ...listeners}),
    'convention heights keep the existing identity');
});

test('designer heights are assessed, given to new subwoofers and kept on reopen', () => {
  const r = roundTrip({frontCfg: cfg({bottomHeightM: 0.5}), rearCfg: cfg({bottomHeightM: 0.3})});
  assert.deepEqual(assessedBottoms(r.assessed), [0.5, 0.5, 0.3, 0.3]);
  assert.deepEqual(heightsOf(r.applied), [0.5, 0.5, 0.3, 0.3]);
  assert.deepEqual(heightsOf(r.saved.subwooferInstances), [0.5, 0.5, 0.3, 0.3]);
  assert.deepEqual(r.reopened, r.assessed);
  assert.equal(fingerprint(r.after), fingerprint(r.assessed));
  assert.equal(fingerprint(r.reopened), fingerprint(r.assessed));
  assert.notEqual(fingerprint(r.assessed), computeStage1Fingerprint({roomDims: room, ...listeners}));
});

test('an existing subwoofer keeps its own height and new ones on its wall follow it', () => {
  const existing = {id: 'kept', model: 'SUB2-12', enabled: true, legacyGroup: 'front',
    orientation: 'vertical', bottomHeightM: 0.45, position: {x: 1.5, y: 0}};
  const r = roundTrip({instances: [existing]});
  assert.equal(r.applied.find(i => i.id === 'kept').bottomHeightM, 0.45);
  assert.deepEqual(heightsOf(r.applied), [0.45, 0.45, 0.1, 0.1]);
  assert.deepEqual(r.reopened, r.assessed);
});

test('a side-wall subwoofer in the front group does not lower the front wall', () => {
  const side = {model: 'SUB2-12', enabled: true, legacyGroup: 'front', bottomHeightM: 0.1, position: {x: 0.2, y: 3}};
  assert.deepEqual(installedBottomHeights([side], null, null), {front: 0.8, rear: 0.1});
});

test('the product stage stands each new subwoofer at the applied height', () => {
  const r = roundTrip({frontCfg: cfg({bottomHeightM: 0.5})});
  const finalist = {id: 'f', sources: coordinates.map(c => ({xNorm: c.x / room.widthM,
    yNorm: c.y / room.lengthM, coordinateSpace: 'wall_reference'}))};
  const sources = buildStage2Sources(finalist, room, 'SUB2-12', 500, r.assessed, listeners.rspPosition, true);
  const z = heights => heights.map(h => Math.round(h * 1000) / 1000);
  const offset = sources[0].z - r.assessed.front;
  assert.deepEqual(z(sources.map(s => s.z - offset)), heightsOf(r.applied));
});