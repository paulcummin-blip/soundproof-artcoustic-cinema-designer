// Completion regression for the project measurement preference: movement / description
// wording, dimension lists, drawing text and non-distance information.
// Run: node --import ./test/_mount-loader.mjs --test test/measurement-unit-completion.test.mjs
import './_measurement-ui-globals.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  formatLengthList, formatLength, formatPreciseLength, localiseLengthText, localiseLengthDeep,
  parseLengthInput, formatLengthValue,
} from '@/components/utils/measurementUnits';
import { setActiveProjectId } from '@/components/state/project-session';
import { hydrateProjectMeasurementUnit } from '@/components/state/measurementPreferenceStore';
import {
  activeLength, activeLengthMm, activeLengthList,
} from '@/components/utils/activeLengthText';
import { roomSizeStatement } from '@/components/proposal/print/proposalPackAuthority';
import { describePlacementChange } from '@/components/room/bass/optimiserPlan/placementMoveAuthority';
import { buildWhatChanged } from '@/components/room/bass/improveBassV2/improveBassV2WhatChanged';
import { buildRecommendedAction } from '@/components/recommendationEngine/recommendationAction';

const PROJECT = 'unit-completion-project';
function useUnit(unit) {
  setActiveProjectId(PROJECT);
  hydrateProjectMeasurementUnit(PROJECT, unit);
}

test('formatLengthList: one trailing unit, true 1 mm precision, identical canonical value in every unit', () => {
  const dims = [7.075, 3.41, 2.95];
  assert.equal(formatLengthList(dims, 'm'), '7.075 × 3.41 × 2.95 m');
  assert.equal(formatLengthList(dims, 'cm'), '707.5 × 341 × 295 cm');
  assert.equal(formatLengthList(dims, 'mm'), '7075 × 3410 × 2950 mm');
  assert.equal(formatLengthList([7.075, NaN, 2], 'm'), '');
  assert.equal(formatLengthList([], 'm'), '');
});

test('equivalent entries in mm, cm and m resolve to the identical canonical geometry', () => {
  const P = { precisionM: 0.001 };
  const a = parseLengthInput('7075', 'mm', P);
  const b = parseLengthInput('707.5', 'cm', P);
  const c = parseLengthInput('7.075', 'm', P);
  assert.equal(a, 7.075);
  assert.equal(b, a);
  assert.equal(c, a);
  for (const unit of ['mm', 'cm', 'm']) {
    assert.equal(parseLengthInput(formatLengthValue(a, unit), unit, P), a, unit);
  }
});

test('movement wording follows the project unit and is converted exactly once', () => {
  const change = { distanceMm: 250, direction: 'towards the front wall' };
  useUnit('mm');
  assert.equal(activeLengthMm(250), '250 mm');
  assert.ok(describePlacementChange(change).includes('250 mm'));
  useUnit('cm');
  assert.equal(activeLengthMm(250), '25 cm');
  assert.ok(describePlacementChange(change).includes('25 cm'));
  useUnit('m');
  assert.equal(activeLengthMm(250), '0.25 m');
  assert.ok(describePlacementChange(change).includes('0.25 m'));
  // True 1 mm precision is kept for a calculated movement.
  useUnit('cm');
  assert.equal(activeLengthMm(1234), '123.4 cm');
  useUnit('m');
  assert.equal(activeLengthMm(1234), '1.234 m');
  // The same movement is never converted twice: rendering the text again leaves it unchanged.
  const once = describePlacementChange(change);
  assert.equal(localiseLengthText(once, 'm'), once);
});

