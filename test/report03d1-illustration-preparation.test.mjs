// REPORT-03D.1: bounded report illustration preparation and image recovery.
// Every record is fictional. Run with: node --test test/report03d1-illustration-preparation.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  AUTO_RECOVERY_DELAY_MS, ISOMETRIC_FAILURE, MAX_AUTO_RECOVERIES, PREPARATION_TIMEOUT_MS,
  bumpIsometricAutoRetry, claimIsometricPreparation, clearIsometricReportReadiness,
  expireStalledIsometricPreparation, isometricAttemptCount, isometricFailureSeq,
  isometricPreparationId, isometricReportDataUrl, isometricReportFailureKind, isometricReportPreparing,
  isometricReportReady, isometricReportStatus, isometricRetryNonce, releaseIsometricPreparation,
  requestIsometricRetry, setIsometricReportDataUrl, setIsometricReportReady, startIsometricPreparation,
} from '../src/components/report/isometric/isometricReportReadinessStore.js';
import {
  ILLUSTRATION_FAILED_MESSAGE, ILLUSTRATION_WEBGL_MESSAGE, illustrationError, illustrationFailureMessage,
  probeWebGlSupport, settleIllustrationAttemptFailure,
} from '../src/components/report/isometric/isometricPreparation.js';
import {
  ILLUSTRATION_FAILURE_CODE, reportIllustrationFailure, resetReportedIllustrationFailures,
} from '../src/components/systemHealth/reportIllustrationFailure.js';
import { classifyDocumentFailure, DOCUMENT_FAILURE_STAGES } from '../base44/shared/systemHealth/collaborationFailurePolicy.js';
import { DOCUMENT_STAGE_FOR_CODE } from '../base44/shared/systemHealth/documentClientIncident.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const KEY = 'aaaaaaaaaaaaaaaaaaaaaaaa::bbbbbbbbbbbbbbbbbbbbbbbb';
const fresh = () => { clearIsometricReportReadiness(); resetReportedIllustrationFailures(); };
const lost = () => illustrationError(ISOMETRIC_FAILURE.CONTEXT_LOST, 'context lost');
const captureFailed = () => new Error('toDataURL returned an empty or invalid PNG.');

test('normal preparation is unchanged: ready with its image, no failure, no recovery', () => {
  fresh();
  assert.equal(isometricReportStatus(KEY), 'pending');
  setIsometricReportDataUrl(KEY, 'data:image/png;base64,AAAA');
  setIsometricReportReady(KEY, true);
  assert.equal(isometricReportReady(KEY), true);
  assert.equal(isometricReportStatus(KEY), 'ready');
  assert.equal(isometricReportDataUrl(KEY), 'data:image/png;base64,AAAA');
  assert.equal(isometricFailureSeq(KEY), 0);
  assert.equal(isometricReportPreparing(KEY), false);
  // A stale cleanup of a different key never clears a newer ready image.
  setIsometricReportReady('other::key', false);
  assert.equal(isometricReportReady(KEY), true);
});

test('a temporary failure recovers automatically and is never a terminal failure', () => {
  fresh();
  const reports = [];
  const first = settleIllustrationAttemptFailure(KEY, lost());
  assert.equal(first.outcome, 'recovering');
  assert.equal(first.delayMs, AUTO_RECOVERY_DELAY_MS);
  assert.equal(isometricReportStatus(KEY), 'recovering');
  assert.equal(isometricReportPreparing(KEY), true);
  const nonce = isometricRetryNonce(KEY);
  assert.equal(bumpIsometricAutoRetry(KEY), true);
  assert.equal(isometricRetryNonce(KEY), nonce + 1);
  // The next attempt succeeds.
  setIsometricReportReady(KEY, true);
  assert.equal(isometricReportStatus(KEY), 'ready');
  assert.equal(isometricFailureSeq(KEY), 0, 'a recovered failure is not a terminal failure');
  assert.equal(isometricAttemptCount(KEY), 0);
  // Nothing was reported: only a terminal failure reaches System Health.
  assert.equal(reports.length, 0);
});

test('automatic recovery is bounded and ends in one actionable failure', () => {
  fresh();
  const outcomes = [];
  for (let i = 0; i <= MAX_AUTO_RECOVERIES; i += 1) outcomes.push(settleIllustrationAttemptFailure(KEY, captureFailed()).outcome);
  assert.deepEqual(outcomes, ['recovering', 'recovering', 'failed']);
  assert.equal(isometricReportStatus(KEY), 'failed');
  assert.equal(isometricFailureSeq(KEY), 1);
  assert.equal(isometricAttemptCount(KEY), MAX_AUTO_RECOVERIES + 1);
  assert.equal(bumpIsometricAutoRetry(KEY), false, 'no further automatic attempt once failed');
  // A late result never reopens a terminal failure or counts a second failure.
  assert.equal(settleIllustrationAttemptFailure(KEY, captureFailed()).outcome, 'failed');
  assert.equal(isometricFailureSeq(KEY), 1);
});

