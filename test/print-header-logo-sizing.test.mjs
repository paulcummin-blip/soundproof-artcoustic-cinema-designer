// test/print-header-logo-sizing.test.mjs
//
// REPORT-05D.1. Proves applyPrintHeaderLogoSizing sizes the Sound Proof logo to
// exactly the rendered width of the FIRST strapline ("Professional Home Cinema
// Engineering") — the branding block's width authority — preserving the logo's
// fixed aspect ratio for the height. The second line sits smaller beneath it.
//
// A minimal DOM mock stands in for the print window's document: the strapline
// span reports a rendered width, and the helper sets the logo's inline width
// and height from it. No jsdom is required.

import { test } from 'vitest';
import assert from 'node:assert/strict';
import { applyPrintHeaderLogoSizing } from '../src/components/report/printHeaderLogoSizing.js';
import { REPORT_BRANDING, REPORT_PRINT_HEADER } from '../src/components/report/reportPrintHeader.js';

function makeFakeDoc({ straplineWidth }) {
  const logo = {
    tagName: 'IMG',
    style: {},
  };
  const span = {
    getBoundingClientRect: () => ({ width: straplineWidth }),
    cloneNode: () => ({ style: {} }),
  };
  const firstLine = {
    querySelector: (sel) => (sel === 'span' ? span : null),
  };
  const header = {
    children: [logo],
    querySelector: (sel) => {
      if (sel === '.sound-proof-print-header__strapline') return firstLine;
      return null;
    },
  };
  return {
    documentElement: {},
    querySelector: (sel) => (sel === '.sound-proof-print-header' ? header : null),
    _logo: logo,
    _span: span,
  };
}

test('logo width equals the first strapline width (1:1)', () => {
  const doc = makeFakeDoc({ straplineWidth: 515 });
  const ok = applyPrintHeaderLogoSizing(doc);
  assert.equal(ok, true);
  assert.equal(doc._logo.style.width, '515px', 'logo width is the first strapline width');
  const aspect = REPORT_PRINT_HEADER.logoAspectRatio;
  assert.equal(doc._logo.style.height, `${515 / aspect}px`, 'height preserves the logo aspect ratio');
  assert.equal(doc._logo.style.maxWidth, 'none');
});

test('the width ratio is exactly 1:1 for any strapline width', () => {
  for (const w of [300, 405, 515, 720]) {
    const doc = makeFakeDoc({ straplineWidth: w });
    applyPrintHeaderLogoSizing(doc);
    const logoWidth = parseFloat(doc._logo.style.width);
    const ratio = logoWidth / w;
    assert.ok(Math.abs(ratio - 1) < 0.001, `logo/strapline ratio is 1:1 at ${w}px (got ${ratio})`);
  }
});

test('returns false and leaves the logo untouched when there is no header', () => {
  const doc = { querySelector: () => null };
  assert.equal(applyPrintHeaderLogoSizing(doc), false);
});

test('returns false when the strapline width is not measurable', () => {
  const doc = makeFakeDoc({ straplineWidth: 0 });
  assert.equal(applyPrintHeaderLogoSizing(doc), false);
  assert.equal(doc._logo.style.width, undefined, 'logo is not sized from a zero measurement');
});

test('the branding spec states the second strapline smaller and lighter than the first', () => {
  assert.ok(REPORT_BRANDING.subSizePt < REPORT_BRANDING.titleSizePt, 'second line is smaller');
  assert.ok(REPORT_BRANDING.subWeight < REPORT_BRANDING.titleWeight, 'second line is lighter');
  assert.equal(REPORT_PRINT_HEADER.logoWidthMm, REPORT_BRANDING.logoWidthMm, 'one logo width authority');
});