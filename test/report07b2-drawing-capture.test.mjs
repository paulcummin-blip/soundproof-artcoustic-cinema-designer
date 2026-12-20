// REPORT-07B.2 — the targeted drawing-capture correction stays local to the
// three detailed drawing sheets, and never touches any other page.
import test from 'node:test';
import assert from 'node:assert/strict';

import { rasteriseDrawingPage } from '../src/components/library/drawingCaptureRaster.js';
import {
  HIGH_RESOLUTION_CAPTURE_SCALE,
  HIGH_RESOLUTION_PAGE_IDS,
} from '../src/components/library/reportCaptureResolution.js';

test('a page that is not a detailed drawing sheet is never read', async () => {
  for (const id of ['pdf-cover', 'pdf-plan', 'pdf-elevation-section', 'pdf-p2']) {
    const page = {
      id,
      querySelectorAll() {
        throw new Error('a non-drawing page must never be measured');
      },
    };
    assert.equal(await rasteriseDrawingPage(page, {}, HIGH_RESOLUTION_CAPTURE_SCALE), 0);
  }
});

test('a drawing sheet carrying no inline SVG is left exactly as it was', async () => {
  const page = { id: HIGH_RESOLUTION_PAGE_IDS[0], querySelectorAll: () => [] };
  assert.equal(await rasteriseDrawingPage(page, { querySelectorAll: () => [] }, 3), 0);
});

test('a missing page or clone is ignored rather than captured', async () => {
  assert.equal(await rasteriseDrawingPage(null, null, 3), 0);
  assert.equal(await rasteriseDrawingPage({ id: HIGH_RESOLUTION_PAGE_IDS[0] }, null, 3), 0);
});

test('the correction reuses the approved 3x drawing-sheet scale', () => {
  assert.equal(HIGH_RESOLUTION_CAPTURE_SCALE, 3);
  assert.deepEqual([...HIGH_RESOLUTION_PAGE_IDS], [
    'pdf-elevation-front',
    'pdf-elevation-left',
    'pdf-elevation-right',
  ]);
});