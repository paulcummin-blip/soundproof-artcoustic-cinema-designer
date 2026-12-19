// REPORT-03D.4: Technical Report issuance is unified. Design Review, the standalone
// Technical Report page and the legacy autoPrint=1 link all lead into the ONE
// authoritative workflow. Every record is fictional.
// Run with: node src/test/_p7-run.mjs test/report03d4-unified-technical-report-issuance.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  TECHNICAL_REPORT_ACTION,
  authoritativeTechnicalReportUrl,
  buildReportRendererUrl,
  resolveTechnicalReportAction,
} from '../src/components/report/technical/technicalReportIssuance.js';
import { WORKFLOW_STATE } from '../src/components/documentWorkflow/documentWorkflowStatus.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const P = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const V = 'bbbbbbbbbbbbbbbbbbbbbbbb';

test('a current registered report is retrieved, never regenerated', () => {
  const action = resolveTechnicalReportAction({ state: WORKFLOW_STATE.READY, hasStoredFile: true, canCreate: true });
  assert.equal(action.kind, TECHNICAL_REPORT_ACTION.RETRIEVE);
  assert.equal(action.disabled, false);
});

test('an outdated, previous, failed or missing report is never retrieved as current', () => {
  for (const state of [WORKFLOW_STATE.OUTDATED, WORKFLOW_STATE.PREVIOUS, WORKFLOW_STATE.FAILED, WORKFLOW_STATE.NOT_CREATED, null]) {
    const action = resolveTechnicalReportAction({ state, hasStoredFile: true, canCreate: true });
    assert.equal(action.kind, TECHNICAL_REPORT_ACTION.CREATE, `${state} enters the creation workflow`);
  }
  assert.equal(resolveTechnicalReportAction({ state: WORKFLOW_STATE.OUTDATED, canCreate: true }).label, 'Update Technical Report');
  assert.equal(resolveTechnicalReportAction({ state: WORKFLOW_STATE.FAILED, canCreate: true }).label, 'Retry Technical Report');
});

test('an incomplete design cannot issue: creation stays disabled', () => {
  const action = resolveTechnicalReportAction({ state: WORKFLOW_STATE.NOT_CREATED, canCreate: false });
  assert.equal(action.kind, TECHNICAL_REPORT_ACTION.CREATE);
  assert.equal(action.disabled, true);
});

test('a read-only shared project can retrieve but not create', () => {
  assert.equal(resolveTechnicalReportAction({ state: WORKFLOW_STATE.READY, hasStoredFile: true, canWrite: false }).disabled, false);
  assert.equal(resolveTechnicalReportAction({ state: WORKFLOW_STATE.NOT_CREATED, canCreate: true, canWrite: false }).disabled, true);
});

test('a running creation, an unverifiable report and a loading status offer no action', () => {
  assert.equal(resolveTechnicalReportAction({ state: WORKFLOW_STATE.GENERATING, canCreate: true }).disabled, true);
  assert.equal(resolveTechnicalReportAction({ state: WORKFLOW_STATE.VERIFICATION_UNAVAILABLE, hasStoredFile: true, canCreate: true }).disabled, true);
  assert.equal(resolveTechnicalReportAction({ state: WORKFLOW_STATE.READY, hasStoredFile: false, canCreate: true }).disabled, true);
  assert.equal(resolveTechnicalReportAction({ state: WORKFLOW_STATE.READY, hasStoredFile: true, loading: true }).disabled, true);
});