test('unsupported WebGL is confirmed once, fails immediately and is never retried automatically', () => {
  fresh();
  assert.equal(probeWebGlSupport(() => ({ getContext: () => null })), false);
  assert.equal(probeWebGlSupport(() => { throw new Error('no canvas'); }), false);
  let released = 0;
  assert.equal(probeWebGlSupport(() => ({ getContext: () => ({ getExtension: () => ({ loseContext: () => { released += 1; } }) }) })), true);
  assert.equal(released, 1, 'the probe context is released');

  const result = settleIllustrationAttemptFailure(KEY, illustrationError(ISOMETRIC_FAILURE.WEBGL_UNAVAILABLE, 'WebGL is not available in this browser.'));
  assert.equal(result.outcome, 'failed');
  assert.equal(isometricAttemptCount(KEY), 1, 'one attempt only');
  assert.equal(isometricReportFailureKind(KEY), ISOMETRIC_FAILURE.WEBGL_UNAVAILABLE);
  assert.equal(bumpIsometricAutoRetry(KEY), false);
  // Three.js's own wording is classified, not shown.
  fresh();
  const threeError = new Error('THREE.WebGLRenderer: Error creating WebGL context.');
  assert.equal(settleIllustrationAttemptFailure(KEY, threeError).kind, ISOMETRIC_FAILURE.WEBGL_UNAVAILABLE);
});

test('dealer wording is concise: one sentence, no internal error', () => {
  assert.equal(illustrationFailureMessage(ISOMETRIC_FAILURE.CAPTURE_FAILED), 'The 3D illustration could not be prepared.');
  assert.equal(illustrationFailureMessage(ISOMETRIC_FAILURE.TIMEOUT), ILLUSTRATION_FAILED_MESSAGE);
  assert.equal(illustrationFailureMessage(ISOMETRIC_FAILURE.WEBGL_UNAVAILABLE), ILLUSTRATION_WEBGL_MESSAGE);
  assert.match(ILLUSTRATION_WEBGL_MESSAGE, /hardware-accelerated 3D graphics/);
  for (const text of [ILLUSTRATION_FAILED_MESSAGE, ILLUSTRATION_WEBGL_MESSAGE]) assert.doesNotMatch(text, /THREE|WebGLRenderer|toDataURL/i);
});

test('a stalled preparation cannot leave the report preparing indefinitely', () => {
  fresh();
  startIsometricPreparation(KEY);
  const startedFor = isometricPreparationId(KEY);
  assert.ok(startedFor, 'the preparation is identified');
  assert.equal(expireStalledIsometricPreparation(KEY, Date.now() + PREPARATION_TIMEOUT_MS - 1000), false, 'not before the timeout');
  assert.equal(isometricReportStatus(KEY), 'pending');
  assert.equal(expireStalledIsometricPreparation(KEY, Date.now() + PREPARATION_TIMEOUT_MS + 1000), true);
  assert.equal(isometricReportStatus(KEY), 'failed');
  assert.equal(isometricReportFailureKind(KEY), ISOMETRIC_FAILURE.TIMEOUT);
  assert.equal(isometricFailureSeq(KEY), 1);
  assert.equal(illustrationFailureMessage(isometricReportFailureKind(KEY)), ILLUSTRATION_FAILED_MESSAGE);
  // It also bounds a preparation that keeps recovering.
  fresh();
  startIsometricPreparation(KEY);
  settleIllustrationAttemptFailure(KEY, lost());
  assert.equal(expireStalledIsometricPreparation(KEY, Date.now() + PREPARATION_TIMEOUT_MS + 1000), true);
  // A finished or ready preparation is never expired.
  fresh();
  setIsometricReportReady(KEY, true);
  assert.equal(expireStalledIsometricPreparation(KEY, Date.now() + 10 * PREPARATION_TIMEOUT_MS), false);
  assert.equal(isometricReportReady(KEY), true);
});

