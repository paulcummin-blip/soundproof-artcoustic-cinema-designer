// REPORT-03B: canonical unscaled print geometry in the Technical Report capture,
// the failure-stage classification, and the single retry. Every record is fictional.
// Run with: node --experimental-vm-modules --test test/report03b-capture-geometry.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import {
  CSS_PX_PER_MM, measurePageLayoutMm, normaliseCapturePresentation, pageFitFailures, presentationScaleOf,
} from '../src/components/library/captureGeometry.js';
import {
  hasPdfCreationFailure, isPdfCreationFailure, monitorFailureFor, retryLabelForFailure,
} from '../src/components/report/client/reportFailureStage.js';
import { resolveReportExportStage } from '../src/components/report/client/reportExportStage.js';
import { boundedExportRead } from '../src/components/library/issuedDocument/issuedExportDurability.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const PAPER = { widthMm: 186, heightMm: 273 };       // A4 less the 12 mm page margin
const TOLERANCE_MM = 2;                                // unchanged from compositionCapture.js
const SCALING = 1.17647;                               // the reproduced presentation scaling (1 / 0.85)

// A page frame as the capture sees it: laid out at one size, drawn at another.
function frame(layoutMmW, layoutMmH, scale = 1) {
  const w = layoutMmW * CSS_PX_PER_MM;
  const h = layoutMmH * CSS_PX_PER_MM;
  return { offsetWidth: Math.round(w), offsetHeight: Math.round(h), getBoundingClientRect: () => ({ width: w * scale, height: h * scale }) };
}
const sizesOf = (frames) => frames.map((f, i) => ({ page: i + 1, ...measurePageLayoutMm(f) }));

test('the reproduced 1.17647x presentation scaling no longer rejects a correctly composed page', () => {
  const page = frame(186, 273, SCALING);
  assert.ok(Math.abs(presentationScaleOf(page).x - SCALING) < 0.001);
  const measured = measurePageLayoutMm(page);
  assert.ok(Math.abs(measured.widthMm - 186) < 0.2 && Math.abs(measured.heightMm - 273) < 0.2);
  assert.ok(measured.renderedWidthMm > PAPER.widthMm + TOLERANCE_MM, 'the old rectangle measurement would have rejected it');
  assert.deepEqual(pageFitFailures(sizesOf([page, page, page]), PAPER, TOLERANCE_MM), []);
});

test('genuine content overflow is still rejected, with or without scaling, at the unchanged 2 mm tolerance', () => {
  assert.deepEqual(pageFitFailures(sizesOf([frame(186, 274.9)]), PAPER, TOLERANCE_MM), [], 'inside the tolerance');
  const over = pageFitFailures(sizesOf([frame(186, 273), frame(186, 276.5)]), PAPER, TOLERANCE_MM);
  assert.equal(over.length, 1);
  assert.equal(over[0].page, 2);
  assert.ok(over[0].overHeightMm > 3 && over[0].overHeightMm < 4);
  assert.equal(pageFitFailures(sizesOf([frame(190.5, 273)]), PAPER, TOLERANCE_MM).length, 1, 'too wide');
  assert.equal(pageFitFailures(sizesOf([frame(186, 276.5, SCALING)]), PAPER, TOLERANCE_MM).length, 1, 'overflow under scaling is still overflow');
});

test('a normally rendered report (no presentation scaling) is accepted page for page', () => {
  const pages = [frame(186, 273), frame(186, 272.4), frame(185.6, 273)];
  assert.ok(pages.every((page) => Math.abs(presentationScaleOf(page).x - 1) < 0.001));
  assert.deepEqual(pageFitFailures(sizesOf(pages), PAPER, TOLERANCE_MM), []);
});

