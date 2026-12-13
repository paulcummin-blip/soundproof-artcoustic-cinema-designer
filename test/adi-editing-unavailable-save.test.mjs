import test from 'node:test';
import assert from 'node:assert/strict';
import { editingUnavailableError, isEditingUnavailable, EDITING_UNAVAILABLE_MESSAGE, PERSISTENCE_OUTCOME } from '../src/components/room/bass/persistenceOutcome.js';
import { completedPlanFailure } from '../src/components/room/bass/optimiserPlan/completedPlanSave.js';
import { OPTIMISER_FAILURE_STATUS } from '../src/components/room/bass/optimiserPlan/optimiserPlanConstants.js';
import { decideAutomaticElectronicRun } from '../src/components/room/bass/optimiseWorkflow/automaticElectronicOptimisation.js';

test('missing editing authority is a retained, blocked save with a calm message, not a failure', () => {
  const error = editingUnavailableError(new Error('another editor'));
  assert.equal(isEditingUnavailable(error), true);
  assert.equal(error.outcome ?? PERSISTENCE_OUTCOME.ADMISSION_DENIED, PERSISTENCE_OUTCOME.ADMISSION_DENIED);
  const failure = completedPlanFailure(error);
  assert.equal(failure.status, OPTIMISER_FAILURE_STATUS.PLAN_SAVE_BLOCKED);
  assert.equal(failure.message, EDITING_UNAVAILABLE_MESSAGE);
  assert.equal(failure.editingUnavailable, true);
  assert.equal(isEditingUnavailable(new Error('network')), false);
});

test('automatic electronic run does not start without editing authority', () => {
  const decision = decideAutomaticElectronicRun({ editingAvailable: false, hasCanonicalInstances: true });
  assert.equal(decision.run, false);
  assert.equal(decision.reason, 'editing_unavailable');
});