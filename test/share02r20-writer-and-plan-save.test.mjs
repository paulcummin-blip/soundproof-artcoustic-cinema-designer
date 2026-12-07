import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildReportDesignIntentAttempt } from '../base44/shared/reportDesignIntent/buildReportDesignIntentAttempt.js';

const project = { id: 'project', account_id: 'originating-dealer' };
const version = { id: 'original', project_id: project.id };
const snapshot = { id: 'report', source_fingerprints: { engineeringFingerprint: 'eng:verified' } };

async function writerAttempt(accounts, writerAccountId, { enabled = true, email = 'collaborator@example.test', emails = [] } = {}) {
  return buildReportDesignIntentAttempt({
    projectId: project.id,
    versionId: version.id,
    user: { email },
    writerAccountId,
    accountIdFallback: 'originating-dealer',
    entities: {
      Project: { get: async () => project },
      ProjectVersion: { get: async () => version },
      ReportSnapshot: { filter: async () => ({ items: [snapshot] }) },
      ProposalAsset: { filter: async () => ({ items: [] }) },
      DesignContext: { filter: async () => ({ items: [] }) },
    },
    authorityEntities: {
      SystemConfig: { filter: async () => [{ gpt_proposal_writer: { enabled, accounts, emails } }] },
    },
    evidenceReader: async () => [],
  });
}

test('Design Intent eligibility follows the verified login account for a shared report', async () => {
  const allowed = await writerAttempt(['collaborator-account'], 'collaborator-account');
  assert.equal(allowed.flag.enabled, true);
  assert.equal(allowed.project.account_id, 'originating-dealer');
  const denied = await writerAttempt(['originating-dealer'], 'collaborator-account');
  assert.equal(denied.flag.enabled, false);
  assert.equal(denied.attempt.reason, 'writer_flag_off');
  assert.equal((await writerAttempt(['originating-dealer'], null)).flag.enabled, false);
});

test('owned scope, explicitly listed email and the global off switch retain their behaviour', async () => {
  assert.equal((await writerAttempt(['originating-dealer'], 'originating-dealer')).flag.enabled, true);
  assert.equal((await writerAttempt([], 'collaborator-account', { emails: ['collaborator@example.test'] })).flag.enabled, true);
  assert.equal((await writerAttempt(['collaborator-account'], 'collaborator-account', { enabled: false })).flag.enabled, false);
});

const loader = readFileSync(new URL('../src/components/hooks/useProjectLoader.jsx', import.meta.url), 'utf8');
const capture = loader.match(/if \(captureCurrentIntent\) r\.lastQueuedSig = sig;/)?.[0];
const acknowledge = loader.match(/if \(r\.lastQueuedSig === sig\) \{[\s\S]*?\n        \}\n        logSaveEvent/)?.[0]?.replace(/\n        logSaveEvent$/, '');
assert.ok(capture && acknowledge, 'The test exercises the production save queue and acknowledgement.');
const captureIntent = new Function('r', 'sig', 'captureCurrentIntent', capture);
const acknowledgeWrite = new Function('r', 'sig', 'setAutosaveStatus', 'runLatestSave', 'AUTOSAVE_DEBOUNCE_MS', 'setTimeout', acknowledge);

test('an explicit ADI flush acknowledges the captured payload when no new edit arrives', () => {
  assert.match(loader, /planSaveDeadline\("evaluated-design-save", \(\) => autosaveAttemptRef\.current\?\.run\(\{ captureCurrentIntent: true \}\)\)/);
  const queue = { dirty: true, lastQueuedSig: 'previous-render' };
  captureIntent(queue, 'evaluated-design', true);
  acknowledgeWrite(queue, 'evaluated-design', () => {}, () => {}, 0, () => {});
  assert.equal(queue.dirty, false);
});

test('a genuine newer edit during the ADI write stays dirty and is rescheduled', () => {
  const queue = { dirty: true, lastQueuedSig: 'previous-render' };
  captureIntent(queue, 'evaluated-design', true);
  queue.lastQueuedSig = 'new-user-edit';
  let scheduled = 0;
  acknowledgeWrite(queue, 'evaluated-design', () => {}, () => {}, 0, () => ++scheduled);
  assert.equal(queue.dirty, true);
  assert.equal(queue.lastQueuedSig, 'new-user-edit');
  assert.equal(scheduled, 1);
});
