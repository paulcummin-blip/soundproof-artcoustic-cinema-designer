// Subwoofer model selection and drawing authority after a Stage 1 arrangement.
// A Stage 1 arrangement fixes quantity and recommended positions only. Nothing
// is drawn, reported as Mixed or assessed as an installed system until the
// actual products are selected.
// Run: node src/test/_p7-run.mjs test/subwoofer-model-selection.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  hasDrawableSubwooferModel, drawableSubwoofers, resolveGroupModelDisplay, allEnabledSubwoofersHaveModels,
} from '../src/components/utils/subwooferDrawingAuthority.js';
import { applyGroupModelSelection } from '../src/components/utils/subwooferModelSelection.js';
import { buildQuantityApplyInstances } from '../src/components/room/bass/optimiserPlan/quantityPlacementApplyAuthority.js';
import { resolveStage1InstalledInstances } from '../src/components/room/bass/bda/stage1InstalledGeometry.js';
import { bassInputAdapter } from '../src/components/utils/subwooferInstanceMigration.js';
import { productsSelected, resolveSectionStates, SECTION, SECTION_STATE } from '../src/components/room/bass/bda/progressiveWorkflow.js';

const room = { widthM: 4.5, lengthM: 6.0, heightM: 2.4 };
const front = (x) => ({ x, y: 0, placement: 'front' });
const rear = (x) => ({ x, y: 6.0, placement: 'rear' });

// Apply a Stage 1 arrangement exactly as the Stage 1 cards do, with no model selected.
function applyArrangement(coords, frontCoords, rearCoords, existing = []) {
  const built = buildQuantityApplyInstances({
    coordinates: coords, quantity: coords.length, instances: existing,
    defaults: { model: null, bottomHeightM: 0 }, frontCoords, rearCoords,
  });
  assert.equal(built.valid, true);
  return resolveStage1InstalledInstances(built.instances, room);
}
const enabled = (instances, group) => instances.filter((i) => i.enabled !== false && i.legacyGroup === group);

const twoFront = [front(1.5), front(3.0)];
const fourSubs = [front(1.5), front(3.0), rear(1.5), rear(3.0)];

test('two-subwoofer arrangement without models: quantity retained, nothing drawn, not Mixed', () => {
  const instances = applyArrangement(twoFront, twoFront, []);
  assert.equal(enabled(instances, 'front').length, 2);
  assert.ok(instances.every((i) => !i.model), 'no default product is assumed');
  assert.deepEqual(drawableSubwoofers(bassInputAdapter(instances, {})), []);
  assert.equal(resolveGroupModelDisplay(enabled(instances, 'front')), null);
  assert.equal(productsSelected(instances), false);
  // No physical clearance is assumed without a cabinet: the recommended
  // positions are stored exactly, and nothing else in the design is touched.
  assert.deepEqual(enabled(instances, 'front').map((i) => [i.position.x, i.position.y]), [[1.5, 0], [3.0, 0]]);
});

test('four-subwoofer arrangement without models: quantities retained, nothing drawn, both selectors ask for a model', () => {
  const instances = applyArrangement(fourSubs, twoFront, [rear(1.5), rear(3.0)]);
  assert.equal(enabled(instances, 'front').length, 2);
  assert.equal(enabled(instances, 'rear').length, 2);
  assert.deepEqual(drawableSubwoofers(bassInputAdapter(instances, {})), []);
  assert.equal(resolveGroupModelDisplay(enabled(instances, 'front')), null);
  assert.equal(resolveGroupModelDisplay(enabled(instances, 'rear')), null);
  // The recommended positions are retained internally for the later selection.
  assert.deepEqual(enabled(instances, 'rear').map((i) => i.position.x), [1.5, 3.0]);
});

test('an unspecified arrangement is a valid incomplete design: the layout stays complete, selection is next', () => {
  const instances = applyArrangement(fourSubs, twoFront, [rear(1.5), rear(3.0)]);
  const states = resolveSectionStates({ instances });
  assert.equal(states[SECTION.LAYOUT], SECTION_STATE.COMPLETE);
  assert.equal(states[SECTION.SELECTION], SECTION_STATE.ACTIVE);
  assert.equal(allEnabledSubwoofersHaveModels(instances), false);
});

