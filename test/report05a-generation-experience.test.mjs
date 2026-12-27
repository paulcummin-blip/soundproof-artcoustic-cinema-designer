import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { transformSync } from 'esbuild';
import {
  GENERATION_MODE,
  GENERATION_STEPS,
  STEP_STATE,
  buildVersionLabel,
  formatElapsed,
  resolveGenerationExperience,
} from '../src/components/report/client/generation/technicalReportGeneration.js';

const read = (path) => fs.readFileSync(path, 'utf8');
const states = (experience) => experience.steps.map((step) => step.state);
const ready = { reportReady: true, reportFullyReady: true, illustrationReady: true };

test('the four approved stages, in order', () => {
  assert.deepEqual(GENERATION_STEPS, ['Preparing report', 'Creating PDF', 'Saving to Project Library', 'Technical Report ready']);
});

test('before the export starts, the active stage is Preparing report and its status is the real activity', () => {
  const cases = [
    [{ reportReady: false }, 'Restoring verified engineering results.'],
    [{ reportReady: true, adiRunning: true }, 'Preparing design commentary.'],
    [{ reportReady: true, illustrationReady: false }, 'Preparing cinema illustration.'],
    [{ reportReady: true, illustrationReady: true, reportFullyReady: false }, 'Preparing design commentary.'],
    [{ ...ready, snapshotSaving: true }, 'Saving the report record.'],
    [{ ...ready, integrityPending: true }, 'Checking report pages.'],
    [{ ...ready }, 'Preparing report pages.'],
  ];
  for (const [input, secondary] of cases) {
    const result = resolveGenerationExperience(input);
    assert.equal(result.mode, GENERATION_MODE.WORKING);
    assert.equal(result.activeStep, 0);
    assert.equal(result.secondary, secondary);
    assert.deepEqual(states(result), [STEP_STATE.ACTIVE, STEP_STATE.PENDING, STEP_STATE.PENDING, STEP_STATE.PENDING]);
  }
});

test('export stages move the tick forward and name what the pipeline is doing', () => {
  const expected = {
    capture: [1, 'Capturing report pages.'],
    assemble: [1, 'Assembling report pages.'],
    upload: [2, 'Saving the document to your Project Library.'],
    reconcile: [2, 'Verifying saved document.'],
    verify_file: [2, 'Verifying saved document.'],
    record: [2, 'Registering the document in your Project Library.'],
  };
  for (const [stage, [step, secondary]] of Object.entries(expected)) {
    const result = resolveGenerationExperience({ ...ready, publicationStatus: 'storing', progress: { stage } });
    assert.equal(result.activeStep, step, stage);
    assert.equal(result.secondary, secondary, stage);
    result.steps.forEach((entry, index) => {
      assert.equal(entry.state, index < step ? STEP_STATE.DONE : index === step ? STEP_STATE.ACTIVE : STEP_STATE.PENDING, `${stage} step ${index}`);
    });
  }
});

test('Technical Report ready appears ONLY when the publication status is complete', () => {
  // The raw complete progress stage, or a record stage, is never completion.
  for (const progress of [{ stage: 'complete' }, { stage: 'record' }]) {
    const result = resolveGenerationExperience({ ...ready, publicationStatus: 'storing', progress });
    assert.notEqual(result.mode, GENERATION_MODE.READY);
    assert.notEqual(result.steps[3].state, STEP_STATE.DONE);
  }
  const done = resolveGenerationExperience({ ...ready, publicationStatus: 'complete', progress: { stage: 'record' } });
  assert.equal(done.mode, GENERATION_MODE.READY);
  assert.ok(done.steps.every((step) => step.state === STEP_STATE.DONE));
  assert.equal(done.secondary, null);
});

test('an acknowledgement still pending is calm and recoverable, not a failure', () => {
  const result = resolveGenerationExperience({
    ...ready, publicationStatus: 'storage_pending', progress: { stage: 'upload' },
    failures: [{ key: 'project_report', error: 'Still confirming.' }],
  });
  assert.equal(result.mode, GENERATION_MODE.PENDING);
  assert.equal(result.activeStep, 2);
  assert.equal(result.steps[2].state, STEP_STATE.ACTIVE);
  assert.equal(result.notice.items[0].key, 'project_report');
  assert.equal(result.notice.items[0].retryLabel, 'Retry storage');
});