test('creation enters the same renderer workflow the Documents & Assets panel uses', () => {
  const url = buildReportRendererUrl({
    projectId: P, versionId: V, shared: true,
    updateReport: true, autoStore: true, regenerateIntent: true,
    contextRevision: 'rev1', skipQuestionIds: ['q1', 'q2'],
  });
  const [path, query] = url.split('?');
  const params = new URLSearchParams(query);
  assert.equal(path, '/RP22ClientReport');
  assert.equal(params.get('projectId'), P);
  assert.equal(params.get('versionId'), V);
  assert.equal(params.get('shared'), '1');
  assert.equal(params.get('autoStore'), '1');
  assert.equal(params.get('updateReport'), '1');
  assert.equal(params.get('regenerateIntent'), '1');
  assert.equal(params.get('ctxRev'), 'rev1');
  assert.equal(params.get('skipCtx'), 'q1,q2');
  assert.equal(params.has('autoPrint'), false, 'creation never asks for a browser print');
  const panel = read('src/components/documentWorkflow/DocumentWorkflowPanel.jsx');
  assert.match(panel, /buildReportRendererUrl\(/, 'the panel and Design Review share one builder');
});

test('the legacy autoPrint=1 URL leads only to the authoritative route, for the same version', () => {
  const url = authoritativeTechnicalReportUrl(`?projectId=${P}&versionId=${V}&autoPrint=1&autoStore=1&updateReport=1&regenerateIntent=1`, { download: true });
  const [path, query] = url.split('?');
  const params = new URLSearchParams(query);
  assert.equal(path, '/RP22ClientReport');
  assert.notEqual(path, '/RP22Report');
  assert.equal(params.get('projectId'), P);
  assert.equal(params.get('versionId'), V);
  assert.equal(params.get('autoPrint'), '1', 'retrieval of the current registered PDF only');
  for (const generation of ['autoStore', 'updateReport', 'regenerateIntent']) {
    assert.equal(params.has(generation), false, `a legacy link cannot carry ${generation}`);
  }
});

test('library, proposal and shared context survive the legacy redirect', () => {
  const url = authoritativeTechnicalReportUrl(`?projectId=${P}&versionId=${V}&shared=1&autoPrint=1`, { download: false });
  const params = new URLSearchParams(url.split('?')[1]);
  assert.equal(params.get('shared'), '1');
  assert.equal(params.has('autoPrint'), false);
});

test('Design Review no longer opens the legacy route or any browser print', () => {
  const actions = read('src/components/designreview/DesignReviewActions.jsx');
  const button = read('src/components/designreview/DesignReviewTechnicalReportButton.jsx');
  assert.doesNotMatch(actions, /REPORT_ROUTE\.TECHNICAL/);
  assert.doesNotMatch(actions, /autoPrint/);
  assert.match(actions, /DesignReviewTechnicalReportButton/);
  for (const forbidden of [/window\.print/, /openTechnicalReportPrintWindow/, /useTechnicalReportPrint/, /recordIssuedExport/, /autoPrint/]) {
    assert.doesNotMatch(button, forbidden);
  }
});

test('Design Review retrieves the same stored PDF as the Project Library, and registers nothing itself', () => {
  const button = read('src/components/designreview/DesignReviewTechnicalReportButton.jsx');
  assert.match(button, /downloadIssuedDocument\(report\.record\)/, 'the registered record is retrieved');
  assert.match(button, /useDocumentWorkflowStatus/, 'the same workflow status the Library reads');
  assert.doesNotMatch(button, /storeProjectReportPublication|ensureReportRegistration|UploadPrivateFile|ProjectAssetExport/);
  const library = read('src/components/library/issuedDocument/issuedDocumentActions.js');
  assert.match(library, /export (async )?function downloadIssuedDocument/);
});

test('creation from Design Review waits for the report renderer: the renderer owns illustration and storage', () => {
  const button = read('src/components/designreview/DesignReviewTechnicalReportButton.jsx');
  assert.match(button, /resolveSavedDesignContext/, 'the saved project context is read first, with no dialogue');
  assert.doesNotMatch(button, /useDesignContextReview|contextReview/, 'no Design Context dialogue');
  assert.match(button, /navigate\(buildReportRendererUrl/);
  const renderer = read('src/pages/RP22ClientReport.jsx');
  assert.match(renderer, /useIsometricPreparation/, 'bounded illustration preparation stays in the renderer');
  assert.match(renderer, /isometricReportReady/, 'illustration readiness still gates the export');
  const exporter = read('src/components/report/client/useClientReportPdfExport.js');
  assert.match(exporter, /storeProjectReportPublication/, 'storage, verification and registration stay in the one export hook');
  assert.match(exporter, /It opens\s*\n?\s*\*?\s*no print window/, 'the export hook opens no print window');
});

test('the standalone Technical Report page cannot start the legacy print-and-store export', () => {
  const page = read('src/pages/RP22Report.jsx');
  assert.match(page, /<Navigate replace to=\{authoritativeTechnicalReportUrl\(params, \{ download: true \}\)\}/, 'autoPrint=1 is redirected before the report mounts');
  assert.match(page, /const autoPrintRequested = false;/);
  assert.doesNotMatch(page, /setIsPrinting\(true\)/, 'nothing on the page starts the print pipeline');
  assert.doesNotMatch(page, /Auto-printing from Design Review/);
  assert.match(page, /onExportPdf=\{\(\) => navigate\(authoritativeTechnicalReportUrl\(window\.location\.search, \{ download: true \}\)\)\}/);
  const header = read('src/components/report/ReportHeader.jsx');
  const guard = header.indexOf('if (onExportPdf) { onExportPdf(); return; }');
  const start = header.indexOf('setIsPrinting(true)');
  assert.ok(guard > 0 && start > guard, 'the header override runs before the print pipeline can start');
});

test('retrieval on open is limited to the CURRENT registered report', () => {
  const stored = read('src/components/report/client/StoredTechnicalReport.jsx');
  assert.match(stored, /status\.technicalReport\?\.state !== WORKFLOW_STATE\.READY/);
  const renderer = read('src/pages/RP22ClientReport.jsx');
  assert.match(renderer, /downloadOnOpen=\{intent\.exportPdf\}/);
  assert.match(renderer, /intent\.autoStore \|\| intent\.updateReport \|\| intent\.regenerateIntent/, 'only explicit creation intents reach generation');
});

test('no ordinary dealer entry point still points at the legacy route with autoPrint', () => {
  for (const file of [
    'src/components/designreview/DesignReviewActions.jsx',
    'src/components/library/ProjectLibraryReportsSection.jsx',
    'src/components/documentWorkflow/DocumentWorkflowPanel.jsx',
  ]) {
    assert.doesNotMatch(read(file), /REPORT_ROUTE\.TECHNICAL/, file);
  }
  const library = read('src/components/library/ProjectLibraryReportsSection.jsx');
  assert.match(library, /const REPORT_TYPES = \[PROPOSAL_SOURCE_REPORT\.PROJECT\];/, 'the Library lists only the authoritative Technical Report');
});

test('accepted corrections are untouched', () => {
  const exporter = read('src/components/report/client/useClientReportPdfExport.js');
  assert.match(exporter, /ensureReportRegistration/);
  assert.match(exporter, /retryPublicationDocument/);
  const renderer = read('src/pages/RP22ClientReport.jsx');
  assert.match(renderer, /handleRetryIsometric/);
  assert.match(renderer, /useEditingControl/, 'shared-account editing control still guards generation');
});