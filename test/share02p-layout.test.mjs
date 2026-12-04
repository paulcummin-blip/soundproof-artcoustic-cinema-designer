import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveStage1InstalledInstances } from '../src/components/room/bass/bda/stage1InstalledGeometry.js';
import { buildQuantityApplyInstances } from '../src/components/room/bass/optimiserPlan/quantityPlacementApplyAuthority.js';
import { inspectLayoutApplication } from '../src/components/systemHealth/subwooferLayoutDiagnostics.js';

const room = { widthM: 4.2, lengthM: 6, heightM: 2.5 };
const coordinates = [0, 6].flatMap(y => [0.084, 4.116].map(x => ({ x, y, placement: y ? 'rear' : 'front' })));

test('the hosted RP22 E candidate installs four SUB2-12 centres and retains them through serialization', () => {
  const generated = buildQuantityApplyInstances({
    coordinates, quantity: 4, instances: [], defaults: { model: 'SUB2-12' },
    frontCoords: coordinates.slice(0, 2), rearCoords: coordinates.slice(2),
  });
  assert.equal(generated.valid, true);
  const installed = resolveStage1InstalledInstances(generated.instances, room);
  const reopened = JSON.parse(JSON.stringify(installed));
  assert.equal(installed.filter(sub => sub.legacyGroup === 'front').length, 2);
  assert.equal(installed.filter(sub => sub.legacyGroup === 'rear').length, 2);
  assert.ok(installed[0].position.x > coordinates[0].x);
  assert.ok(installed[0].position.y > 0);
  assert.ok(installed[3].position.x < coordinates[3].x);
  assert.ok(installed[3].position.y < 6);
  assert.equal(inspectLayoutApplication(4, installed, reopened).outcome, 'applied_in_memory');
  assert.throws(() => resolveStage1InstalledInstances(generated.instances, { ...room, widthM: 0.1 }), /does not fit/);
});