test('alternative rendering scales neither reject a correct page nor excuse a genuine overflow', () => {
  for (const scale of [0.5, 0.85, 1, 1.1, 1.25, 1.5, 2, 2.5]) {
    const good = measurePageLayoutMm(frame(186, 273, scale));
    assert.ok(Math.abs(good.widthMm - 186) < 0.2 && Math.abs(good.heightMm - 273) < 0.2, `layout size is scale-independent at ${scale}x`);
    assert.deepEqual(pageFitFailures(sizesOf([frame(186, 273, scale)]), PAPER, TOLERANCE_MM), [], `a correct page passes at ${scale}x`);
    assert.equal(pageFitFailures(sizesOf([frame(186, 276.5, scale)]), PAPER, TOLERANCE_MM).length, 1, `overflow is caught at ${scale}x`);
    assert.equal(pageFitFailures(sizesOf([frame(189, 273, scale)]), PAPER, TOLERANCE_MM).length, 1, `width overflow is caught at ${scale}x`);
  }
});

// A small element tree with computed and inline styles, in the shape the module reads.
function tree() {
  const neutral = () => ({ zoom: '1', transform: 'none', scale: 'none', translate: 'none', rotate: 'none' });
  const node = (tagName, style, parentElement = null, className = '') => {
    const el = { tagName, className, parentElement, __style: { ...neutral(), ...style }, touched: [] };
    el.style = { setProperty(property, value) { el.touched.push(property); el.__style[property] = value; } };
    return el;
  };
  const html = node('HTML', {});
  const body = node('BODY', { zoom: '1.17647' }, html);
  const root = node('DIV', { transform: 'scale(1.17647)' }, body, 'client-report-print-root');
  const wrapper = node('DIV', { zoom: '1.17647' }, root, 'wrapper');
  const page = node('DIV', { transform: 'scale(0.9)' }, wrapper, 'client-report-page'); // an intentional transform
  const inner = node('SVG', { transform: 'rotate(10deg)' }, page);
  const scope = {
    body, documentElement: html,
    querySelectorAll: () => [page],
  };
  const view = { getComputedStyle: (el) => el.__style };
  for (const el of [html, body, root, wrapper, page, inner]) el.ownerDocument = { defaultView: view };
  return { scope, html, body, root, wrapper, page, inner };
}

test('presentation scaling is cleared on page-frame ancestors only; frames and their drawings are untouched', () => {
  const t = tree();
  const result = normaliseCapturePresentation(t.scope, '.client-report-page');
  assert.equal(result.cleared, 3, 'body, report root and wrapper');
  for (const el of [t.body, t.root, t.wrapper]) {
    assert.equal(el.__style.zoom, '1');
    assert.equal(el.__style.transform, 'none');
  }
  assert.deepEqual(t.page.touched, [], 'the page frame is never modified');
  assert.deepEqual(t.inner.touched, [], 'drawings inside a page keep their own transforms');
  assert.equal(t.page.__style.transform, 'scale(0.9)');
  assert.equal(normaliseCapturePresentation(t.scope, '.client-report-page').cleared, 0, 'idempotent');
});

test('no inverse correction factor is applied: layout sizes are reported exactly as laid out', () => {
  const sizes = sizesOf([frame(186, 273, SCALING)]);
  assert.ok(Math.abs(sizes[0].widthMm - 186) < 0.2);
  const source = read('src/components/library/captureGeometry.js');
  assert.doesNotMatch(source, /1\.17647|0\.85|\/ *scale\b/);
});

test('the capture uses layout geometry at the unchanged tolerance, and leaves proposal packs alone', () => {
  const capture = read('src/components/library/compositionCapture.js');
  assert.match(capture, /const FIT_TOLERANCE_MM = 2;/);
  assert.match(capture, /pageFitFailures\(pageSizes, paper, FIT_TOLERANCE_MM\)/);
  assert.match(capture, /measurePageLayoutMm\(page\)/);
  assert.doesNotMatch(capture, /function pageSizeMm/);
  assert.match(capture, /scope\.querySelector\('\.proposal-print-portal'\)\s*\? null\s*: normaliseCapturePresentation/);
  assert.match(capture, /Page \$\{oversized\.page\} does not fit the printed page area/);
  // Normalisation runs before logo sizing, pagination and any measurement.
  assert.ok(capture.indexOf('normaliseCapturePresentation(scope') < capture.indexOf('applyPrintHeaderLogoSizing(scope)'));
});

