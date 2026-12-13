import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveActiveVersionIdentity, VERSION_IDENTITY } from '../src/components/versions/activeVersionIdentity.js';

const v1 = { id: 'v1', version_name: 'Current Design' };
const v2 = { id: 'v2', version_name: 'Option B' };

test('names the loaded version once the list resolves', () => {
  const r = resolveActiveVersionIdentity({ loadedVersionId: 'v1', versions: [v1, v2], activeVersionId: 'v1' });
  assert.equal(r.state, VERSION_IDENTITY.RESOLVED);
  assert.equal(r.name, 'Current Design');
  assert.equal(r.isCurrent, true);
});

test('a saved (non-active) version is named and flagged not current', () => {
  const r = resolveActiveVersionIdentity({ loadedVersionId: 'v2', versions: [v1, v2], activeVersionId: 'v1' });
  assert.equal(r.name, 'Option B');
  assert.equal(r.isCurrent, false);
});

test('loading only while the list is genuinely loading', () => {
  const r = resolveActiveVersionIdentity({ loadedVersionId: 'v1', versions: [], listLoading: true });
  assert.equal(r.state, VERSION_IDENTITY.LOADING);
});

test('unknown active pointer never claims "viewing saved version"', () => {
  const r = resolveActiveVersionIdentity({ loadedVersionId: 'v1', versions: [v1], activeVersionId: null });
  assert.equal(r.name, 'Current Design');
  assert.equal(r.isCurrent, null);
});

test('a failed list is not an endless loading state; the loaded record still names the version', () => {
  const failed = resolveActiveVersionIdentity({ loadedVersionId: 'v1', versions: [], listError: 'x', fallbackPending: false });
  assert.equal(failed.state, VERSION_IDENTITY.UNAVAILABLE);
  const recovered = resolveActiveVersionIdentity({ loadedVersionId: 'v1', versions: [], listError: 'x', fallbackRecord: v1 });
  assert.equal(recovered.state, VERSION_IDENTITY.RESOLVED);
  assert.equal(recovered.name, 'Current Design');
});