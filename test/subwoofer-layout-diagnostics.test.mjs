import test from 'node:test';
import assert from 'node:assert/strict';
import { configureExperienceTransport } from '../src/components/systemHealth/clientExperienceMonitor.js';
import { inspectLayoutApplication, recordSubwooferLayoutOutcome } from '../src/components/systemHealth/subwooferLayoutDiagnostics.js';
import { CLIENT_FAILURES } from '../base44/shared/systemHealth/clientIncidentPolicy.js';

const one = { id: 'one', model: 'SUB2-12', position: { x: 1, y: 0 } };
const two = { id: 'two', model: 'SUB2-12', position: { x: 3, y: 0 } };
const scope = { projectId: 'a'.repeat(24), versionId: 'b'.repeat(24), layout: 'front pair', product: 'SUB2-12' };

test('committed geometry confirms application only, without an incident request', () => {
  const calls = [];
  configureExperienceTransport((...args) => calls.push(args));
  const result = inspectLayoutApplication(2, [one, two], [two, { ...one }, { ...one, id: 'disabled', enabled: false }]);
  assert.equal(result.actualAppliedCount, 2);
  assert.equal(result.positionsApplied, true);
  assert.equal(result.persistence, 'not_verified');
  recordSubwooferLayoutOutcome(scope, result);
  recordSubwooferLayoutOutcome(scope, inspectLayoutApplication(0, [], [], 'removed'));
  assert.equal(calls.length, 0);
});

test('partial application and invalid positions are distinguishable', () => {
  const partial = inspectLayoutApplication(2, [one, two], [one, { ...two, position: { x: 4, y: 0 } }]);
  assert.equal(partial.actualAppliedCount, 1);
  assert.equal(partial.positionsGenerated, true);
  assert.equal(partial.positionsApplied, false);
  assert.equal(inspectLayoutApplication(1, [{ ...one, position: { x: NaN, y: 0 } }], []).positionsGenerated, false);
});

test('unexpected failures use the scoped, deduplicated System Health transport', async () => {
  const calls = [];
  configureExperienceTransport(async (handler, payload) => {
    calls.push({ handler, payload });
    return { recorded: true };
  });
  const failure = inspectLayoutApplication(2, [one, two], [], 'commit_failed');
  const error = new Error('Restore point could not be captured');
  recordSubwooferLayoutOutcome(scope, failure, error);
  await Promise.resolve();
  recordSubwooferLayoutOutcome(scope, failure, error);
  assert.equal(calls.length, 1);
  const [{ handler, payload }] = calls;
  assert.equal(handler, 'recordClientExperienceIncident');
  assert.ok(Object.hasOwn(CLIENT_FAILURES, payload.error_code));
  assert.equal(payload.project_id, scope.projectId);
  assert.equal(payload.version_id, scope.versionId);
  assert.match(payload.error_detail, /layout=front pair product=SUB2-12 expected_count=2 actual_applied_count=0/);
  assert.match(payload.error_detail, /positions_generated=true positions_applied=false outcome=commit_failed persistence=not_verified/);
});
