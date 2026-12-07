/**
 * ADI-ARCH-01 Gate 1: passive reopen must not republish engineering over a
 * verified prior durable publication. Pure: no entity is touched.
 */
import { test, beforeEach } from 'vitest';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { decideAutoPublication, verifiedPriorPublication, AUTO_PUBLICATION_REASON as R } from '../src/components/engineering/autoPublicationDecision.js';
import {
  markEngineeringPublicationIntent, readEngineeringPublicationIntent,
  clearEngineeringPublicationIntent, _resetEngineeringPublicationIntentForTest,
} from '../src/components/engineering/engineeringPublicationIntentStore.js';

const P = 'proj1';
const V = 'ver1';
const FP_SAVED = 'eng:v1:9ec8d967f3d0ff31';

const savedRead = (over = {}) => ({
  readState: 'success', status: 'published',
  acknowledgement: { durably_published: true, complete: true, fingerprint_matches: false },
  version: { id: V, published_fingerprint: FP_SAVED },
  publication: { engineering_fingerprint: FP_SAVED, report_snapshot: { report_project: { project_id: P, version_id: V } } },
  ...over,
});
const decide = (over = {}) => decideAutoPublication({
  saved: savedRead(), projectId: P, versionId: V, intent: readEngineeringPublicationIntent(P, V),
  lastAttempt: null, engineeringFingerprint: 'eng:v1:f6c4d97f0e1a30b9', isLegacy: () => false, ...over,
});

beforeEach(() => _resetEngineeringPublicationIntentForTest());

test('two unchanged cold opens with derived drift never publish', () => {
  // Open 1 and open 2 compute different fingerprints from millimetre-scale drift.
  for (const fp of ['eng:v1:f6c4d97f0e1a30b9', 'eng:v1:8281a1867b4e5c1c']) {
    const d = decide({ engineeringFingerprint: fp });
    assert.equal(d.publish, false);
    assert.equal(d.reason, R.UNCHANGED_REOPEN);
    assert.equal(d.prior.engineering_fingerprint, FP_SAVED);
  }
});

test('failed or unverified prerequisite read is not treated as absence', () => {
  const d = decide({ saved: { readState: 'failed', status: 'read_failed', publication: null } });
  assert.equal(d.publish, false);
  assert.equal(d.reason, R.READ_NOT_VERIFIED);
});

test('legitimate first publication proceeds', () => {
  const d = decide({ saved: savedRead({ status: 'not_calculated', publication: null, acknowledgement: null, version: { id: V, published_fingerprint: null } }) });
  assert.equal(d.publish, true);
  assert.equal(d.reason, R.NO_VERIFIED_PRIOR);
});

test('an unverifiable prior publication (identity or pointer mismatch) is repaired', () => {
  assert.equal(verifiedPriorPublication(savedRead({ version: { id: V, published_fingerprint: 'other' } }), { projectId: P, versionId: V }), null);
  assert.equal(decide({ saved: savedRead({ acknowledgement: { durably_published: true, complete: false } }) }).publish, true);
});

test('a genuine saved change publishes, and clears only intent older than the publication', () => {
  markEngineeringPublicationIntent(P, V, 'design-saved', 1000);
  const d = decide();
  assert.equal(d.publish, true);
  assert.equal(d.reason, R.GENUINE_INTENT);
  clearEngineeringPublicationIntent(P, V, 999); // a newer edit survives
  assert.ok(readEngineeringPublicationIntent(P, V));
  clearEngineeringPublicationIntent(P, V, 1000);
  assert.equal(readEngineeringPublicationIntent(P, V), null);
  assert.equal(decide().publish, false);
});

test('an uncertain publication write for exactly this fingerprint is recovered', () => {
  const lastAttempt = { status: 'failed', publicationRequestSent: true, fingerprint: 'eng:v1:f6c4d97f0e1a30b9' };
  assert.equal(decide({ lastAttempt }).reason, R.UNCERTAIN_WRITE);
  assert.equal(decide({ lastAttempt: { ...lastAttempt, fingerprint: 'other' } }).publish, false);
  assert.equal(decide({ lastAttempt: { ...lastAttempt, publicationRequestSent: false } }).publish, false);
  assert.equal(decide({ lastAttempt: { status: 'cancelled', fingerprint: 'eng:v1:f6c4d97f0e1a30b9' } }).publish, false);
});

test('a legacy prior publication still migrates', () => {
  assert.equal(decide({ isLegacy: () => true }).reason, R.LEGACY_PRIOR);
});

test('wiring: effect gates, passive trigger, and genuine-write marks', () => {
  const effect = fs.readFileSync('src/components/proposal/engineeringAuthority/useEngineeringPublicationEffect.js', 'utf8');
  assert.ok(effect.includes('decideAutoPublication('));
  assert.ok(effect.indexOf('decideAutoPublication(') < effect.indexOf("base44.functions.invoke('publishEngineering'"));
  assert.ok(effect.includes("request?.passive !== true) markEngineeringPublicationIntent"));
  assert.ok(fs.readFileSync('src/components/room/bass/bda/useBassAuthorityAutoPublication.js', 'utf8').includes('publish({ passive: true })'));
  assert.ok(fs.readFileSync('src/components/state/conditionalDesignSave.js', 'utf8').includes('markDesignWrite(baseline, kind, patch)'));
  assert.ok(fs.readFileSync('src/components/state/sharedProjectSave.js', 'utf8').includes('markEngineeringPublicationIntent(projectId'));
  assert.ok(fs.readFileSync('src/components/room/bass/durableBassWrite.js', 'utf8').includes("'bass-result-saved'"));
});