test('PDF creation and storage failures are classified, reported and labelled by the step that failed', () => {
  for (const stage of ['identity', 'composition', 'capture']) assert.equal(isPdfCreationFailure({ stage }), true);
  for (const stage of ['storage_upload', 'asset_record', 'unknown', null]) assert.equal(isPdfCreationFailure({ stage }), false);
  assert.equal(retryLabelForFailure({ stage: 'capture' }), 'Retry PDF creation');
  assert.equal(retryLabelForFailure({ stage: 'storage_upload' }), 'Retry storage');
  assert.deepEqual(monitorFailureFor({ stage: 'capture' }, 'technical_report'),
    { error_code: 'EXPORT_FAILED', diagnostic_summary: 'PDF creation failed.', document_kind: 'technical_report', failure_stage: 'generation' });
  const storage = monitorFailureFor({ stage: 'storage_upload' }, 'technical_report');
  assert.equal(storage.error_code, 'STORAGE_FAILED');
  assert.ok(!('failure_stage' in storage), 'a storage failure leaves the stage to the durable receipts');
  assert.equal(hasPdfCreationFailure([{ stage: 'asset_record' }, { stage: 'capture' }]), true);
  assert.equal(resolveReportExportStage({ progress: { stage: 'upload' }, publicationStatus: 'incomplete', failures: [{ stage: 'capture' }] }).activeStep, 1);
  assert.equal(resolveReportExportStage({ progress: { stage: 'upload' }, publicationStatus: 'incomplete', failures: [{ stage: 'storage_upload' }] }).activeStep, 2);
  assert.equal(resolveReportExportStage({ progress: null, publicationStatus: 'incomplete' }).activeStep, 2, 'unchanged without a stage');
});

async function loadModule(path, mocks, globals = {}) {
  const context = vm.createContext({ console, setTimeout, clearTimeout, ...globals });
  const source = new vm.SourceTextModule(read(path), { context });
  await source.link((specifier) => {
    assert.ok(specifier in mocks, `Unmocked dependency: ${specifier}`);
    const values = mocks[specifier];
    return new vm.SyntheticModule(Object.keys(values), function () { for (const [k, v] of Object.entries(values)) this.setExport(k, v); }, { context });
  });
  await source.evaluate();
  return source.namespace;
}

function publicationModule({ store, retry }) {
  return loadModule('src/components/report/projectReport/storeProjectReportPublication.js', {
    '@/components/library/issuedDocument/issuedExportDurability': { boundedExportRead },
    '@/components/library/issuedDocument/recordIssuedExport': { storeIssuedDocument: store, retryIssuedExportStorage: retry },
    '@/components/library/issuedDocument/pendingIssuedExportStore': {
      clearPendingExport() {}, pendingExportKey: () => 'key', peekPendingExport: () => globalThis.__held || null,
    },
    '@/components/report/speakerDesign/ensureSpeakerDesignForVersion': { ensureSpeakerDesignForVersion: async () => ({ status: 'stored' }) },
    '@/components/library/issuedDocument/exportStorageFailure': { asExportStorageError: (e) => e, buildExportStorageDiagnostic: (x) => x },
    '@/components/library/issuedDocument/exportStorageDiagnosticLog': { writeExportStorageDiagnostic() {} },
    '@/components/proposal/sourceAuthority/reportSourceSignal': { notifyReportSourceStored() {} },
  });
}
const failure = (stage, message = 'Failed.') => Object.assign(new Error(message), { stage, detail: message });
const identity = { projectId: 'p1', versionId: 'v1', documentType: 'project', filename: 'Audit' };

