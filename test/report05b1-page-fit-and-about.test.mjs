/**
 * REPORT-05B.1 — printable-width page grid, About page pagination, and page-fit
 * evidence persisted to System Health.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { compactFit, describeFit } from '../src/components/library/pageFitEvidence.js';
import { monitorFailureFor, retryLabelForFailure } from '../src/components/report/client/reportFailureStage.js';
import { sanitizeExportDiagnostics, writeExportDiagnostics } from '../base44/shared/systemHealth/exportDiagnostics.js';
import { createExportDiagnostics } from '../src/components/library/exportDiagnostics.js';
import { describeExportTiming } from '../src/components/admin/system-health/exportTimingBrief.js';

const read = (path) => fs.readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

const CLIPPED = [{
  page: 4, direction: 'horizontal', overflowMm: 0, overflowRightMm: 15.2,
  element: 'svg.drawing', rightElement: 'svg.drawing', block: 'div.client-report-page__print-content',
  rightBlock: 'div.client-report-page__print-content', rightEdgeMm: 201.2, frameWidthMm: 186, frameHeightMm: 271,
}];

/* ── Page grid ─────────────────────────────────────────────────────────── */

test('both print layouts give the report page one column of exactly its printable width', () => {
  const css = read('src/components/report/client/ClientReportPrintStyles.jsx');
  assert.equal((css.match(/grid-template-columns: minmax\(0, 1fr\);/g) || []).length, 2);
  assert.equal((css.match(/grid-template-rows: auto 1fr;/g) || []).length, 2);
  assert.equal((css.match(/min-width: 0;\s+grid-row: 2;/g) || []).length, 2);
});

