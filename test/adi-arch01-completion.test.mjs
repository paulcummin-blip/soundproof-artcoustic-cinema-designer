import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stampCompletion, isVerifiedCompletion, deriveNoChangeReceipt } from '../src/components/room/bass/optimiserPlan/adiCompletion.js';

const ids = { projectId: 'p', versionId: 'v' };
const base = { projectId: 'p', versionId: 'v', designFingerprint: 'd', resultFingerprint: 'r', run: { runId: 'run1' } };

// no-changes: explicit completion derives a receipt; no settings write needed
const done = stampCompletion(base, { outcome: 'no_useful_improvement' });
assert.equal(deriveNoChangeReceipt(done, ids).status, 'no-changes');
assert.equal(deriveNoChangeReceipt(stampCompletion(base, { outcome: 'trade_off' }), ids).status, 'not-applied');

// incomplete / failed / cancelled never become a completed result
for (const o of ['failed', 'evaluation_incomplete', 'cancelled', 'blocked', null]) {
  assert.equal(deriveNoChangeReceipt(stampCompletion(base, { outcome: o }), ids), null);
}
assert.equal(deriveNoChangeReceipt(stampCompletion({ ...base, failure: { status: 'x' } }, { outcome: 'no_useful_improvement' }), ids), null);

// absence of completion (legacy plan) is never inferred as success
assert.equal(deriveNoChangeReceipt(base, ids), null);

// an actual electronic change is not a no-change receipt
assert.equal(deriveNoChangeReceipt(stampCompletion(base, { outcome: 'actionable_plan', electronicChangesApplied: true }), ids), null);

// identity binding: wrong version, stale fingerprints, different run
assert.equal(isVerifiedCompletion(done, { projectId: 'p', versionId: 'other' }), false);
assert.equal(isVerifiedCompletion({ ...done, designFingerprint: 'changed' }, ids), false);
assert.equal(isVerifiedCompletion({ ...done, resultFingerprint: 'changed' }, ids), false);
assert.equal(isVerifiedCompletion({ ...done, run: { runId: 'run2' } }, ids), false);

// completion is part of the canonical serialisation, so cold reopen restores it
const src = readFileSync(new URL('../src/components/room/bass/optimiserPlan/optimiserPlanPersistence.js', import.meta.url), 'utf8');
assert.ok(/completion: plan\.completion/.test(src));
assert.equal(deriveNoChangeReceipt(JSON.parse(JSON.stringify(done)), ids).status, 'no-changes');

// the no-changes path no longer rewrites electronic settings
const flow = readFileSync(new URL('../src/components/room/bass/optimiseWorkflow/OptimiseAndCalculate.jsx', import.meta.url), 'utf8');
assert.ok(!/status:noBenefit\?"no-changes"/.test(flow));

// history is not a presentation prerequisite
const view = readFileSync(new URL('../src/components/room/bass/optimiserPlan/useOptimiserPlanView.js', import.meta.url), 'utf8');
assert.ok(/identitySuppressed = false &&/.test(view));

console.log('completion bytes', JSON.stringify(done.completion).length);
console.log('ok');