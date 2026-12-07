import assert from 'node:assert/strict';
import test from 'node:test';
import { withBassCacheWriteLock } from '../src/components/room/bass/bassCacheWriteLock.js';
import { canRequestSharedPublication, currentEngineeringPublication } from '../src/components/engineering/currentEngineeringPublication.js';
import { shouldArmDesignAutosave } from '../src/components/state/autosaveIntent.js';
import { reconcileSharedSave } from '../src/components/state/sharedSaveOutcome.js';

test('publication waits for target-cache settlement under the shared cache lock', async () => {
  const key = 'controlled-project::version';
  const settle = Promise.withResolvers();
  const trace = [];
  const cacheWrite = withBassCacheWriteLock(key, async () => {
    trace.push('cache admitted');
    await settle.promise;
    trace.push('cache settled');
  });
  const publishing = withBassCacheWriteLock(key, () => trace.push('publication admission'));
  await Promise.resolve();
  await Promise.resolve();
  assert.deepEqual(trace, ['cache admitted']);
  settle.resolve();
  await Promise.all([cacheWrite, publishing]);
  assert.deepEqual(trace, ['cache admitted', 'cache settled', 'publication admission']);
});

test('reuse requires the exact audited pointer and the correct project, version and bass identity', () => {
  const expected = { projectId: 'p', versionId: 'v', engineeringFingerprint: 'eng:a', bassFingerprint: 'cal:a' };
  const publication = { engineering_fingerprint: 'eng:a', provenance: { bass_fingerprint: 'cal:a' },
    report_snapshot: { report_project: { project_id: 'p', version_id: 'v' } } };
  const read = { status: 'published', readState: 'success', publication,
    version: { id: 'v', published_fingerprint: 'eng:a' },
    acknowledgement: { complete: true, fingerprint_matches: true, durably_published: true } };
  assert.equal(currentEngineeringPublication(read, expected), publication);
  assert.equal(currentEngineeringPublication({ ...read, status: 'stale' }, expected), null);
  assert.equal(currentEngineeringPublication({ ...read, readState: 'failed' }, expected), null);
  assert.equal(currentEngineeringPublication({ ...read, acknowledgement: { ...read.acknowledgement, complete: false } }, expected), null);
  assert.equal(currentEngineeringPublication({ ...read, version: { ...read.version, published_fingerprint: 'eng:b' } }, expected), null);
  for (const key of Object.keys(expected)) {
    assert.equal(currentEngineeringPublication(read, { ...expected, [key]: 'unrelated' }), null, key);
  }
});

test('opening a designer section does not arm autosave; ordinary design input still can', () => {
  const panel = {};
  const target = { closest: selector => selector === '[data-design-view-control]' ? panel : null };
  assert.equal(shouldArmDesignAutosave({ type: 'pointerup', target }), false);
  assert.equal(shouldArmDesignAutosave({ type: 'keydown', target }), false);
  assert.equal(shouldArmDesignAutosave({ type: 'input', target: { closest: () => null } }), true);
  assert.equal(shouldArmDesignAutosave({ type: 'pointerup', target: { closest: () => null } }), true);
});

test('ambiguous save settles only its exact committed operation and live fence', async () => {
  const readDesign = async () => ({
    project: { id: 'p', room_width: 4.26 },
    version: { project_id: 'p', updated_date: '2026-12-07T13:27:25.888Z',
      design_state: { _sharedEditBy: 'editor', _sharedSaveId: 'save-1' } },
  });
  const holder = { actor: 'editor', fence: 68, expiresAt: Date.now() + 20000 };
  let settled = 0;
  const args = {
    projectId: 'p', fence: 68, saveId: 'save-1', revision: '2026-12-07T13:25:00Z',
    sharedFields: { room_width: 4.26 }, readDesign,
    readHolder: async () => ({ active: true, holder, pending: { id: 'save-1', actor: 'editor' } }),
    isCurrent: () => true, settle: async () => { settled++; return true; },
  };
  assert.equal((await reconcileSharedSave(args)).revision, '2026-12-07T13:27:25.888Z');
  assert.equal(await reconcileSharedSave({ ...args, sharedFields: { room_width: 5 } }), null);
  assert.equal(await reconcileSharedSave({ ...args, readHolder: async () => ({ active: false, holder }) }), null);
  assert.equal(await reconcileSharedSave({ ...args, readHolder: async () => ({ active: true, holder, pending: { id: 'other' } }) }), null);
  assert.equal(await reconcileSharedSave({ ...args, readHolder: async () => ({ active: true, holder: { ...holder, expiresAt: 0 } }) }), null);
  assert.equal(await reconcileSharedSave({ ...args, isCurrent: () => false }), null);
  assert.equal(settled, 1);
});


test('publication does not dispatch against an occupied, unverifiable or superseded grant', () => {
  const now = 100;
  const holder = { active: true, editing_enabled: true, holder: { fence: 68, expiresAt: 200 }, pending: null };
  assert.equal(canRequestSharedPublication(holder, 68, now), true);
  assert.equal(canRequestSharedPublication({ ...holder, pending: { id: 'cache-write' } }, 68, now), false);
  assert.equal(canRequestSharedPublication({ ...holder, pending: undefined }, 68, now), false);
  assert.equal(canRequestSharedPublication(holder, 67, now), false);
  assert.equal(canRequestSharedPublication(holder, 68, 200), false);
  assert.equal(canRequestSharedPublication({ ...holder, active: false }, 68, now), false);
});