test('a drawing wider than the column is scaled down to it, and sizes its own sizing keep priority', () => {
  const css = read('src/components/report/client/ClientReportPrintStyles.jsx');
  // :where() keeps the rule at element specificity, so no drawing that sizes itself is overridden.
  assert.match(css, /:where\(body\.client-report-printing \.client-report-page__print-content\) :where\(svg, img\)\s*\{\s*max-width: 100%;/);
  assert.match(css, /:where\(\.client-report-page__print-content\) :where\(svg, img\)\s*\{\s*max-width: 100%;/);
  assert.match(css, /:where\(\.client-report-page__print-content\) img\s*\{\s*height: auto;/);
  // Nothing here resizes a drawing's height or crops it.
  assert.doesNotMatch(css, /print-content\) svg\s*\{[^}]*height/);
});

/* ── About page ────────────────────────────────────────────────────────── */

test('the Technical Report About page is a print flow with the logo introduced once; the compact page is untouched', () => {
  const page = read('src/components/report/AboutSoundProofReportPage.jsx');
  assert.match(page, /const firstOnly = compact \? \{\} : \{ "data-print-first-only": "true" \}/);
  assert.match(page, /const printFlow = compact \? \{\} : \{ "data-print-flow": "true" \}/);
  assert.match(page, /<h1\s+\{\.\.\.firstOnly\}/);
  assert.doesNotMatch(page, /data-print-heading-title/);
  assert.equal((page.match(/\{\.\.\.firstOnly\}/g) || []).length, 3);
  assert.match(page, /\{\.\.\.printFlow\}\s+html=\{copy\}/);
});

test('the composer removes first-page elements before updating any remaining continuation heading', () => {
  const composer = read('src/components/library/reportContinuationComposer.js');
  assert.match(composer, /querySelectorAll\('\[data-print-first-only\]'\)/);
  assert.match(composer, /continuationHeading\(copyHeading \|\| copy\)/);
  assert.ok(composer.indexOf("querySelectorAll('[data-print-first-only]')") < composer.indexOf('continuationHeading(copyHeading || copy)'));
  assert.match(composer, /\/\^H\[1-6\]\$\//);
  assert.doesNotMatch(composer, /\.style\.(transform|zoom|fontSize)|scale\(/);
});

/* ── System Health evidence ────────────────────────────────────────────── */

test('the page-fit measurement is compacted and stated without any report content', () => {
  const fit = compactFit(CLIPPED);
  assert.deepEqual(fit[0], {
    pg: 4, dir: 'horizontal', v10: 0, h10: 152, el: 'svg.drawing', rel: 'svg.drawing',
    blk: 'div.client-report-page__print-content', rblk: 'div.client-report-page__print-content',
    re10: 2012, fw10: 1860, fh10: 2710,
  });
  assert.equal(describeFit(fit), 'Page 4 content ran 15.2 mm past the right edge.');
  assert.equal(describeFit([]), '');
});

test('a PDF-creation failure states the page and distance on the operation record', () => {
  const failure = monitorFailureFor({ stage: 'capture' }, 'technical_report', compactFit(CLIPPED));
  assert.equal(failure.error_code, 'EXPORT_FAILED');
  assert.equal(failure.failure_stage, 'generation');
  assert.equal(failure.diagnostic_summary, 'PDF creation failed. Page 4 content ran 15.2 mm past the right edge.');
  assert.equal(monitorFailureFor({ stage: 'capture' }, 'technical_report').diagnostic_summary, 'PDF creation failed.');
  assert.equal(monitorFailureFor({ stage: 'storage_upload' }, 'technical_report', compactFit(CLIPPED)).error_code, 'STORAGE_FAILED');
});

test('the browser recorder carries the refusal in its summary and the server keeps only whitelisted fields', () => {
  const recorder = createExportDiagnostics({ observer: () => null });
  recorder.note('fit', CLIPPED);
  const snapshot = recorder.finish('failed');
  assert.equal(snapshot.fit.length, 1);

  const stored = sanitizeExportDiagnostics({ ...snapshot, fit: [{ ...snapshot.fit[0], el: 'svg <script>alert(1)</script> Client Name', secret: 'x' }, null, 'text'] });
  assert.equal(stored.fit.length, 1);
  assert.equal(stored.fit[0].pg, 4);
  assert.equal(stored.fit[0].h10, 152);
  assert.equal('secret' in stored.fit[0], false);
  assert.match(stored.fit[0].el, /^[a-zA-Z0-9_.:-]*$/);
  assert.ok(JSON.stringify(stored).length <= 7000);

  const without = sanitizeExportDiagnostics({ ...snapshot, fit: undefined });
  assert.equal('fit' in without, false);
});

test('the admin brief names the refused page and the element', () => {
  const stored = sanitizeExportDiagnostics((() => {
    const recorder = createExportDiagnostics({ observer: () => null });
    recorder.note('fit', CLIPPED);
    return recorder.finish('failed');
  })());
  const text = describeExportTiming(stored).join('\n');
  assert.match(text, /Page fit refused, page 4: 15\.2 mm past the right edge \(svg\.drawing in div\.client-report-page__print-content\)/);
});

test('a new operation record (diag_order stored as null) accepts its first diagnostics snapshot', async () => {
  const calls = [];
  const entities = { MonitoredOperation: { updateMany: async (filter, update) => { calls.push({ filter, update }); } } };
  const summary = sanitizeExportDiagnostics((() => {
    const recorder = createExportDiagnostics({ observer: () => null });
    return recorder.finish('failed');
  })());
  assert.equal(await writeExportDiagnostics(entities, { id: 'op1' }, summary), true);
  const branches = calls[0].filter.$or;
  // A record created with diag_order: null matches neither $exists:false nor $lt; the null branch is what lets it in.
  assert.ok(branches.some((branch) => Object.prototype.hasOwnProperty.call(branch, 'diag_order') && branch.diag_order === null));
  assert.ok(branches.some((branch) => branch.diag_order?.$lt > 0));
  assert.equal(calls[0].update.$set.export_diagnostics, summary);
});

/* ── Retry ─────────────────────────────────────────────────────────────── */

test('a failed PDF creation offers exactly one Retry PDF creation, owned by the progress panel', () => {
  assert.equal(retryLabelForFailure({ stage: 'capture' }), 'Retry PDF creation');
  assert.equal(retryLabelForFailure({ stage: 'storage_upload' }), 'Retry storage');
  const panel = read('src/components/report/client/ReportExportProgressPanel.jsx');
  assert.equal((panel.match(/onClick=\{\(\) => onRetryMissing\(failure\.key\)\}/g) || []).length, 1);
  const page = read('src/pages/RP22ClientReport.jsx');
  // The header button and the state panel stand down while the panel owns the failure.
  assert.match(page, /panelOwnsExportFailure \? 'Report not stored'/);
  assert.match(page, /generationFailed && panelOwnsExportFailure \? null/);
});

/* ── Temporary routes ──────────────────────────────────────────────────── */

test('no temporary diagnostic or preview route remains', () => {
  const app = read('src/App.jsx');
  assert.doesNotMatch(app, /TmpReport|tmp-report/);
  assert.equal(fs.existsSync(new URL('../src/pages/TmpReport05b1Probe.jsx', import.meta.url)), false);
  assert.equal(fs.existsSync(new URL('../src/pages/TmpReport04aPreview.jsx', import.meta.url)), false);
});