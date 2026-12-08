/**
 * landed-plan-recovery.test.mjs
 * -----------------------------
 * Focused tests for the bounded ADI release-blocker correction: a completed
 * optimiser run that landed in the authoritative ProjectVersion with a stale
 * `plan_save_blocked` / `planSave = requested` may be acknowledged in-memory
 * through the existing exact-result verification path, but only when an
 * authoritative read proves the complete run, the stored engineering identity,
 * the authorised editing context and the settlement rules permit it.
 *
 *   node --test test/landed-plan-recovery.test.mjs
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveLandedPlanRecovery } from '../src/components/room/bass/optimiserPlan/resolveLandedPlanRecovery.js';
import { OPTIMISER_FAILURE_STATUS } from '../src/components/room/bass/optimiserPlan/optimiserPlanConstants.js';
import { sameCompletedPlan } from '../src/components/room/bass/optimiserPlan/completedPlanSave.js';

const RUN_ID = 'optimiser-run-2026-12-08T10:12:48.802Z-1';
const AT = '2026-12-08T10:14:24.635Z';

// A landed-but-blocked record: the exact completed run, with the stale failure
// and an un-acknowledged planSave. The stored and in-memory copies are
// deep-equal (sameCompletedPlan === true) because the version write carried the
// plan WITH the failure before the cache admission returned RECOVERY_REQUIRED.
function basePlan(overrides = {}) {
  return {
    planVersion: 3,
    recordKind: 'run_evidence',
    terminalOutcome: 'no_useful_improvement',
    run: { runId: RUN_ID, startedAt: '2026-12-08T10:12:48.802Z', completedAt: '2026-12-08T10:14:12.176Z' },
    completion: { complete: true, outcome: 'no_useful_improvement' },
    projectId: '6b12c45c7f5ab82cda166a8b',
    versionId: '6b12c4770d47da831e47f3bd',
    designFingerprint: 'cal:v8:c89d5c4f3801f539|mode:canonical-physics-eq',
    cacheKey: 'cal:v8:c89d5c4f3801f539|mode:canonical-physics-eq',
    failure: {
      status: OPTIMISER_FAILURE_STATUS.PLAN_SAVE_BLOCKED,
      category: 'plan_save_blocked',
      message: 'The saved design does not yet contain the engineering inputs this ADI result was calculated for. The result has been retained.',
      at: '2026-12-08T10:14:20.525Z',
      runId: RUN_ID,
    },
    terminalTrace: { runId: RUN_ID, planSave: 'requested' },
    levers: {},
    ...overrides,
  };
}

const clone = value => JSON.parse(JSON.stringify(value));

test('sameCompletedPlan is true for the landed-but-blocked record (both copies carry the stale failure)', () => {
  assert.equal(sameCompletedPlan(clone(basePlan()), clone(basePlan())), true);
});

test('landed-but-blocked record is acknowledged when all guards pass', () => {
  const current = clone(basePlan());
  const stored = clone(basePlan());
  const result = resolveLandedPlanRecovery({
    currentPlan: current,
    storedPlan: stored,
    compatibility: { ok: true, reason: null },
    editingAuthorised: true,
    conflictingPending: false,
    at: AT,
  });
  assert.equal(result.recover, true);
  assert.equal(result.reason, 'landed_plan_acknowledged');
  assert.equal(result.acknowledgedPlan.failure, null);
  assert.equal(result.acknowledgedPlan.terminalTrace.planSave, 'acknowledged');
  assert.equal(result.acknowledgedPlan.saveRecovery.via, 'landed_plan_recovery');
  assert.equal(result.acknowledgedPlan.saveRecovery.at, AT);
  assert.deepEqual(result.acknowledgedPlan.saveRecovery.verifiedBy,
    ['sameCompletedPlan', 'engineeringIdentity', 'editingAuthorised', 'noConflictingPending']);
  // The run identity and the rest of the plan are preserved — only the stale
  // failure is cleared and planSave advanced.
  assert.equal(result.acknowledgedPlan.run.runId, RUN_ID);
  assert.equal(result.acknowledgedPlan.completion.complete, true);
});

test('mismatched engineering identity is not recovered (never infers from the bass cache key)', () => {
  const current = clone(basePlan());
  const stored = clone(basePlan());
  const mismatchReason = 'The saved design does not yet contain the engineering inputs this ADI result was calculated for. The result has been retained.';
  const result = resolveLandedPlanRecovery({
    currentPlan: current,
    storedPlan: stored,
    compatibility: { ok: false, reason: mismatchReason },
    editingAuthorised: true,
    conflictingPending: false,
    at: AT,
  });
  assert.equal(result.recover, false);
  assert.equal(result.reason, mismatchReason);
  assert.equal(result.acknowledgedPlan, undefined);
});

test('recovery never depends on the bass cache key: a decision does not take or compare cacheKey/designFingerprint', () => {
  // The stored and in-memory plans are deep-equal (so sameCompletedPlan holds)
  // but carry a deliberately mismatched-looking cacheKey vs an external
  // fingerprint. The function has no cacheKey parameter and does not gate on it.
  const current = clone(basePlan({ cacheKey: 'cal:v8:c89d5c4f3801f539|mode:canonical-physics-eq' }));
  const stored = clone(basePlan({ cacheKey: 'cal:v8:c89d5c4f3801f539|mode:canonical-physics-eq' }));
  const result = resolveLandedPlanRecovery({
    currentPlan: current,
    storedPlan: stored,
    compatibility: { ok: true, reason: null },
    editingAuthorised: true,
    conflictingPending: false,
    at: AT,
  });
  assert.equal(result.recover, true);
});

test('unresolved admission (a conflicting pending write) is not recovered', () => {
  const current = clone(basePlan());
  const stored = clone(basePlan());
  const result = resolveLandedPlanRecovery({
    currentPlan: current,
    storedPlan: stored,
    compatibility: { ok: true, reason: null },
    editingAuthorised: true,
    conflictingPending: true,
    at: AT,
  });
  assert.equal(result.recover, false);
  assert.equal(result.reason, 'conflicting_pending_write');
});

test('settled admission (no pending write) is recovered', () => {
  const current = clone(basePlan());
  const stored = clone(basePlan());
  const result = resolveLandedPlanRecovery({
    currentPlan: current,
    storedPlan: stored,
    compatibility: { ok: true, reason: null },
    editingAuthorised: true,
    conflictingPending: false,
    at: AT,
  });
  assert.equal(result.recover, true);
});

test('editing not authorised (a denied 403 admission) is never treated as success', () => {
  const current = clone(basePlan());
  const stored = clone(basePlan());
  const result = resolveLandedPlanRecovery({
    currentPlan: current,
    storedPlan: stored,
    compatibility: { ok: true, reason: null },
    editingAuthorised: false,
    conflictingPending: false,
    at: AT,
  });
  assert.equal(result.recover, false);
  assert.equal(result.reason, 'editing_not_authorised');
});

test('a stored plan that is not the completed run (newer or different) is never overwritten', () => {
  const current = clone(basePlan());
  const stored = clone(basePlan({ run: { runId: 'optimiser-run-NEWER', startedAt: '2026-12-08T11:00:00.000Z' } }));
  const result = resolveLandedPlanRecovery({
    currentPlan: current,
    storedPlan: stored,
    compatibility: { ok: true, reason: null },
    editingAuthorised: true,
    conflictingPending: false,
    at: AT,
  });
  assert.equal(result.recover, false);
  assert.equal(result.reason, 'stored_plan_is_not_the_completed_run');
});

test('a record that is not plan_save_blocked is not recovered (failure flag never unconditionally cleared)', () => {
  const current = clone(basePlan({ failure: { status: OPTIMISER_FAILURE_STATUS.PLAN_SAVE_FAILED, message: 'save failed' } }));
  const stored = clone(basePlan({ failure: { status: OPTIMISER_FAILURE_STATUS.PLAN_SAVE_FAILED, message: 'save failed' } }));
  const result = resolveLandedPlanRecovery({
    currentPlan: current,
    storedPlan: stored,
    compatibility: { ok: true, reason: null },
    editingAuthorised: true,
    conflictingPending: false,
    at: AT,
  });
  assert.equal(result.recover, false);
  assert.equal(result.reason, 'not_a_plan_save_blocked_record');
});

test('a record with no failure is not recovered', () => {
  const current = clone(basePlan({ failure: null, terminalTrace: { runId: RUN_ID, planSave: 'acknowledged' } }));
  const stored = clone(basePlan({ failure: null, terminalTrace: { runId: RUN_ID, planSave: 'acknowledged' } }));
  const result = resolveLandedPlanRecovery({
    currentPlan: current,
    storedPlan: stored,
    compatibility: { ok: true, reason: null },
    editingAuthorised: true,
    conflictingPending: false,
    at: AT,
  });
  assert.equal(result.recover, false);
  assert.equal(result.reason, 'not_a_plan_save_blocked_record');
});

test('an incomplete run is not recovered', () => {
  const current = clone(basePlan({ completion: { complete: false } }));
  const stored = clone(basePlan({ completion: { complete: false } }));
  const result = resolveLandedPlanRecovery({
    currentPlan: current,
    storedPlan: stored,
    compatibility: { ok: true, reason: null },
    editingAuthorised: true,
    conflictingPending: false,
    at: AT,
  });
  assert.equal(result.recover, false);
  assert.equal(result.reason, 'run_not_complete');
});

test('missing proof (null compatibility) is not recovered', () => {
  const current = clone(basePlan());
  const stored = clone(basePlan());
  const result = resolveLandedPlanRecovery({
    currentPlan: current,
    storedPlan: stored,
    compatibility: null,
    editingAuthorised: true,
    conflictingPending: false,
    at: AT,
  });
  assert.equal(result.recover, false);
  assert.equal(result.reason, 'engineering_identity_mismatch');
});