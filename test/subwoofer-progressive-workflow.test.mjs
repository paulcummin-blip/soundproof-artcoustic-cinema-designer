// Progressive Subwoofer Design workflow: section availability, one-line
// summaries and the optimisation statement are presentation rules only.
// Run: node src/test/_p7-run.mjs test/subwoofer-progressive-workflow.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  SECTION, SECTION_STATE, resolveSectionStates, hasInstalledLayout, productsSelected,
  describeLayout, describeSelection, describeOptimisation, isOptimisationApplied,
} from '../src/components/room/bass/bda/progressiveWorkflow.js';

const sub = (group = 'front', model = null, extra = {}) => ({
  enabled: true, group, model, position: { x: 1, y: 0.2 }, ...extra,
});

test('a design with no subwoofers offers only the layout section', () => {
  const states = resolveSectionStates({ instances: [] });
  assert.equal(states[SECTION.LAYOUT], SECTION_STATE.ACTIVE);
  assert.equal(states[SECTION.SELECTION], SECTION_STATE.LOCKED);
  assert.equal(states[SECTION.PERFORMANCE], SECTION_STATE.LOCKED);
});

test('an installed layout unlocks Selection and Bass Performance before any product is chosen', () => {
  const states = resolveSectionStates({ instances: [sub('front'), sub('rear')] });
  assert.equal(states[SECTION.LAYOUT], SECTION_STATE.COMPLETE);
  assert.equal(states[SECTION.SELECTION], SECTION_STATE.ACTIVE);
  // The live room response depends on geometry alone, so performance is
  // available before the products or a formal RP22 result exist.
  assert.equal(states[SECTION.PERFORMANCE], SECTION_STATE.ACTIVE);
});

test('a manually established layout unlocks the dependent sections exactly like an applied one', () => {
  const manual = [sub('front', null), sub('front', null)];
  assert.equal(hasInstalledLayout(manual), true);
  assert.equal(productsSelected(manual), false);
  assert.equal(resolveSectionStates({ instances: manual })[SECTION.SELECTION], SECTION_STATE.ACTIVE);
});

test('selected products complete Selection', () => {
  const states = resolveSectionStates({ instances: [sub('front', 'sub3-12'), sub('rear', 'sub3-12')] });
  assert.equal(states[SECTION.SELECTION], SECTION_STATE.COMPLETE);
  assert.equal(states[SECTION.PERFORMANCE], SECTION_STATE.ACTIVE);
});

test('a disabled cabinet does not count towards the layout or the products', () => {
  const instances = [sub('front', 'sub3-12'), sub('rear', null, { enabled: false })];
  assert.equal(productsSelected(instances), true);
  assert.equal(describeLayout(instances), '1 subwoofer · Front wall placement');
});

test('the layout summary states the quantity and the placement', () => {
  assert.equal(describeLayout([]), null);
  assert.equal(describeLayout([sub('front')]), '1 subwoofer · Front wall placement');
  assert.equal(describeLayout([sub('rear'), sub('rear')]), '2 subwoofers · Rear wall placement');
  assert.equal(describeLayout([sub('front'), sub('rear')]), '2 subwoofers · Front and rear placement');
  assert.equal(describeLayout([sub('left'), sub('right')]), '2 subwoofers · Side wall placement');
  assert.equal(describeLayout([sub('left'), sub('front')]), '2 subwoofers · Wall placement');
});

test('the selection summary states each model with its quantity', () => {
  assert.equal(describeSelection([sub('front')]), null);
  assert.equal(describeSelection([sub('front', 'sub3-12'), sub('rear', 'sub3-12')]), '2 × SUB3-12');
  assert.equal(
    describeSelection([sub('front', 'sub3-12'), sub('rear', 'sub3-12'), sub('front', 'sub2-12')]),
    '2 × SUB3-12 + 1 × SUB2-12',
  );
});

test('the optimisation statement distinguishes predicted performance from applied settings', () => {
  assert.match(describeOptimisation({ running: true }).headline, /optimising/);
  const applied = describeOptimisation({ planStatus: 'current', applied: true });
  assert.equal(applied.headline, 'Optimised by ADI');
  assert.match(applied.detail, /applied to this design/);
  assert.equal(applied.applied, true);
  const predicted = describeOptimisation({ planStatus: 'current', applied: false });
  assert.equal(predicted.headline, 'Optimised by ADI');
  assert.match(predicted.detail, /Predicted/);
  assert.equal(predicted.applied, false);
  assert.match(describeOptimisation({ planStatus: 'no_useful_improvement' }).detail, /No calibration change/);
  assert.match(describeOptimisation({ planStatus: 'absent' }).headline, /automatically/);
});

test('applied optimisation is read from the saved decision, never inferred from the levels', () => {
  assert.equal(isOptimisationApplied(null), false);
  assert.equal(isOptimisationApplied({ status: 'current' }), false);
  assert.equal(isOptimisationApplied({ decisionApplied: true }), true);
  assert.equal(isOptimisationApplied({ appliedVerified: true }), true);
  assert.equal(isOptimisationApplied({ appliedLeverKeys: ['gain'] }), true);
  assert.equal(isOptimisationApplied({ appliedLeverKeys: [] }), false);
});