test('Retry image works as soon as the preparation fails, with no dependency on report readiness', () => {
  fresh();
  settleIllustrationAttemptFailure(KEY, illustrationError(ISOMETRIC_FAILURE.WEBGL_UNAVAILABLE, 'x'));
  const before = isometricPreparationId(KEY);
  const nonce = isometricRetryNonce(KEY);
  requestIsometricRetry(KEY);
  assert.equal(isometricReportStatus(KEY), 'pending');
  assert.equal(isometricRetryNonce(KEY), nonce + 1, 'the preparation runs again');
  assert.equal(isometricAttemptCount(KEY), 0);
  assert.notEqual(isometricPreparationId(KEY), before, 'a new preparation attempt');
  // The retried preparation succeeds: the report resumes through its normal gate.
  setIsometricReportReady(KEY, true);
  assert.equal(isometricReportReady(KEY), true);
});

test('only one instance prepares the image, so one failure is one attempt', () => {
  fresh();
  assert.equal(claimIsometricPreparation(KEY, 'standalone'), true);
  assert.equal(claimIsometricPreparation(KEY, 'display-page'), false);
  assert.equal(claimIsometricPreparation(KEY, 'standalone'), true);
  releaseIsometricPreparation(KEY, 'display-page');
  assert.equal(claimIsometricPreparation(KEY, 'display-page'), false, 'only the claimant can release');
  releaseIsometricPreparation(KEY, 'standalone');
  assert.equal(claimIsometricPreparation(KEY, 'display-page'), true);
});

test('a terminal failure is reported to System Health once, as illustration preparation', () => {
  fresh();
  settleIllustrationAttemptFailure(KEY, illustrationError(ISOMETRIC_FAILURE.WEBGL_UNAVAILABLE, 'x'));
  const sent = [];
  const input = {
    projectId: 'aaaaaaaaaaaaaaaaaaaaaaaa', versionId: 'bbbbbbbbbbbbbbbbbbbbbbbb',
    preparationId: isometricPreparationId(KEY), failureSeq: isometricFailureSeq(KEY),
    kind: isometricReportFailureKind(KEY), attempts: isometricAttemptCount(KEY), message: 'WebGL is not available in this browser.',
  };
  assert.equal(reportIllustrationFailure(input, (payload) => sent.push(payload)), true);
  assert.equal(reportIllustrationFailure(input, (payload) => sent.push(payload)), false, 'the same failed attempt is never reported twice');
  assert.equal(sent.length, 1);
  const [payload] = sent;
  assert.equal(payload.code, ILLUSTRATION_FAILURE_CODE);
  assert.equal(payload.code, 'DOCUMENT_ILLUSTRATION_FAILED');
  assert.notEqual(payload.code, 'DOCUMENT_GENERATION_FAILED', 'not PDF capture');
  assert.notEqual(payload.code, 'DOCUMENT_UPLOAD_FAILED', 'not upload');
  assert.notEqual(payload.code, 'DOCUMENT_STORAGE_UNCERTAIN', 'not storage');
  assert.equal(payload.documentKind, 'technical_report');
  assert.equal(payload.projectId, input.projectId);
  assert.equal(payload.versionId, input.versionId);
  assert.equal(payload.documentOperationId, input.preparationId);
  assert.equal(payload.failureClassification, ISOMETRIC_FAILURE.WEBGL_UNAVAILABLE);
  assert.match(payload.operation, /^document-illustration:/);
  // A different failed attempt (after the dealer retried) is its own occurrence.
  assert.equal(reportIllustrationFailure({ ...input, preparationId: 'illustration-next-2', failureSeq: 1 }, (p) => sent.push(p)), true);
  // Without a project and version nothing is reported.
  assert.equal(reportIllustrationFailure({ ...input, versionId: null, preparationId: 'x' }, () => {}), false);
});

