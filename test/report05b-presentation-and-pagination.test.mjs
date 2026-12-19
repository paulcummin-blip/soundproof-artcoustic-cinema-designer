/**
 * REPORT-05B — whole-number results, official criteria untouched, and the
 * continuation planner that keeps every report page free of clipped content.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  roundWhole, formatReportAngle, formatReportAngleRange, formatReportDb, presentReportNumbers,
} from '../src/components/report/reportNumberPresentation.js';
import { planContinuation, clippedPages } from '../src/components/library/reportPageIntegrity.js';

test('angles and dB results are stated as whole numbers, half away from zero', () => {
  assert.equal(roundWhole(57.5), 58);
  assert.equal(roundWhole(-9.5), -10);
  assert.equal(roundWhole(0.4), 0);
  assert.equal(formatReportAngle(63.1), '63°');
  assert.equal(formatReportDb(105.4), '105 dB');
  assert.equal(formatReportAngle(null), '—');
});

test('a range whose rounded endpoints match states one value', () => {
  assert.equal(formatReportAngleRange(57.5, 57.5), '58°');
  assert.equal(formatReportAngleRange(63.1, 64.6), '63° – 65°');
  assert.equal(formatReportAngleRange(63.1, 63.4), '63°');
  assert.equal(presentReportNumbers('63.1° – 63.4°'), '63°');
  assert.equal(presentReportNumbers('63.1° – 64.6°'), '63° – 65°');
  assert.equal(presentReportNumbers('100.2 – 105.4 dB'), '100 – 105 dB');
});

test('only results carrying an angle or dB unit are rounded; other figures are untouched', () => {
  assert.equal(presentReportNumbers('105.4 dBC'), '105 dBC');
  assert.equal(presentReportNumbers('\u22129.8 dB'), '\u221210 dB');
  assert.equal(presentReportNumbers('4.5 m · 6.0 m · 2.4 m'), '4.5 m · 6.0 m · 2.4 m');
  assert.equal(presentReportNumbers('15 Hz (\u22123 dB)'), '15 Hz (\u22123 dB)');
  assert.equal(presentReportNumbers('Level 4'), 'Level 4');
  assert.equal(presentReportNumbers(null), null);
});

test('official RP22 criteria never pass through the rounding rule', () => {
  for (const file of [
    'src/components/report/technical/TechnicalRp22ParameterReferenceSection.jsx',
    'src/components/report/technical/rp22ParameterReferenceText.js',
  ]) {
    assert.doesNotMatch(fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8'), /reportNumberPresentation/, file);
  }
  const card = fs.readFileSync(new URL('../src/components/report/technical/TechnicalParameterCard.jsx', import.meta.url), 'utf8');
  assert.doesNotMatch(card, /presentReportNumbers\(\s*param\.thresholds|presentReportNumbers\(\s*threshold/);
});

test('the planner moves only whole sections and never strands a heading', () => {
  const units = [
    { bottom: 80 }, { bottom: 150 }, { bottom: 220, keepWithNext: true }, { bottom: 290 }, { bottom: 360 },
  ];
  assert.equal(planContinuation(units, 400), -1, 'a page that fits is untouched');
  assert.equal(planContinuation(units, 300), 4);
  assert.equal(planContinuation(units, 250), 2, 'the keep-with-next section travels with what it introduces');
  assert.equal(planContinuation([{ bottom: 500 }], 300), -1, 'the first section of a page is never moved away from its heading');
});

test('a clipped page is reported with its number', () => {
  const clipped = clippedPages([{ overflowMm: 0 }, { overflowMm: 12.4 }, { overflowMm: 0.3 }]);
  assert.deepEqual(clipped.map((entry) => entry.page), [2]);
});

test('every Technical Report page type declares the continuation composer', () => {
  const types = fs.readFileSync(new URL('../src/components/library/issuedDocument/issuedDocumentTypes.js', import.meta.url), 'utf8');
  const technical = types.slice(types.indexOf('[ISSUED_DOCUMENT_TYPE.TECHNICAL]: Object.freeze'));
  assert.match(technical.slice(0, 600), /pageComposer: ISSUED_DOCUMENT_PAGE_COMPOSER\.PROJECT_REPORT/);
});