test('a capture failure carries its stage; a retry recreates the PDF from the same held snapshot, once', async () => {
  const snapshot = { nodeHtml: '<div>saved report</div>' };
  const seen = [];
  const mod = await publicationModule({
    store: async ({ snapshot: used }) => { seen.push(used); throw failure('capture', 'Page 3 does not fit the printed page area'); },
    retry: async () => { throw new Error('a held PDF must not be used when none exists'); },
  });
  const first = await mod.storeProjectReportPublication({ reportIdentity: identity, reportSnapshot: snapshot });
  assert.equal(first.complete, false);
  assert.equal(first.failed[0].stage, 'capture');
  globalThis.__held = null;
  const retried = await mod.retryPublicationDocument({ key: 'project_report', reportIdentity: identity, reportSnapshot: snapshot });
  assert.equal(retried.ok, false);
  assert.equal(retried.stage, 'capture');
  assert.equal(seen.length, 2);
  assert.ok(seen.every((used) => used === snapshot), 'the held composition of the existing saved report is reused, never rebuilt');
});

test('a held PDF is stored again, never recreated, and a failure there is a storage failure', async () => {
  let captures = 0; let retries = 0;
  globalThis.__held = { blob: {}, issued: { versionId: 'v1' } };
  const mod = await publicationModule({
    store: async () => { captures++; },
    retry: async () => { retries++; return { ok: false, reason: 'Storage refused.' }; },
  });
  const result = await mod.retryPublicationDocument({ key: 'project_report', reportIdentity: identity, reportSnapshot: { nodeHtml: 'x' } });
  globalThis.__held = null;
  assert.equal(captures, 0);
  assert.equal(retries, 1);
  assert.equal(result.stage, 'storage_upload');
});

async function hookFixture({ store, retry }) {
  const values = [];
  const calls = [];
  const useState = (value) => { const i = values.length; values.push(value); return [value, (next) => { values[i] = typeof next === 'function' ? next(values[i]) : next; }]; };
  const mod = await loadModule('src/components/report/client/useClientReportPdfExport.js', {
    './verifyTechnicalAppendix': { verifyTechnicalAppendix() {} },
    '@/components/state/documentEditingAuthority': { documentEditingFields: () => ({}) },
    react: { useState, useSyncExternalStore: (s, g) => g(), useCallback: (fn) => fn, useRef: (v) => ({ current: v }), useEffect() {} },
    '@/components/report/reportPdfTitle': { buildProjectReportTitle: () => 'Technical Report' },
    '@/components/report/printDocumentTitle': { applyPrintDocumentTitle() {}, restorePrintDocumentTitle() {} },
    '@/components/report/reportPrintWindow': { findReportPrintNode: () => ({}), openReportPrintWindow: () => null, printReportInWindow: async () => ({ printed: true }), closeReportPrintWindow() {} },
    '@/components/report/printHeaderLogoSizing': { applyPrintHeaderLogoSizing() {} },
    '@/components/report/printReadiness': { PRINT_NOT_READY_MESSAGE: 'Not ready', describePrintReadinessFailure: () => 'Not ready', preparePrintDocument: async () => ({ ready: true }) },
    '@/components/library/issuedDocument/recordIssuedExport': { snapshotIssuedComposition: () => ({ nodeHtml: '<div>saved report</div>' }) },
    '@/components/report/projectReport/storeProjectReportPublication': { storeProjectReportPublication: store, retryPublicationDocument: retry, PUBLICATION_DOCUMENT: { PROJECT_REPORT: 'project_report', SPEAKER_DESIGN: 'speaker_design' } },
    './reportOperationRegistration': { ensureReportRegistration: async () => { calls.push({ action: 'ensureRegistration' }); } },
    './reportFailureStage': { monitorFailureFor },
    '@/api/base44Client': { base44: { functions: { invoke: async (name, body) => { calls.push(body); return {}; } } } },
    // REPORT-04B timing diagnostics: pass-through, so the export's own behaviour is what is tested.
    '@/components/library/exportDiagnostics': {
      beginExportDiagnostics: () => null,
      diag: { span: async (_name, fn) => fn(), spanSync: (_name, fn) => fn() },
    },
    '@/components/report/isometric/isometricReportReadinessStore': { isometricReportReady: () => true },
  }, {
    window: { addEventListener() {}, removeEventListener() {} }, document: { body: { classList: { remove() {}, add() {} } } },
    crypto: { randomUUID: () => 'op-fictional-0001' }, Image: class { set src(v) { queueMicrotask(() => this.onload()); } },
  });
  const issuedDocument = { projectId: 'p1', versionId: 'v1', documentType: 'project', issueFingerprint: 'fp1' };
  const flow = mod.useClientReportPdfExport({ activePageCount: 1, projectName: 'Audit', logoUrl: 'logo', issuedDocument });
  return { flow, values, calls };
}
const failures = (calls) => calls.filter((c) => c.action === 'fail');

