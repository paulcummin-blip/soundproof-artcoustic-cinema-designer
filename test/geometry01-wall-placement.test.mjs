import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyCountChange, applyPlacementPreset, applyModelChange, updateInstancePositionById } from '../src/components/utils/subwooferInstanceCompatibility.js';
import { getCabinetWidthM, getCabinetDepthM, bassInputAdapter } from '../src/components/utils/subwooferInstanceMigration.js';
import { subwooferCabinetHalfExtents } from '../src/components/room/rv/utils/subwooferCabinetFootprint.js';
import { initialProjectorRearCentreY, resolveProjectorPosition } from '../src/components/room/rv/utils/resolveProjectorPosition.js';
import { sanitizeProjectorElement } from '../src/components/utils/projectorSanitise.jsx';

const room = { widthM: 4.9, lengthM: 6.003, heightM: 2.4 };
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, [actual, expected].join(' != '));
function footprint(inst, orientation) {
  return subwooferCabinetHalfExtents(getCabinetWidthM(inst.model, orientation),
    getCabinetDepthM(inst.model), inst.rotationDeg);
}
function inside(inst, orientation) {
  const { halfX, halfY } = footprint(inst, orientation);
  const { x, y } = inst.position;
  assert.ok(x - halfX >= -1e-8 && x + halfX <= room.widthM + 1e-8);
  assert.ok(y - halfY >= -1e-8 && y + halfY <= room.lengthM + 1e-8);
  return { halfX, halfY };
}

test('single and paired front subs, then count-added rear subs, use the selected cabinet geometry', () => {
  const cfg = { model: 'SUB4-12', orientation: 'horizontal', placementMode: 'corners' };
  const single = applyCountChange([], 'front', 1, cfg, room);
  const pair = applyCountChange(single, 'front', 2, cfg, room);
  const frontRear = applyCountChange(pair, 'rear', 2, { ...cfg, model: 'SUB3-12' }, room);
  assert.equal(frontRear.length, 4);
  assert.equal(pair[0], single[0]);
  for (const inst of frontRear) {
    const { halfY } = inside(inst, cfg.orientation);
    close(inst.legacyGroup === 'front' ? inst.position.y - halfY : room.lengthM - inst.position.y - halfY, 0.01);
  }
});

test('rotated and mixed presets fit actual cabinets and save and reopen without moving their sources', () => {
  const original = [
    { id: 'a', model: 'SUB4-12', legacyGroup: 'front', rotationDeg: 90 },
    { id: 'b', model: 'SUB3-12', legacyGroup: 'front', rotationDeg: 270 },
  ];
  const placed = applyPlacementPreset(original, 'front', { model: '__mixed__', placementMode: 'corners' }, room);
  const [left, right] = placed.map(inst => inside(inst));
  close(placed[0].position.x - left.halfX, 0.01);
  close(room.widthM - placed[1].position.x - right.halfX, 0.01);
  close(placed[0].position.y - left.halfY, 0.01);
  close(placed[1].position.y - right.halfY, 0.01);
  const reopened = JSON.parse(JSON.stringify(placed));
  assert.deepEqual(bassInputAdapter(reopened).map(({ x, y }) => ({ x, y })), placed.map(inst => inst.position));
});

test('manual movement persists and a larger product only clamps when necessary', () => {
  const start = applyCountChange([], 'front', 1, { model: 'SUB3-12' }, room);
  const moved = updateInstancePositionById(start, start[0].id, { x: 2, y: 3 });
  const changed = applyModelChange(moved, 'front', 'SUB4-12', room, 'horizontal');
  assert.deepEqual(changed[0].position, { x: 2, y: 3 });
  const nearWall = updateInstancePositionById(start, start[0].id, { x: 0.4, y: 2 });
  const larger = applyModelChange(nearWall, 'front', 'SUB4-12', room, 'horizontal');
  inside(larger[0], 'horizontal');
  assert.equal(larger[0].position.y, 2);
});

test('new projector prefers 100 mm rear clearance and keeps manual positions on reopen', () => {
  assert.equal(initialProjectorRearCentreY(6, 0.52), 5.64);
  close(initialProjectorRearCentreY(0.57, 0.52), 0.26);
  for (const depth of [0.517, 0.68]) {
    const projector = sanitizeProjectorElement({ type: 'projector', x_lens_m: 2, z_lens_m: 2, body_depth_m: depth }, room);
    projector.y_lens_m = initialProjectorRearCentreY(room.lengthM, projector.body_depth_m);
    const reopened = sanitizeProjectorElement(JSON.parse(JSON.stringify(projector)), room);
    const position = resolveProjectorPosition([reopened], room);
    const clearance = room.lengthM - position.bodyRearY;
    assert.ok(clearance >= 0.10 && clearance < 0.11);
    assert.equal(sanitizeProjectorElement({ ...reopened, y_lens_m: 5.72 }, room).y_lens_m, 5.72);
    assert.equal(sanitizeProjectorElement({ ...reopened, y_lens_m: 7 }, room).y_lens_m, 7);
  }
});
