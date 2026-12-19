import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { cand, resolveFieldStatus, fieldEvidence } from '../src/components/speakerLibrary/model/candidates.js';
import { deriveBeamwidth, thirdOctaveCentres } from '../src/components/speakerLibrary/model/polarAnalysis.js';

const polarDir = new URL('../src/components/data/polar/SpitfireCloud/', import.meta.url);

const readPlane = (name) => {
  const plane = {};
  for (const file of fs.readdirSync(new URL(`${name}/`, polarDir))) {
    if (!file.endsWith('.json')) continue;
    const stem = file.replace('.json', '');
    const angle = stem.startsWith('neg') ? -Number(stem.slice(3)) : Number(stem);
    const raw = JSON.parse(fs.readFileSync(new URL(`${name}/${file}`, polarDir), 'utf8'));
    const key = Object.keys(raw)[0];
    if (key !== undefined) plane[angle] = raw[key].map(([frequency, spl]) => ({ frequency, spl }));
  }
  return plane;
};

test('LIBRARY-02: competing values are reported, never silently resolved', () => {
  assert.equal(resolveFieldStatus([]), 'missing');
  assert.equal(resolveFieldStatus([cand('registry', 97)]), 'single');
  assert.equal(resolveFieldStatus([cand('registry', 97), cand('speakerData', 97)]), 'consistent');
  assert.equal(resolveFieldStatus([cand('registry', 97), cand('overrides', 91)]), 'conflicting');
  assert.equal(resolveFieldStatus([cand('registry', 97, { role: 'LCR' }), cand('registry', 95, { role: 'SURROUNDS' })]), 'role_specific');
  assert.equal(resolveFieldStatus([cand('registry', 97), cand('registry', 95), cand('speakerData', 97)]), 'conflicting');
  assert.equal(resolveFieldStatus([cand('speakerData', 'a'), cand('subwooferData', 'b')], { descriptive: true }), 'descriptive');
});

test('LIBRARY-02: empty values are not candidates; zero is a value', () => {
  assert.equal(cand('registry', null), null);
  assert.equal(cand('registry', undefined), null);
  assert.equal(cand('registry', NaN), null);
  assert.equal(cand('registry', 0).value, 0);
});

test('LIBRARY-02: application-stored values are never labelled manufacturer-supplied', () => {
  assert.equal(fieldEvidence([cand('registry', 1)]), 'application_stored');
  assert.equal(fieldEvidence([cand('database', 1, { evidence: 'manufacturer' })]), 'manufacturer');
  assert.equal(fieldEvidence([]), 'unavailable');
});

test('LIBRARY-02: beamwidth is derived from measured Spitfire Cloud slices without extrapolation', () => {
  const horizontal = readPlane('horizontal');
  const rows = deriveBeamwidth(horizontal);
  assert.ok(rows.length > 10);
  assert.deepEqual(thirdOctaveCentres(100, 200).map(Math.round), [125, 157, 198]);
  for (const r of rows) {
    if (r.beamwidth_deg !== null) {
      assert.ok(r.beamwidth_deg > 0 && r.beamwidth_deg <= 180 + 1e-6);
      assert.ok(r.positive_half_angle_deg <= 90 && r.negative_half_angle_deg <= 90);
    }
  }
  assert.equal(deriveBeamwidth({ 15: [{ frequency: 1000, spl: 80 }] }), null);
});