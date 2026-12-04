import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register('./_alias-loader.mjs', import.meta.url);
const {
  applyLayoutChangeInheritance, findMissingRequiredRoles, resolveInheritedSurroundModel,
} = await import('../src/components/room/placement/surroundModelInheritance.js');
const { ensureAtmosOverheads, resolveInheritedOverheadModel } =
  await import('../src/components/room/utils/dolbyHelpers.jsx');

const EVOLVE = 'evolve_2_1';
const cfg = (master = EVOLVE, extra = {}) => ({ value: { master, ...extra.value }, override: { ...extra.override } });
const roles = (list) => list.map((s) => s.role).sort();
const L = (s) => new Set(s);
const FIVE = L(['SL', 'SR']);
const SEVEN_REARS = L(['SL', 'SR', 'SBL', 'SBR']);
const SEVEN_WIDES = L(['SL', 'SR', 'LW', 'RW']);
const NINE = L(['SL', 'SR', 'SBL', 'SBR', 'LW', 'RW']);
const base = () => [
  { role: 'SL', model: EVOLVE, position: { x: 0.1, y: 2, z: 1 }, positionSource: 'user' },
  { role: 'SR', model: EVOLVE, position: { x: 4.4, y: 2, z: 1 } },
];
const run = (speakers, prevAllowed, allowed, config = cfg()) =>
  applyLayoutChangeInheritance({ speakers, prevAllowed, allowed, config });

test('5.1.4 -> 7.1.4 rears: SBL/SBR inherit the global model', () => {
  const r = run(base(), FIVE, SEVEN_REARS);
  assert.deepEqual(roles(r.speakers), ['SBL', 'SBR', 'SL', 'SR']);
  assert.equal(r.speakers.find((s) => s.role === 'SBL').model, EVOLVE);
  assert.equal(r.speakers.find((s) => s.role === 'SBR').model, EVOLVE);
});

test('5.1.4 -> 7.1.4 wides: LW/RW inherit the global model', () => {
  const r = run(base(), FIVE, SEVEN_WIDES);
  assert.equal(r.speakers.find((s) => s.role === 'LW').model, EVOLVE);
  assert.equal(r.speakers.find((s) => s.role === 'RW').model, EVOLVE);
});

test('switching rears <-> wides swaps roles, removes the old pair and populates the new one', () => {
  const withRears = run(base(), FIVE, SEVEN_REARS).speakers;
  const toWides = run(withRears, SEVEN_REARS, SEVEN_WIDES);
  assert.deepEqual(roles(toWides.speakers), ['LW', 'RW', 'SL', 'SR']);
  assert.equal(toWides.speakers.find((s) => s.role === 'LW').model, EVOLVE);
  const back = run(toWides.speakers, SEVEN_WIDES, SEVEN_REARS);
  assert.deepEqual(roles(back.speakers), ['SBL', 'SBR', 'SL', 'SR']);
});

test('7.1.4 -> 9.1.4 adds only the missing pair', () => {
  const r = run(run(base(), FIVE, SEVEN_REARS).speakers, SEVEN_REARS, NINE);
  assert.deepEqual(roles(r.speakers), ['LW', 'RW', 'SBL', 'SBR', 'SL', 'SR']);
  assert.ok(r.speakers.every((s) => s.model === EVOLVE));
});

test('reducing then increasing the channel count repopulates, retained channels untouched', () => {
  const nine = run(run(base(), FIVE, SEVEN_REARS).speakers, SEVEN_REARS, NINE).speakers;
  const down = run(nine, NINE, FIVE);
  assert.deepEqual(roles(down.speakers), ['SL', 'SR']);
  assert.equal(down.speakers[0].positionSource, 'user');
  const up = run(down.speakers, FIVE, NINE);
  assert.equal(up.speakers.length, 6);
  assert.ok(up.speakers.every((s) => s.model === EVOLVE));
});

test('individual overrides and manual positions on retained channels are preserved', () => {
  const sp = base();
  sp[0] = { ...sp[0], model: 'other_model' };
  const r = run(sp, FIVE, SEVEN_REARS);
  const sl = r.speakers.find((s) => s.role === 'SL');
  assert.equal(sl.model, 'other_model');
  assert.equal(sl, sp[0], 'retained speaker object is untouched');
  assert.equal(sl.position.x, 0.1);
});

