// REPORT-03D.2: the standalone Technical Report (RP22Report) shares the Project Report's
// bounded illustration recovery. Every record is fictional.
// Run with: node --test src/test/report03d2-standalone-illustration-recovery.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  ISOMETRIC_FAILURE, MAX_AUTO_RECOVERIES, bumpIsometricAutoRetry, clearIsometricReportReadiness,
  claimIsometricPreparation, isometricFailureSeq, isometricPreparationId, isometricReportFailureKind,
  isometricReportReady, isometricReportStatus, isometricAttemptCount, requestIsometricRetry,
  setIsometricReportReady, releaseIsometricPreparation,
} from '../components/report/isometric/isometricReportReadinessStore.js';
import {
  ILLUSTRATION_WEBGL_MESSAGE, illustrationError, illustrationFailureMessage, settleIllustrationAttemptFailure,
} from '../components/report/isometric/isometricPreparation.js';
import { reportIllustrationFailure, resetReportedIllustrationFailures } from '../components/systemHealth/reportIllustrationFailure.js';

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
const KEY = 'cccccccccccccccccccccccc::dddddddddddddddddddddddd';
const fresh = () => { clearIsometricReportReadiness(); resetReportedIllustrationFailures(); };
const report = (sent) => (seq = isometricFailureSeq(KEY)) => reportIllustrationFailure({
  projectId: 'cccccccccccccccccccccccc', versionId: 'dddddddddddddddddddddddd',
  preparationId: isometricPreparationId(KEY), failureSeq: seq, kind: isometricReportFailureKind(KEY),
  attempts: isometricAttemptCount(KEY), message: 'x',
}, (payload) => sent.push(payload));

test('standalone: an unavailable WebGL is recognised immediately, with the one dealer message and no automatic retry', () => {
  fresh();
  const result = settleIllustrationAttemptFailure(KEY, illustrationError(ISOMETRIC_FAILURE.WEBGL_UNAVAILABLE, 'no webgl'));
  assert.equal(result.outcome, 'failed');
  assert.equal(isometricAttemptCount(KEY), 1);
  assert.equal(bumpIsometricAutoRetry(KEY), false);
  assert.equal(illustrationFailureMessage(isometricReportFailureKind(KEY)), ILLUSTRATION_WEBGL_MESSAGE);
});

test('standalone: temporary failures recover automatically within the bound, then end in one failure', () => {
  fresh();
  const lost = () => illustrationError(ISOMETRIC_FAILURE.CONTEXT_LOST, 'lost');
  assert.equal(settleIllustrationAttemptFailure(KEY, lost()).outcome, 'recovering');
  assert.equal(bumpIsometricAutoRetry(KEY), true);
  setIsometricReportReady(KEY, true);
  assert.equal(isometricReportReady(KEY), true, 'a recovered illustration opens the export gate');
  assert.equal(isometricFailureSeq(KEY), 0);
  fresh();
  for (let i = 0; i <= MAX_AUTO_RECOVERIES; i += 1) settleIllustrationAttemptFailure(KEY, lost());
  assert.equal(isometricReportStatus(KEY), 'failed');
  assert.equal(isometricFailureSeq(KEY), 1);
});

test('the Project Report host and the embedded Technical Report report one occurrence between them', () => {
  fresh();
  settleIllustrationAttemptFailure(KEY, illustrationError(ISOMETRIC_FAILURE.WEBGL_UNAVAILABLE, 'x'));
  const sent = [];
  const send = report(sent);
  assert.equal(send(), true, 'the host reports the terminal failure');
  assert.equal(send(), false, 'the embedded report, seeing the same failure, reports nothing');
  assert.equal(sent.length, 1);
  assert.equal(sent[0].code, 'DOCUMENT_ILLUSTRATION_FAILED');
});