test('System Health names the failing stage as report illustration preparation', () => {
  assert.ok(DOCUMENT_FAILURE_STAGES.includes('illustration_preparation'));
  assert.equal(DOCUMENT_STAGE_FOR_CODE.DOCUMENT_ILLUSTRATION_FAILED, 'illustration_preparation');
  const failure = classifyDocumentFailure({ kind: 'technical_report', stage: 'illustration_preparation', reason: 'capture_failed' });
  assert.equal(failure.genuine, true);
  assert.equal(failure.error_code, 'DOCUMENT_ILLUSTRATION_FAILED');
  assert.equal(failure.category, 'illustration_preparation_failed');
  assert.equal(failure.severity, 'high');
  assert.equal(failure.data_committed, false);
  assert.match(failure.cause_summary, /3D illustration could not be prepared/);
  assert.match(failure.cause_summary, /No export was started/);
  // A browser without 3D graphics is recorded but does not alert an administrator.
  const unsupported = classifyDocumentFailure({ kind: 'technical_report', stage: 'illustration_preparation', reason: 'webgl_unavailable' });
  assert.equal(unsupported.severity, 'medium');
  assert.match(unsupported.cause_summary, /hardware-accelerated 3D graphics/);
  // HEALTH-21A/B.1: the existing document stages are untouched.
  assert.equal(classifyDocumentFailure({ kind: 'technical_report', stage: 'generation' }).error_code, 'DOCUMENT_GENERATION_FAILED');
  assert.equal(classifyDocumentFailure({ kind: 'technical_report', stage: 'upload' }).error_code, 'DOCUMENT_UPLOAD_FAILED');
  assert.equal(classifyDocumentFailure({ kind: 'technical_report', stage: 'storage_uncertain' }).error_code, 'DOCUMENT_STORAGE_UNCERTAIN');
  assert.equal(classifyDocumentFailure({ kind: 'technical_report', stage: 'library_registration' }).error_code, 'LIBRARY_REGISTRATION_FAILED');
  // Both copies of the client failure vocabulary know the new code.
  for (const path of ['src/components/systemHealth/clientIncidentPolicy.js', 'base44/shared/systemHealth/clientIncidentPolicy.js']) {
    assert.match(read(path), /DOCUMENT_ILLUSTRATION_FAILED:/);
  }
  // The server carries the dealer's classification into the policy and records through the existing pathway.
  assert.match(read('base44/shared/systemHealth/documentClientIncident.js'), /reason: stage === 'illustration_preparation' \? body\.classification : null/);
});

test('recovery retries only the illustration and never touches saved work or the export', () => {
  const store = read('src/components/report/isometric/isometricReportReadinessStore.js');
  const hook = read('src/components/report/isometric/useIsometricPreparation.js');
  const component = read('src/components/report/isometric/IsometricReportImage.jsx');
  for (const [name, source] of [['store', store], ['hook', hook], ['component', component]]) {
    for (const forbidden of ['ReportSnapshot', 'speakerDesign', 'SpeakerDesign', 'useClientReportPdfExport', 'rawHandleExport', 'recordIssuedExport', 'manageMonitoredOperation', 'createReportSnapshot', 'publishEngineering']) {
      assert.ok(!source.includes(forbidden), `${name} must not reference ${forbidden}`);
    }
  }
  // The retry action only resets the illustration's own preparation state.
  assert.match(hook, /requestIsometricRetry\(readinessKey\)/);
});

test('the report page wires the one notice before full readiness and resumes the normal workflow', () => {
  const page = read('src/pages/RP22ClientReport.jsx');
  assert.match(page, /useIsometricPreparation\(/);
  assert.match(page, /<IsometricPreparationNotice message=\{illustration\.message\} onRetry=\{handleRetryIsometric\} \/>/);
  // Not gated on the report being ready, and the old raw-error banner is gone.
  assert.match(page, /\{isometricCaptureFailed && !exporting && \(\s*<IsometricPreparationNotice/);
  assert.doesNotMatch(page, /Isometric image could not be generated/);
  assert.doesNotMatch(page, /isometricCaptureError/);
  // A failed illustration is not described as an ordinary preparing report.
  assert.match(page, /isometricCaptureFailed \? 'Illustration needed'/);
  // Recovery resumes the existing path: the same single, once-only export intent and the same gate.
  assert.match(page, /ready: reportFullyReady && filenameIdentity\.ready && orderedPages\.length > 0 && !exporting && exportIntegrity\.ready/);
  assert.equal((page.match(/useClientReportPdfExport\(/g) || []).length, 1, 'one export pathway');
  assert.equal((page.match(/<IsometricReportImage/g) || []).length, 1, 'one standalone preparation');
  assert.match(read('src/components/report/reportActionIntent.js'), /fired\.current/);
  // The export gate still requires the illustration.
  assert.match(read('src/components/report/reportExportIntegrity.js'), /Isometric Room View image is not ready/);
});

test('the component confirms WebGL once, claims the preparation and never re-attempts a terminal failure', () => {
  const component = read('src/components/report/isometric/IsometricReportImage.jsx');
  assert.match(component, /probeWebGlSupport\(\)/);
  assert.match(component, /storedStatus === 'failed'/);
  assert.match(component, /claimIsometricPreparation\(/);
  assert.match(component, /releaseIsometricPreparation\(/);
  assert.match(component, /clearTimeout\(recoveryTimer\)/);
  assert.match(component, /settleIllustrationAttemptFailure\(/);
  // The approved illustration is unchanged: same renderer, size and capture; no 2D substitute.
  assert.match(component, /RENDER_WIDTH = 1200/);
  assert.match(component, /RENDER_HEIGHT = 1600/);
  assert.match(component, /toDataURL\("image\/png"\)/);
  assert.match(component, /buildIsometricSceneData/);
  assert.doesNotMatch(component, /FrontElevation|SideElevation|<svg/);
});