test('a group override is used for the newly introduced group', () => {
  const config = cfg(EVOLVE, { value: { rear: 'rear_model' }, override: { rear: true } });
  const r = run(base(), FIVE, SEVEN_REARS, config);
  assert.equal(r.speakers.find((s) => s.role === 'SBL').model, 'rear_model');
  assert.equal(resolveInheritedSurroundModel('LW', config), EVOLVE);
});

test('no global model: nothing is created or assigned (unassigned state retained)', () => {
  const r = run(base(), FIVE, SEVEN_REARS, cfg('off'));
  assert.equal(r.changed, false);
  assert.equal(r.speakers.length, 2);
});

test('a role introduced as an unassigned stub receives the model; an assigned one is kept', () => {
  const sp = [...base(), { role: 'LW', model: undefined, position: null }, { role: 'RW', model: 'keep_me', position: null }];
  const r = run(sp, FIVE, SEVEN_WIDES);
  assert.equal(r.speakers.find((s) => s.role === 'LW').model, EVOLVE);
  assert.equal(r.speakers.find((s) => s.role === 'RW').model, 'keep_me');
});

test('System Health validation: missing role flagged only when a valid model is selected', () => {
  const required = L(['SL', 'SR', 'SBL', 'SBR']);
  const modelFor = (role) => resolveInheritedSurroundModel(role, cfg());
  assert.deepEqual(findMissingRequiredRoles({ speakers: base(), required, introduced: L(['SBL', 'SBR']), modelFor }), ['SBL', 'SBR']);
  const fixed = run(base(), FIVE, SEVEN_REARS).speakers;
  assert.deepEqual(findMissingRequiredRoles({ speakers: fixed, required, introduced: L(['SBL', 'SBR']), modelFor }), []);
  const off = (role) => resolveInheritedSurroundModel(role, cfg('off'));
  assert.deepEqual(findMissingRequiredRoles({ speakers: base(), required, introduced: L(['SBL', 'SBR']), modelFor: off }), []);
});

const room = { width: 4.5, length: 6, height: 2.4 };
const bed = () => [{ role: 'FL' }, { role: 'FR' }, { role: 'SL', model: EVOLVE }, { role: 'SR', model: EVOLVE }];

test('overheads: new roles inherit Overhead Model (All) and keep existing overrides', () => {
  const out = ensureAtmosOverheads({ placedSpeakers: bed(), dolbyPreset: '5.1.4', roomDimensions: room, overheadGlobalModel: 'oh_model' });
  const oh = out.filter((s) => String(s.role).startsWith('T'));
  assert.equal(oh.length, 4);
  assert.ok(oh.every((s) => s.model === 'oh_model'));
  const custom = out.map((s) => (s.role === 'TFL' ? { ...s, model: 'custom' } : s));
  const again = ensureAtmosOverheads({ placedSpeakers: custom, dolbyPreset: '5.1.6', roomDimensions: room, overheadGlobalModel: 'oh_model' });
  assert.equal(again.find((s) => s.role === 'TFL').model, 'custom');
  assert.equal(again.find((s) => s.role === 'TML').model, 'oh_model');
});

test('overheads: no global model leaves new roles Not Selected; zone overrides respected', () => {
  const out = ensureAtmosOverheads({ placedSpeakers: bed(), dolbyPreset: '5.1.4', roomDimensions: room });
  assert.ok(out.filter((s) => String(s.role).startsWith('T')).every((s) => !s.model));
  assert.equal(resolveInheritedOverheadModel('TRL', { overheadGlobalModel: 'g', overheadRearOverride: 'r', useRearGlobal: false }), 'r');
  assert.equal(resolveInheritedOverheadModel('TFL', { overheadGlobalModel: 'off' }), undefined);
});

test('overheads: removed overheads leave the design when the layout drops them', () => {
  const four = ensureAtmosOverheads({ placedSpeakers: bed(), dolbyPreset: '5.1.4', roomDimensions: room, overheadGlobalModel: 'oh' });
  const none = ensureAtmosOverheads({ placedSpeakers: four, dolbyPreset: '5.1', roomDimensions: room, overheadGlobalModel: 'oh' });
  assert.ok(none.every((s) => !String(s.role).startsWith('T')));
});