test('standalone: Retry image clears the failure, recovery continues, and the failure is never re-reported', () => {
  fresh();
  settleIllustrationAttemptFailure(KEY, illustrationError(ISOMETRIC_FAILURE.WEBGL_UNAVAILABLE, 'x'));
  const sent = [];
  const send = report(sent);
  send();
  const before = isometricPreparationId(KEY);
  requestIsometricRetry(KEY);
  assert.equal(isometricReportStatus(KEY), 'pending');
  assert.notEqual(isometricPreparationId(KEY), before);
  setIsometricReportReady(KEY, true);
  assert.equal(isometricReportReady(KEY), true);
  // The page reports only while the status is failed, so a recovered image reports nothing further.
  assert.notEqual(isometricReportStatus(KEY), 'failed');
  assert.equal(sent.length, 1);
  // A second, later failure after another retry is its own occurrence.
  fresh();
  settleIllustrationAttemptFailure(KEY, illustrationError(ISOMETRIC_FAILURE.WEBGL_UNAVAILABLE, 'x'));
  const again = [];
  report(again)();
  requestIsometricRetry(KEY);
  settleIllustrationAttemptFailure(KEY, illustrationError(ISOMETRIC_FAILURE.WEBGL_UNAVAILABLE, 'x'));
  assert.equal(report(again)(), true);
  assert.equal(again.length, 2);
});

test('standalone: the two display pages in the report share one preparation', () => {
  fresh();
  assert.equal(claimIsometricPreparation(KEY, 'screen-page'), true);
  assert.equal(claimIsometricPreparation(KEY, 'print-page'), false);
  releaseIsometricPreparation(KEY, 'screen-page');
  assert.equal(claimIsometricPreparation(KEY, 'print-page'), true);
});

test('RP22Report reuses the shared recovery and adds no second implementation', () => {
  const page = read('src/pages/RP22Report.jsx');
  assert.match(page, /import useIsometricPreparation from '@\/components\/report\/isometric\/useIsometricPreparation'/);
  assert.match(page, /import IsometricPreparationNotice from '@\/components\/report\/isometric\/IsometricPreparationNotice'/);
  assert.equal((page.match(/useIsometricPreparation\(/g) || []).length, 1);
  assert.equal((page.match(/<IsometricPreparationNotice/g) || []).length, 1, 'one notice, one Retry image control');
  for (const own of ['settleIllustrationAttemptFailure', 'bumpIsometricAutoRetry', 'setIsometricReportReady', 'probeWebGlSupport', 'reportIllustrationFailure', 'requestIsometricRetry(']) {
    assert.ok(!page.includes(own), `RP22Report must not reimplement ${own}`);
  }
  assert.match(page, /onRetry=\{illustration\.retry\}/);
  assert.match(page, /message=\{illustration\.message\}/);
});

test('RP22Report: standalone shows the notice, the embedded report leaves it to its host', () => {
  const page = read('src/pages/RP22Report.jsx');
  assert.match(page, /active: !embed && !reportHydrating && !!explicitProjectId && reportReadyProjectId === explicitProjectId/);
  assert.match(page, /const isometricCaptureFailed = !embed && illustration\.failed;/);
  assert.match(page, /\{isometricCaptureFailed && !isPrinting && \(\s*<IsometricPreparationNotice[^>]*className="screen-only"/);
  // The notice does not wait for the rest of the report to be ready.
  assert.doesNotMatch(page, /reportReady\w*\s*&&\s*isometricCaptureFailed/);
  // The existing export gate still requires the illustration; only the reason text is clearer.
  assert.match(page, /!designAssessmentComplete \|\| !isometricReportImageReady\}/);
  assert.match(page, /isometricCaptureFailed \? "Illustration needed" : "Report loading"/);
});

test('RP22Report: the saved snapshot, engineering and Speaker Design paths are untouched', () => {
  const hook = read('src/components/report/isometric/useIsometricPreparation.js');
  for (const forbidden of ['ReportSnapshot', 'speakerDesign', 'publishEngineering', 'recordIssuedExport', 'useClientReportPdfExport']) {
    assert.ok(!hook.includes(forbidden), `shared hook must not reference ${forbidden}`);
  }
  const page = read('src/pages/RP22Report.jsx');
  // The retry is only wired to the illustration; the snapshot regenerate action is still its own.
  assert.match(page, /onRegenerate=\{reportSnapshot\.regenerate\}/);
  assert.match(page, /onRetry=\{reportSnapshot\.regenerate\}/);
  assert.equal((page.match(/illustration\.retry/g) || []).length, 1);
});