test('a capture failure reaches the monitor as a generation failure, not a storage failure', async () => {
  const f = await hookFixture({
    store: async () => ({ complete: false, stored: [], failed: [{ key: 'project_report', error: 'Page 3 does not fit', stage: 'capture' }] }),
    retry: async () => ({ ok: true }),
  });
  await f.flow.handleExport({ storeOnly: true });
  assert.deepEqual(failures(f.calls).map((c) => [c.error_code, c.failure_stage]), [['EXPORT_FAILED', 'generation']]);
  assert.equal(f.values[2].status, 'incomplete');
  assert.equal(f.values[2].failed[0].stage, 'capture');
});

test('a storage failure is still reported as a storage failure', async () => {
  const f = await hookFixture({
    store: async () => ({ complete: false, stored: [], failed: [{ key: 'project_report', error: 'Upload refused', stage: 'storage_upload' }] }),
    retry: async () => ({ ok: true }),
  });
  await f.flow.handleExport({ storeOnly: true });
  assert.deepEqual(failures(f.calls).map((c) => [c.error_code, c.failure_stage]), [['STORAGE_FAILED', undefined]]);
});

test('Retry PDF creation re-registers nothing, regenerates nothing and reuses the held snapshot', async () => {
  const retried = [];
  const f = await hookFixture({
    store: async () => ({ complete: false, stored: [], failed: [{ key: 'project_report', error: 'Page 3 does not fit', stage: 'capture' }] }),
    retry: async (params) => { retried.push(params); return { ok: true }; },
  });
  await f.flow.handleExport({ storeOnly: true });
  const registrationsBefore = f.calls.filter((c) => c.action === 'ensureRegistration' || c.action === 'start').length;
  await f.flow.retryMissing('project_report');
  assert.equal(retried.length, 1);
  assert.equal(retried[0].key, 'project_report');
  assert.equal(retried[0].reportSnapshot.nodeHtml, '<div>saved report</div>', 'the snapshot taken for the first attempt');
  assert.equal(f.calls.filter((c) => c.action === 'ensureRegistration' || c.action === 'start').length, registrationsBefore, 'no second registration');
  assert.equal(f.values[2].status, 'complete');
  assert.equal(f.calls.filter((c) => c.action === 'complete').length, 1);
});

test('a failed retry keeps its stage on the one failure entry, and the page states it in one place', async () => {
  const f = await hookFixture({
    store: async () => ({ complete: false, stored: [], failed: [{ key: 'project_report', error: 'Page 3 does not fit', stage: 'capture' }] }),
    retry: async () => ({ ok: false, error: 'Page 3 still does not fit', stage: 'capture' }),
  });
  await f.flow.handleExport({ storeOnly: true });
  await f.flow.retryMissing('project_report');
  assert.equal(f.values[2].failed.length, 1);
  assert.equal(f.values[2].failed[0].stage, 'capture');
  assert.equal(failures(f.calls).at(-1).failure_stage, 'generation');

  const page = read('src/pages/RP22ClientReport.jsx');
  assert.match(page, /const panelOwnsExportFailure = /);
  assert.match(page, /generationFailed && panelOwnsExportFailure \? null/);
  assert.doesNotMatch(page, /\{exportError && \(/, 'no inline repeat of the export message');
  assert.equal((page.match(/<ReportExportProgressPanel/g) || []).length, 1);
});