test('a PDF creation failure fails at Creating PDF with its own targeted retry', () => {
  const result = resolveGenerationExperience({
    ...ready, publicationStatus: 'incomplete', progress: { stage: 'capture' },
    failures: [{ key: 'project_report', error: 'Page 3 does not fit', stage: 'capture' }],
  });
  assert.equal(result.mode, GENERATION_MODE.FAILED);
  assert.equal(result.activeStep, 1);
  assert.equal(result.steps[1].state, STEP_STATE.FAILED);
  assert.equal(result.steps[0].state, STEP_STATE.DONE);
  assert.equal(result.notice.items[0].retryLabel, 'Retry PDF creation');
  assert.equal(result.notice.heading, 'PDF creation could not be completed');
});

test('a storage failure fails at Saving with Retry storage', () => {
  const result = resolveGenerationExperience({
    ...ready, publicationStatus: 'incomplete', progress: { stage: 'upload' },
    failures: [{ key: 'project_report', error: 'Upload refused', stage: 'storage_upload' }],
  });
  assert.equal(result.activeStep, 2);
  assert.equal(result.steps[2].state, STEP_STATE.FAILED);
  assert.equal(result.notice.items[0].retryLabel, 'Retry storage');
});

test('a pre-export step that needs one action offers it before any export has started', () => {
  const result = resolveGenerationExperience({
    reportReady: true,
    attention: { heading: 'The cinema illustration needs another try', message: 'm', retryLabel: 'Retry image' },
  });
  assert.equal(result.mode, GENERATION_MODE.ATTENTION);
  assert.equal(result.notice.retryLabel, 'Retry image');
  // Once an export is running, attention is never raised.
  assert.equal(resolveGenerationExperience({
    publicationStatus: 'storing', progress: { stage: 'capture' }, attention: { heading: 'h', message: 'm' },
  }).mode, GENERATION_MODE.WORKING);
});

test('elapsed time and version label formats', () => {
  assert.equal(formatElapsed(0), '0:00');
  assert.equal(formatElapsed(65), '1:05');
  assert.equal(formatElapsed(3725), '1:02:05');
  assert.equal(buildVersionLabel(2, 'Level 4 plan'), 'Design version 2 \u00b7 Level 4 plan');
  assert.equal(buildVersionLabel(3, null), 'Design version 3');
  assert.equal(buildVersionLabel(null, ''), null);
});

test('the generation screen is a body portal outside the captured composition, and screen only', () => {
  const overlay = read('src/components/report/client/generation/TechnicalReportGenerationOverlay.jsx');
  assert.match(overlay, /createPortal\(overlay, document\.body\)/);
  assert.match(overlay, /client-report-screen-only/);
  assert.match(overlay, /position: 'fixed'/);
  // The overlay is rendered after, never inside, the .client-report-root composition the PDF clones.
  const page = read('src/pages/RP22ClientReport.jsx');
  assert.ok(page.indexOf('<ClientReportPrintStyles />') < page.indexOf('<TechnicalReportGenerationOverlay'));
  // The composition and the single progress panel are untouched.
  assert.equal((page.match(/<ReportExportProgressPanel/g) || []).length, 1);
  assert.match(page, /generationFailed && panelOwnsExportFailure \? null/);
});

test('the presentation layer adds no request, no generation and no storage', () => {
  for (const file of ['technicalReportGeneration.js', 'useGenerationClock.js', 'useGenerationScreen.js',
    'TechnicalReportGenerationOverlay.jsx', 'TechnicalReportReadyOverlay.jsx']) {
    const source = read(`src/components/report/client/generation/${file}`);
    for (const forbidden of [/base44/, /fetch\(/, /invoke\(/, /InvokeLLM/, /storeIssuedDocument/, /rawHandleExport/, /handleExport/, /setTimeout/]) {
      assert.doesNotMatch(source, forbidden, `${file} ${forbidden}`);
    }
  }
});

test('completion is handed over only from the authoritative publication status', () => {
  const hook = read('src/components/report/client/generation/useGenerationScreen.js');
  // The verified report may finish independently of a pending companion schedule.
  assert.match(hook, /if \(publication\.status === 'complete' \|\| publication\.reportStored === true\) onStored\(completion\(\)\)/);
  const page = read('src/pages/RP22ClientReport.jsx');
  assert.doesNotMatch(page, /if \(publication\.status === 'complete'\) onStored\(\);/);
});

test('the changed files compile', () => {
  for (const file of [
    'src/components/report/client/generation/TechnicalReportGenerationOverlay.jsx',
    'src/components/report/client/generation/TechnicalReportReadyOverlay.jsx',
    'src/pages/RP22ClientReport.jsx',
  ]) {
    assert.doesNotThrow(() => transformSync(read(file), { loader: 'jsx', format: 'esm' }), file);
  }
});