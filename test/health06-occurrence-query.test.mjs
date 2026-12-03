import test from 'node:test';
import assert from 'node:assert/strict';
import { occurrenceFilter, queryOccurrences } from '../base44/shared/systemHealth/occurrenceQuery.js';
import { safeReleaseIdentity, backendReleaseIdentity } from '../base44/shared/systemHealth/releaseIdentity.js';

const id = n => n.toString(16).padStart(24, '0');
const start = '2026-12-01T00:00:00.000Z';
const end = '2026-12-02T00:00:00.000Z';

test('validates filters and bounds a date window without including its end', () => {
  const scope = { start, end, account_id: id(1), project_id: id(2), version_id: id(3),
    severity: 'high', operation: 'data:Project.filter', frontend_build_id: 'build-1', backend_release_id: 'release-1' };
  const { start: from, end: through, ...filters } = scope;
  assert.deepEqual(occurrenceFilter(scope), { timestamp: { $gte: from, $lt: through }, ...filters });
  assert.equal(occurrenceFilter({ ...scope, severity: { $ne: null } }), null);
  assert.equal(occurrenceFilter({ ...scope, start: end }), null);
});

test('counts all matching occurrences across batches and returns a projected page', async () => {
  const dataset = Array.from({ length: 225 }, (_, i) => ({
    id: id(i + 1), timestamp: start, operation: 'save', frontend_build_id: 'build-1',
    account_id: i === 0 ? null : id(i % 2 + 1), project_id: id(4), client_name: 'must not be returned',
  })).reverse();
  dataset.unshift({ id: id(999), timestamp: end, operation: 'save', frontend_build_id: 'build-1' });
  const entity = { async filter(query, sort, limit) {
    assert.equal(sort, '-id');
    return dataset.filter(row => row.timestamp >= query.timestamp.$gte && row.timestamp < query.timestamp.$lt &&
      row.frontend_build_id === query.frontend_build_id && (!query.id || row.id < query.id.$lt)).slice(0, limit);
  } };
  const accounts = { async filter(query) {
    assert.deepEqual(new Set(query.id.$in), new Set([id(1), id(2)]));
    return [{ id: id(1), account_type: 'dealer' }, { id: id(2), account_type: 'internal' }];
  } };
  const result = await queryOccurrences(entity, accounts, occurrenceFilter({ start, end, frontend_build_id: 'build-1' }), 9);
  assert.equal(result.total, 225);
  assert.equal(result.rows.length, 25);
  assert.equal(result.rows.at(-1).id, id(1));
  assert.equal(result.affectedDealers, 1);
  assert.equal(result.affectedProjects, 1);
  assert.equal(result.missing.account_id, 1);
  assert.equal(result.missing.backend_release_id, 225);
  assert.equal(result.rows[0].client_name, undefined);
});

test('release identifiers reject arbitrary input and missing runtime identity remains unknown', () => {
  assert.equal(safeReleaseIdentity('abc-123'), 'abc-123');
  assert.equal(safeReleaseIdentity('https://example.com/token'), null);
  assert.equal(backendReleaseIdentity(), null);
});
