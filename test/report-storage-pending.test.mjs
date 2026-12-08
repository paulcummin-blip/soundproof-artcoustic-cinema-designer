/**
 * report-storage-pending.test.mjs
 * -------------------------------
 * Focused tests for the typed pending outcome preservation and the optional
 * narrative gap, run under node:test:
 *
 *   node --test test/report-storage-pending.test.mjs
 *
 * Covers:
 *   A  resolveReportExportStage — storage_pending shows saving, not failed
 *   B  buildSnapshotPayload — narrativeNotEnabled marker written and absent
 *   C  isNarrativeOptionalForSnapshot — marker recognised on saved snapshot
 *   D  optionalNarrativeAuthority — writer_flag_off reason still recognised
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveReportExportStage } from '../src/components/report/client/reportExportStage.js';
import { buildSnapshotPayload } from '../src/components/report/reportSnapshotAuthority.js';
import {
  isNarrativeNotEnabledReason,
  isNarrativeOptionalForSnapshot,
  NARRATIVE_NOT_ENABLED_CODE,
} from '../src/components/report/projectReport/optionalNarrativeAuthority.js';

// ── A. resolveReportExportStage ──────────────────────────────────────────
test('storage_pending shows the saving step, not a failure', () => {
  const result = resolveReportExportStage({ progress: { stage: 'upload' }, publicationStatus: 'storage_pending' });
  assert.equal(result.status, 'saving');
  assert.equal(result.activeStep, 2);
  assert.notEqual(result.status, 'failed');
});

test('storage_pending with a later progress stage still shows saving', () => {
  const result = resolveReportExportStage({ progress: { stage: 'verify_file' }, publicationStatus: 'storage_pending' });
  assert.equal(result.status, 'saving');
});

test('complete still shows ready', () => {
  const result = resolveReportExportStage({ progress: { stage: 'complete' }, publicationStatus: 'complete' });
  assert.equal(result.status, 'ready');
  assert.equal(result.activeStep, 3);
});

test('incomplete still shows failed', () => {
  const result = resolveReportExportStage({ progress: { stage: 'verify_file' }, publicationStatus: 'incomplete' });
  assert.equal(result.status, 'failed');
  assert.equal(result.activeStep, 2);
});

test('storing shows the current progress step', () => {
  const result = resolveReportExportStage({ progress: { stage: 'capture' }, publicationStatus: 'storing' });
  assert.equal(result.status, 'creating');
  assert.equal(result.activeStep, 1);
});

// ── B. buildSnapshotPayload — narrativeNotEnabled marker ─────────────────
test('narrativeNotEnabled true writes the marker into the payload', () => {
  const payload = buildSnapshotPayload({
    engineeringFingerprint: 'fp-1',
    presentation: { showAsdr: true, seatingPositions: [{}, {}], placedSpeakers: [{}] },
    pages: [{ id: 'p1', category: 'cover' }],
    narrativeNotEnabled: true,
  });
  assert.equal(payload.narrative_not_enabled, true);
  assert.equal(payload.engineeringFingerprint, 'fp-1');
  assert.equal(payload.pages.length, 1);
});

test('narrativeNotEnabled false omits the marker', () => {
  const payload = buildSnapshotPayload({
    engineeringFingerprint: 'fp-2',
    pages: [{ id: 'p1' }],
    narrativeNotEnabled: false,
  });
  assert.equal(payload.narrative_not_enabled, undefined);
});

test('narrativeNotEnabled absent omits the marker', () => {
  const payload = buildSnapshotPayload({
    engineeringFingerprint: 'fp-3',
    pages: [{ id: 'p1' }],
  });
  assert.equal(payload.narrative_not_enabled, undefined);
});

// ── C. isNarrativeOptionalForSnapshot ─────────────────────────────────────
test('recognises a saved snapshot that carries the marker', () => {
  const snapshot = { payload: { narrative_not_enabled: true, pages: [{ id: 'p1' }] } };
  assert.equal(isNarrativeOptionalForSnapshot(snapshot), true);
});

test('rejects a saved snapshot without the marker', () => {
  const snapshot = { payload: { pages: [{ id: 'p1' }] } };
  assert.equal(isNarrativeOptionalForSnapshot(snapshot), false);
});

test('rejects null or malformed snapshots', () => {
  assert.equal(isNarrativeOptionalForSnapshot(null), false);
  assert.equal(isNarrativeOptionalForSnapshot(undefined), false);
  assert.equal(isNarrativeOptionalForSnapshot({}), false);
  assert.equal(isNarrativeOptionalForSnapshot({ payload: null }), false);
  assert.equal(isNarrativeOptionalForSnapshot({ payload: { narrative_not_enabled: 'yes' } }), false);
});

// ── D. isNarrativeNotEnabledReason (existing, regression guard) ──────────
test('writer_flag_off reason is recognised', () => {
  assert.equal(isNarrativeNotEnabledReason(`${NARRATIVE_NOT_ENABLED_CODE}: not enabled for this account`), true);
  assert.equal(isNarrativeNotEnabledReason('validation_failed: bad draft'), false);
  assert.equal(isNarrativeNotEnabledReason(null), false);
  assert.equal(isNarrativeNotEnabledReason(''), false);
});