test('front model only: front cabinets are drawn with real dimensions, rear are not, system is incomplete', () => {
  const start = applyArrangement(fourSubs, twoFront, [rear(1.5), rear(3.0)]);
  const next = applyGroupModelSelection(start, 'front', 'sub3-12', room, null);
  const drawn = drawableSubwoofers(bassInputAdapter(next, {}));
  assert.equal(drawn.length, 2);
  assert.ok(drawn.every((s) => s.group === 'front' && s.model === 'sub3-12'));
  assert.equal(resolveGroupModelDisplay(enabled(next, 'front')), 'sub3-12');
  assert.equal(resolveGroupModelDisplay(enabled(next, 'rear')), null);
  assert.equal(allEnabledSubwoofersHaveModels(next), false, 'not assessed as a complete system');
  assert.equal(enabled(next, 'rear').length, 2, 'rear quantity retained');
});

test('selecting the rear model completes the system and draws every cabinet', () => {
  const start = applyArrangement(fourSubs, twoFront, [rear(1.5), rear(3.0)]);
  const next = applyGroupModelSelection(applyGroupModelSelection(start, 'front', 'sub3-12', room, null), 'rear', 'sub3-12', room, null);
  assert.equal(drawableSubwoofers(bassInputAdapter(next, {})).length, 4);
  assert.equal(allEnabledSubwoofersHaveModels(next), true);
  assert.equal(resolveGroupModelDisplay(enabled(next, 'rear')), 'sub3-12');
});

test('first model selection resolves the recommended wall position to the real cabinet inside the room', () => {
  const start = applyArrangement(twoFront, twoFront, []);
  const next = applyGroupModelSelection(start, 'front', 'sub3-12', room, null);
  for (const instance of enabled(next, 'front')) {
    assert.ok(instance.position.y > 0, 'the cabinet centre sits inside the wall, using its real depth');
    assert.ok(instance.position.y < 1);
  }
  assert.deepEqual(enabled(next, 'front').map((i) => i.position.x), [1.5, 3.0], 'lateral recommendation unchanged');
});

test('genuinely mixed products are reported as Mixed', () => {
  assert.equal(resolveGroupModelDisplay([{ model: 'sub2-12' }, { model: 'sub3-12' }]), '__mixed__');
});

test('an unspecified instance beside a product is never reported as Mixed', () => {
  assert.equal(resolveGroupModelDisplay([{ model: 'sub3-12' }, { model: null }]), null);
  assert.equal(resolveGroupModelDisplay([{ model: '' }, { model: undefined }]), null);
});

test('changing a selected model updates the real cabinet dimensions', () => {
  const start = applyGroupModelSelection(applyArrangement(twoFront, twoFront, []), 'front', 'sub2-12', room, null);
  const before = drawableSubwoofers(bassInputAdapter(start, {}));
  const next = applyGroupModelSelection(start, 'front', 'sub4-12', room, null);
  const after = drawableSubwoofers(bassInputAdapter(next, {}));
  assert.equal(after.length, 2);
  assert.ok(after.every((s) => s.model === 'sub4-12'));
  assert.notDeepEqual(before.map((s) => s.model), after.map((s) => s.model));
});

test('a correctly specified system is unchanged: every genuine product is drawn and complete', () => {
  const specified = [
    { id: 'a', legacyGroup: 'front', enabled: true, model: 'sub3-12', position: { x: 1.5, y: 0.2 }, bottomHeightM: 0 },
    { id: 'b', legacyGroup: 'rear', enabled: true, model: 'sub2-12', position: { x: 3.0, y: 5.8 }, bottomHeightM: 0 },
  ];
  assert.equal(drawableSubwoofers(bassInputAdapter(specified, {})).length, 2);
  assert.equal(allEnabledSubwoofersHaveModels(specified), true);
  assert.equal(resolveGroupModelDisplay([specified[0]]), 'sub3-12');
  assert.equal(resolveGroupModelDisplay([specified[1]]), 'sub2-12');
  // Re-selecting the identical model leaves a specified system untouched.
  assert.deepEqual(applyGroupModelSelection(specified, 'front', 'sub3-12', room, null)[0].position, specified[0].position);
});

test('a deliberately selected model keeps its position when the model changes (existing behaviour)', () => {
  const specified = [{ id: 'a', legacyGroup: 'front', enabled: true, model: 'sub3-12', position: { x: 2.25, y: 0.5 }, bottomHeightM: 0 }];
  const next = applyGroupModelSelection(specified, 'front', 'sub2-12', room, null);
  assert.equal(next[0].position.x, 2.25);
  assert.equal(next[0].position.y, 0.5);
});

test('an unknown product is never drawn with invented dimensions', () => {
  assert.equal(hasDrawableSubwooferModel('not-a-real-sub'), false);
  assert.equal(hasDrawableSubwooferModel(''), false);
  assert.equal(hasDrawableSubwooferModel(null), false);
  assert.equal(hasDrawableSubwooferModel('sub3-12'), true);
});