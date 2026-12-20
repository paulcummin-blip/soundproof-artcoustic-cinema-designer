// REPORT-06.2 — the detailed drawing sheets are captured at a higher scale, and
// every other sheet of the report keeps the scale it has always had.
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  HIGH_RESOLUTION_CAPTURE_SCALE,
  HIGH_RESOLUTION_PAGE_IDS,
  captureScaleForPage,
  isHighResolutionPage,
} from '../src/components/library/reportCaptureResolution.js';

const page = (id) => ({ id });

test('the three elevation sheets are the high-resolution pages', () => {
  assert.deepEqual([...HIGH_RESOLUTION_PAGE_IDS], [
    'pdf-elevation-front',
    'pdf-elevation-left',
    'pdf-elevation-right',
  ]);
  for (const id of HIGH_RESOLUTION_PAGE_IDS) assert.equal(isHighResolutionPage(page(id)), true);
});

test('no other sheet of the report is raised', () => {
  for (const id of ['pdf-plan', 'pdf-parameter-p12', 'pdf-cover', '', undefined]) {
    assert.equal(isHighResolutionPage(page(id)), false);
    assert.equal(captureScaleForPage(page(id), 2), 2);
  }
});

test('an elevation sheet is captured at 3x, the report base stays 2x', () => {
  assert.equal(captureScaleForPage(page('pdf-elevation-front'), 2), HIGH_RESOLUTION_CAPTURE_SCALE);
  assert.equal(HIGH_RESOLUTION_CAPTURE_SCALE, 3);
});

test('the higher scale is never below the base scale', () => {
  assert.equal(captureScaleForPage(page('pdf-elevation-left'), 4), 4);
});

test('an A4 sheet at 3x stays inside the 16 MP capture budget', () => {
  // A4 content area in CSS pixels at 96 dpi: 186 x 272 mm.
  const widthPx = (186 / 25.4) * 96;
  const heightPx = (272 / 25.4) * 96;
  const area = widthPx * HIGH_RESOLUTION_CAPTURE_SCALE * heightPx * HIGH_RESOLUTION_CAPTURE_SCALE;
  assert.ok(area < 16 * 1024 * 1024, `3x A4 sheet is ${Math.round(area)} px`);
});