import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { diagnoseSave, classifySaveReason, saveOutcome } from '../src/components/state/saveReliabilityEvidence.js';
import { recordSaveSamples, safeSaveDiagnosis } from '../base44/shared/systemHealth/saveReliability.js';

const ev = (over = {}) => ({ dispatched: 0, acknowledged: 0, recovered: 0, alreadyPresent: 0, reconciled: 0, rejected: 0, superseded: 0, ...over });
const err = (message, extra = {}) => Object.assign(new Error(message), extra);

test('a confirmed save is only claimed from an acknowledged commit', () => {
  const d = diagnoseSave(ev({ dispatched: 1, acknowledged: 1 }), undefined, true);
  assert.equal(d.outcome, 'confirmed');
  assert.equal(d.failureClass, null);
  assert.equal(diagnoseSave(ev(), undefined, true).outcome, 'cancelled');
  const recovered = diagnoseSave(ev({ acknowledged: 1, alreadyPresent: 1, recovered: 1, reconciled: 1 }), undefined, true);
  assert.equal(recovered.outcome, 'recovered');
  assert.equal(recovered.reconciliation, 'intended_payload_present');
});

test('a rejected write is a confirmed write failure and still alerts as failed', () => {
  const d = diagnoseSave(ev({ dispatched: 1, rejected: 1, reconciled: 1 }), err('rejected', { status: 403 }), false);
  assert.deepEqual([d.outcome, d.failureClass, d.reason, d.writeAttempted, d.reconciliation],
    ['failed', 'write_failed', 'permission_denied', true, 'record_unchanged']);
});

test('a write whose reply was lost and could not be ruled out stays unverified', () => {
  const d = diagnoseSave(ev({ dispatched: 1, reconciled: 1 }), err('Failed to fetch'), false);
  assert.deepEqual([d.outcome, d.failureClass, d.reason], ['unresolved', 'outcome_unverified', 'network_unavailable']);
  const unreadable = diagnoseSave(ev({ dispatched: 1, reconciled: 1 }), err('The saved record could not be verified.'), false);
  assert.equal(unreadable.reconciliation, 'unverified');
  assert.equal(unreadable.outcome, 'unresolved');
});

test('a revision conflict found by reconciliation is a conflict, not an uncertain write', () => {
  const conflict = err('A newer saved change won', { code: 'DESIGN_SAVE_CONFLICT' });
  const d = diagnoseSave(ev({ dispatched: 1, reconciled: 1 }), conflict, false);
  assert.deepEqual([d.outcome, d.failureClass, d.reconciliation], ['conflict', 'revision_conflict', 'record_superseded']);
  assert.equal(diagnoseSave(ev({ dispatched: 1, rejected: 1, reconciled: 1 }), conflict, false).outcome, 'conflict');
  // A conflict raised after an unreconciled dispatch is not assumed to be a conflict.
  assert.equal(diagnoseSave(ev({ dispatched: 1 }), conflict, false).outcome, 'unresolved');
});

test('a superseded save with no write is cancelled, and a superseded save after an uncertain write is not', () => {
  const d = diagnoseSave(ev({ superseded: 1 }), err('The edited version changed during save.'), false);
  assert.deepEqual([d.outcome, d.failureClass, d.writeAttempted], ['cancelled', 'superseded', false]);
  const server = diagnoseSave(ev(), err('The edited version changed during save.'), false);
  assert.equal(server.failureClass, 'superseded');
  assert.equal(diagnoseSave(ev({ dispatched: 1, reconciled: 1, superseded: 1 }), err('The edited version changed during save.'), false).outcome, 'unresolved');
});

test('a failure before any write is a genuine failure that records no write was attempted', () => {
  const d = diagnoseSave(ev(), err('The saved design baseline is unavailable.'), false);
  assert.deepEqual([d.outcome, d.failureClass, d.reason, d.writeAttempted], ['failed', 'not_attempted', 'baseline_unavailable', false]);
});

test('a shared write that committed before the design write failed is partially saved', () => {
  const d = diagnoseSave(ev({ dispatched: 2, acknowledged: 1, rejected: 1 }), err('rejected', { status: 422 }), false);
  assert.deepEqual([d.outcome, d.failureClass, d.writesAcknowledged], ['failed', 'partially_saved', 1]);
});

test('reasons come from a fixed vocabulary and never carry error text', () => {
  assert.equal(classifySaveReason(err('secret client name 12 Acacia Road')), 'unclassified');
  assert.equal(classifySaveReason(err('x', { status: 503 })), 'server_error');
  assert.equal(saveOutcome(ev({ dispatched: 1, acknowledged: 1 }), undefined, true), 'confirmed');
});

test('the backend stores only vocabulary values and omits unsupplied diagnostics', async () => {
  const rows = [];
  const entity = { filter: async () => [], bulkCreate: async records => rows.push(...records) };
  const id = n => n.toString(16).padStart(24, '0');
  const base = { operation_id: randomUUID(), project_id: id(1), version_id: id(2), source: 'autosave',
    outcome: 'failed', elapsed_ms: 10, retry_count: 0, reconciliation_count: 0 };
  await recordSaveSamples(entity, [
    { ...base, write_attempted: false, failure_class: 'not_attempted', failure_reason: 'client says <script>', reconciliation_result: 'not_run' },
    { ...base, operation_id: randomUUID(), outcome: 'confirmed' },
  ], async () => id(3), 1000);
  assert.equal(rows[0].save_write_attempted, false);
  assert.equal(rows[0].save_failure_class, 'not_attempted');
  assert.equal(rows[0].save_failure_reason, undefined);
  assert.equal(rows[1].save_failure_class, undefined);
  assert.equal(safeSaveDiagnosis({ outcome: 'unresolved' }).save_failure_class, 'outcome_unverified');
  assert.equal(safeSaveDiagnosis({ outcome: 'failed' }).save_failure_class, undefined);
});