test('Improve Bass "what changed" converts distances only', () => {
  const snapshot = { positions: [{ x: 1, y: 1 }], tuning: [] };
  const winner = { coordinates: [{ x: 1, y: 1.5 }, { x: 2, y: 3 }], appliedTuning: [] };
  useUnit('mm');
  const mm = buildWhatChanged(snapshot, winner).designChanges.join(' | ');
  assert.match(mm, /by 500 mm/);
  assert.match(mm, /added at 2000 mm, 3000 mm/);
  useUnit('cm');
  assert.match(buildWhatChanged(snapshot, winner).designChanges.join(' | '), /by 50 cm/);
  useUnit('m');
  assert.match(buildWhatChanged(snapshot, winner).designChanges.join(' | '), /by 0\.5 m/);
});

test('recommendation actions use the project unit', () => {
  const winner = { candidateKind: 'seating', seatingOffsetMm: -300 };
  const describeSeating = () => buildRecommendedAction(winner, null).description;
  useUnit('cm');
  assert.ok(describeSeating().includes('30 cm'), describeSeating());
  useUnit('mm');
  assert.ok(describeSeating().includes('300 mm'), describeSeating());
  useUnit('m');
  assert.ok(describeSeating().includes('0.3 m'), describeSeating());
});

test('localising a sentence never alters frequencies, angles, delays, SPL or area/volume', () => {
  const text = 'Move 250 mm at 63 Hz, 12.5 dB, 3 ms delay, 45° aim, 12 m² and 30 m³, 343 m/s';
  const cm = localiseLengthText(text, 'cm');
  assert.equal(cm, 'Move 25 cm at 63 Hz, 12.5 dB, 3 ms delay, 45° aim, 12 m² and 30 m³, 343 m/s');
  const deep = localiseLengthDeep({ a: [text], hz: 63, db: 12.5, nested: { ms: 3, s: '2.6 m wall' } }, 'mm');
  assert.equal(deep.hz, 63);
  assert.equal(deep.db, 12.5);
  assert.equal(deep.nested.ms, 3);
  assert.equal(deep.nested.s, '2600 mm wall');
  assert.ok(deep.a[0].includes('63 Hz') && deep.a[0].includes('12 m²') && deep.a[0].includes('343 m/s'));
});

test('ordinary display convention: 1000 mm / 100 cm / 1.00 m', () => {
  useUnit('mm'); assert.equal(activeLength(1), '1000 mm');
  useUnit('cm'); assert.equal(activeLength(1), '100 cm');
  useUnit('m'); assert.equal(activeLength(1), '1.00 m');
  assert.equal(formatPreciseLength(7.075, 'cm'), '707.5 cm');
  assert.equal(formatLength(7.075, 'mm'), '7075 mm');
});

test('proposal room size follows the project unit and keeps true 1 mm precision', () => {
  const room = { dimensions: { length_m: 7.075, width_m: 5.18, height_m: 2.8 } };
  useUnit('m'); assert.equal(roomSizeStatement(room).value, '7.075 × 5.18 × 2.8 m');
  useUnit('cm'); assert.equal(roomSizeStatement(room).value, '707.5 × 518 × 280 cm');
  useUnit('mm'); assert.equal(roomSizeStatement(room).value, '7075 × 5180 × 2800 mm');
  // Text-only fallback is re-expressed the same way.
  useUnit('cm');
  assert.equal(roomSizeStatement({ dimensions_text: '7.29m × 5.18m × 2.8m (L × W × H)' }).value, '729 × 518 × 280 cm');
});

test('changing only the unit never changes the canonical geometry or the engineering fingerprint inputs', () => {
  const geometry = { lengthM: 7.075, widthM: 3.41, heightM: 2.95, seats: [{ x: 1.234, y: 2.5 }] };
  const before = JSON.stringify(geometry);
  for (const unit of ['mm', 'cm', 'm', 'mm']) {
    useUnit(unit);
    activeLength(geometry.lengthM);
    activeLengthList([geometry.lengthM, geometry.widthM, geometry.heightM]);
    localiseLengthDeep({ text: `Move seat to ${geometry.seats[0].x} m` }, unit);
  }
  assert.equal(JSON.stringify(geometry), before);
});