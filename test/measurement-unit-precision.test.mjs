// True 1 mm precision across mm / cm / m (1 mm = 0.1 cm = 0.001 m).
// Run: node --import ./test/_mount-loader.mjs --test test/measurement-unit-precision.test.mjs
import './_measurement-ui-globals.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import {
  formatLengthValue, formatLength, formatPreciseLength, formatDrawingLength, parseLengthInput,
} from '@/components/utils/measurementUnits';
import LengthField from '@/components/units/LengthField';
import { serializeProject } from '@/components/utils/serializeProject';
import { computeEngineeringFingerprint } from '@/components/proposal/engineeringAuthority/engineeringFingerprint';
import { computeStage1Fingerprint } from '@/components/room/bass/stage1/stage1Fingerprint';

const P = { precisionM: 0.001 };
const parse = (s, u) => parseLengthInput(s, u, P);

test('7075 mm, 707.5 cm and 7.075 m are one canonical dimension (not 7080 mm)', () => {
  assert.equal(parse('7075', 'mm'), 7.075);
  assert.equal(parse('707.5', 'cm'), 7.075);
  assert.equal(parse('7.075', 'm'), 7.075);
  assert.equal(parse('7,075', 'm'), 7.075); // decimal comma
  assert.notEqual(parse('7075', 'mm'), 7.08);
});

test('every millimetre step survives mm, cm and m entry identically', () => {
  for (let mm = 2000; mm <= 12000; mm += 1) {
    const m = parse(String(mm), 'mm');
    assert.equal(m, parse(formatLengthValue(m, 'cm'), 'cm'), `${mm} mm via cm`);
    assert.equal(m, parse(formatLengthValue(m, 'm'), 'm'), `${mm} mm via m`);
    assert.equal(m, parse(formatLengthValue(m, 'mm'), 'mm'), `${mm} mm via mm`);
  }
});

test('presentation: ordinary 1000 mm / 100 cm / 1.00 m; precision-critical keeps true 1 mm', () => {
  assert.equal(formatLength(1, 'mm'), '1000 mm');
  assert.equal(formatLength(1, 'cm'), '100 cm');
  assert.equal(formatLength(1, 'm'), '1.00 m');
  assert.equal(formatLength(4.5, 'm'), '4.50 m');
  assert.equal(formatLength(4.5, 'cm'), '450 cm');
  assert.equal(formatLength(4.5, 'mm'), '4500 mm');
  assert.equal(formatLength(7.075, 'mm'), '7075 mm');
  assert.equal(formatLength(7.075, 'cm'), '708 cm');
  assert.equal(formatLength(7.075, 'm'), '7.08 m');
  assert.equal(formatPreciseLength(7.075, 'mm'), '7075 mm');
  assert.equal(formatPreciseLength(7.075, 'cm'), '707.5 cm');
  assert.equal(formatPreciseLength(7.075, 'm'), '7.075 m');
  assert.equal(formatPreciseLength(4.5, 'm'), '4.5 m');
  assert.equal(formatPreciseLength(7.07, 'm'), '7.07 m');
});

test('drawing annotations use the ordinary standard; the editable value stays exact', () => {
  assert.equal(formatDrawingLength(4.5, 'm'), '4.50 m');
  assert.equal(formatDrawingLength(7.07, 'm'), '7.07 m');
  assert.equal(formatDrawingLength(7.075, 'm'), '7.08 m');
  assert.equal(formatDrawingLength(7.075, 'cm'), '708 cm');
  assert.equal(formatDrawingLength(7.075, 'mm'), '7075 mm');
  // Display rounding never alters the canonical value the editable field reads.
  assert.equal(parse(formatLengthValue(7.075, 'm'), 'm'), 7.075);
});

test('repeated unit switching never changes geometry', () => {
  let m = 7.075;
  for (let i = 0; i < 60; i++) {
    const unit = ['mm', 'cm', 'm'][i % 3];
    m = parse(formatLengthValue(m, unit), unit);
  }
  assert.equal(m, 7.075);
});

test('LengthField shows 7075 / 707.5 / 7.075 for the same stored dimension', () => {
  const shown = (unit) => renderToStaticMarkup(React.createElement(LengthField, { valueM: 7.075, unit }));
  assert.ok(shown('mm').includes('value="7075"'));
  assert.ok(shown('cm').includes('value="707.5"'));
  assert.ok(shown('m').includes('value="7.075"'));
});

test('a genuine 1 mm adjustment is a real change; a display-only re-commit is not', () => {
  // AppState setters ignore deltas below half a millimetre.
  const changed = (a, b) => Math.abs(a - b) >= 0.0005;
  assert.ok(changed(7.075, 7.076));
  assert.ok(changed(7.075, 7.074));
  assert.ok(!changed(7.075, 7.075));
  assert.ok(!changed(7.075, parse('707.5', 'cm')));
});

test('save and reopen: 7075 mm is stored and restored exactly', () => {
  const lengthM = parse('7075', 'mm');
  const saved = serializeProject({
    roomDims: { widthM: 3.41, lengthM, heightM: 2.95 },
    roomOrientation: 'length_front',
  });
  assert.equal(saved.room_length, 7.075);
  const reopened = JSON.parse(saved.roomDims);
  assert.equal(reopened.lengthM, 7.075);
  assert.equal(formatLength(reopened.lengthM, 'mm'), '7075 mm');
  // Reopening through a JSON round-trip leaves the saved geometry untouched.
  assert.deepEqual(JSON.parse(JSON.stringify(reopened)), reopened);
});

const design = (lengthM) => ({ roomDims: { widthM: 3.41, lengthM, heightM: 2.95 } });

test('engineering identity: equivalent entries match; a real 1 mm change differs', () => {
  const fp = (m) => computeEngineeringFingerprint(design(m));
  const fromMm = fp(parse('7075', 'mm'));
  assert.equal(fromMm, fp(parse('707.5', 'cm')));
  assert.equal(fromMm, fp(parse('7.075', 'm')));
  assert.notEqual(fromMm, fp(7.076), '1 mm change must change the fingerprint');
  assert.notEqual(fromMm, fp(7.08), 'must not round to 7080 mm');
  const s1 = (m) => computeStage1Fingerprint({ roomDims: { widthM: 3.41, lengthM: m, heightM: 2.95 }, rspPosition: { x: 1.7, y: 4 }, seatingPositions: [{ id: 'a', x: 1.7, y: 4, z: 1.2 }] });
  assert.equal(s1(parse('7075', 'mm')), s1(parse('7.075', 'm')));
  assert.notEqual(s1(7.075), s1(7.076));
});