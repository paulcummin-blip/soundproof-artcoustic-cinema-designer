import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { formatViewingAngle, roundViewingAngleDeg } from '../components/report/viewingAngleDisplay.js';

test('viewing angles display as whole degrees', () => {
  assert.equal(formatViewingAngle(57.3), '57°');
  assert.equal(formatViewingAngle(37.8), '38°');
  assert.equal(formatViewingAngle(70.5), '71°');
  assert.equal(formatViewingAngle(null), '—');
  assert.equal(formatViewingAngle(undefined), '—');
  assert.equal(roundViewingAngleDeg('abc'), null);
});

test('the projector panel states a recommended minimum and keeps the calculated value', () => {
  const source = fs.readFileSync('src/components/report/client/ClientScreenSeating.jsx', 'utf8');
  assert.match(source, /Recommended minimum calibrated output:/);
  assert.doesNotMatch(source, /\n\s+Minimum calibrated output:/);
  assert.match(source, /projectorLumens\.toLocaleString\("en-GB"\)/);
});

test('seat, row and overview angles are whole degrees, and grading keeps full precision', () => {
  for (const file of [
    'src/components/report/client/selectClientScreenSeating.js',
    'src/components/report/client/selectClientPerSeatPerformance.js',
    'src/components/report/technical/technicalViewingRowAuthority.js',
  ]) {
    const source = fs.readFileSync(file, 'utf8');
    assert.match(source, /formatViewingAngle\(/, file);
    assert.doesNotMatch(source, /(angle_deg\)?|[aA]ngleDeg)\.toFixed\(1\)/, file);
  }
  const overview = fs.readFileSync('src/components/report/technical/TechnicalProjectOverview.jsx', 'utf8');
  assert.match(overview, /rp23LevelForAngleDeg\(hAngle\)/, 'grading still uses the unrounded angle');
});