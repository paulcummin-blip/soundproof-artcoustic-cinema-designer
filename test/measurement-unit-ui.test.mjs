// Focused regression for the visible mm / cm / m measurement preference.
// Run: node --import ./test/_mount-loader.mjs --test test/measurement-unit-ui.test.mjs
import './_measurement-ui-globals.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import {
  formatLengthValue, formatLength, formatDrawingLength, parseLengthInput,
} from '@/components/utils/measurementUnits';
import LengthField from '@/components/units/LengthField';
import MeasurementUnitSelector from '@/components/units/MeasurementUnitSelector';
import { mergeProjectAndVersion } from '@/lib/versionAuthority';
import {
  hydrateProjectMeasurementUnit, getProjectMeasurementUnit, setProjectMeasurementUnit,
} from '@/components/state/measurementPreferenceStore';
import { computeStage1Fingerprint } from '@/components/room/bass/stage1/stage1Fingerprint';
import { projectUpdates } from '../src/test/mocks/projectEntityMock.mjs';

// Rydal Mount: Length 7.07, Width 3.41, Height 2.95 (metres, canonical).
const RYDAL = { lengthM: 7.07, widthM: 3.41, heightM: 2.95 };
const SHOWN = {
  m: ['7.07', '3.41', '2.95'],
  cm: ['707', '341', '295'],
  mm: ['7070', '3410', '2950'],
};

test('Rydal Mount shows the same room in m, cm and mm', () => {
  for (const unit of ['m', 'cm', 'mm']) {
    assert.deepEqual(
      [RYDAL.lengthM, RYDAL.widthM, RYDAL.heightM].map((v) => formatLengthValue(v, unit)),
      SHOWN[unit], unit);
  }
});

test('the rendered field shows each value and re-derives it when the unit changes', () => {
  for (const unit of ['m', 'cm', 'mm']) {
    const html = renderToStaticMarkup(React.createElement(LengthField, { valueM: RYDAL.lengthM, unit, precisionM: 0.01 }));
    assert.ok(html.includes(`value="${SHOWN[unit][0]}"`), `${unit}: ${html}`);
  }
});

test('typing the same room in any unit resolves to identical canonical metres', () => {
  for (const unit of ['m', 'cm', 'mm']) {
    const parsed = SHOWN[unit].map((s) => parseLengthInput(s, unit, { precisionM: 0.01 }));
    assert.deepEqual(parsed, [7.07, 3.41, 2.95], unit);
  }
  // Repeated switching never accumulates drift.
  let m = RYDAL.lengthM;
  for (let i = 0; i < 30; i++) {
    const unit = ['mm', 'cm', 'm'][i % 3];
    m = parseLengthInput(formatLengthValue(m, unit), unit, { precisionM: 0.01 });
  }
  assert.equal(m, 7.07);
});

test('engineering fingerprint is identical whichever unit the room was entered in', () => {
  const seats = [{ id: 'a', x: 1.7, y: 4, z: 1.2, priority: 'primary' }];
  const rsp = { x: 1.7, y: 4 };
  const fp = (unit) => {
    const [l, w, h] = SHOWN[unit].map((s) => parseLengthInput(s, unit, { precisionM: 0.01 }));
    return computeStage1Fingerprint({ roomDims: { widthM: w, lengthM: l, heightM: h }, rspPosition: rsp, seatingPositions: seats });
  };
  assert.ok(fp('m'));
  assert.equal(fp('cm'), fp('m'));
  assert.equal(fp('mm'), fp('m'));
});

test('drawing annotations: metres keep the established style; cm and mm follow the preference', () => {
  assert.equal(formatDrawingLength(4.5, 'm'), '4.50 m');
  assert.equal(formatDrawingLength(7.07, 'cm'), '707 cm');
  assert.equal(formatDrawingLength(7.07, 'mm'), '7070 mm');
  assert.equal(formatLength(7.07, 'mm'), '7070 mm');
});

test('the selector renders mm, cm and m with the active unit checked', () => {
  const html = renderToStaticMarkup(React.createElement(MeasurementUnitSelector, { value: 'cm', onChange() {} }));
  for (const u of ['mm', 'cm', 'm']) assert.ok(html.includes(`>${u}</button>`), u);
  assert.equal((html.match(/aria-checked="true"/g) || []).length, 1);
  assert.ok(/aria-checked="true"[^>]*>cm</.test(html));
});

test('the project preference is carried into every design version and is not design state', () => {
  const project = { id: 'p1', name: 'Rydal Mount', room_width: 3.41, room_length: 7.07, room_height: 2.95, measurement_unit: 'cm' };
  for (const version of [{ id: 'v1', version_number: 1, design_state: {} }, { id: 'v2', version_number: 2, design_state: { target_spl: 105 } }]) {
    const merged = mergeProjectAndVersion(project, version);
    assert.equal(merged.measurement_unit, 'cm');
    assert.equal(version.design_state.measurement_unit, undefined);
  }
  assert.equal(mergeProjectAndVersion({ ...project, measurement_unit: undefined }, null).measurement_unit, null);
});

test('preference: restores from the saved project, saves only on an actual change, defaults to metres', async () => {
  hydrateProjectMeasurementUnit('rydal', 'cm');
  assert.equal(getProjectMeasurementUnit('rydal'), 'cm');
  hydrateProjectMeasurementUnit('legacy', undefined);
  assert.equal(getProjectMeasurementUnit('legacy'), 'm');

  const before = projectUpdates.length;
  await setProjectMeasurementUnit('rydal', 'cm');
  assert.equal(projectUpdates.length, before, 'unchanged selection writes nothing');
  await setProjectMeasurementUnit('rydal', 'mm');
  assert.equal(getProjectMeasurementUnit('rydal'), 'mm');
  assert.deepEqual(projectUpdates.slice(before).map((u) => [u.id, u.data]), [['rydal', { measurement_unit: 'mm' }]]);
  // Reopening restores the saved value.
  hydrateProjectMeasurementUnit('rydal', 'mm');
  assert.equal(getProjectMeasurementUnit('rydal'), 'mm');
});