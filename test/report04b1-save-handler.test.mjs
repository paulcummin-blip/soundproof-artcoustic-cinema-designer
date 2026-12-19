/**
 * REPORT-04B.1 — the real saveDesignContext handler against in-memory records:
 * correction, removal, no-reason, note handling and version isolation.
 * No network, no hosted storage, no AI.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { upstreamFailure } from '../base44/shared/sharePilotDiagnostics.js';
import * as model from '../base44/shared/designContext/designContextModel.js';
import * as persistence from '../base44/shared/designContext/designContextPersistence.js';
import { resolveDesignContextAccess } from '../base44/shared/designContext/designContextAccess.js';

const source = readFileSync('base44/functions/saveDesignContext/entry.ts', 'utf8')
  .replace(/^import[\s\S]*?from '[^']+';\n/gm, '').replace('export default async function(req)', 'return async function(req)');
const user = { id: 'u', email: 'dealer@example.test' };
const item = (id, answer, status = 'answered') => ({
  question_id: id, question: `Q ${id}`, area: `Area ${id}`, status, answer: status === 'answered' ? answer : null, decision_fingerprint: `fp-${id}`,
});

function fixture() {
  const rows = new Map();
  let clock = 0;
  const stamp = () => `2026-01-01T00:00:${String(++clock).padStart(2, '0')}Z`;
  const entities = {
    Project: { get: async () => ({ id: 'p', account_id: 'acct' }) },
    ProjectVersion: { get: async (id) => ({ id, project_id: 'p' }) },
    DesignContext: {
      filter: async (query) => ({ items: [...rows.values()].filter((row) => row.project_id === query.project_id && row.version_id === query.version_id) }),
      create: async (data) => { const row = { id: `ctx-${data.version_id}`, ...data }; rows.set(row.id, row); return row; },
      update: async (id, data) => { rows.set(id, { ...rows.get(id), ...data }); return rows.get(id); },
    },
  };
  const modules = {
    ...model, ...persistence, upstreamFailure, resolveDesignContextAccess,
    createClientFromRequest: () => ({ entities, auth: { me: async () => user } }),
    resolveAccountAccess: async () => ({ allowed: true, capabilities: { soundProof: true } }),
    verifyEditingLease: async () => ({ status: 'ok', grant: {} }),
  };
  delete modules.default;
  const handler = new Function(...Object.keys(modules), source)(...Object.values(modules));
  const save = async (versionId, body) => {
    const existing = rows.get(`ctx-${versionId}`) || null;
    const response = await handler(new Request('https://example.test', { method: 'POST', body: JSON.stringify({
      project_id: 'p', version_id: versionId, expected_context_revision: persistence.contextRevision(existing), ...body }) }));
    return { status: response.status, body: await response.json() };
  };
  return { rows, save, seed: (versionId, items, note = null) => rows.set(`ctx-${versionId}`, {
    id: `ctx-${versionId}`, project_id: 'p', version_id: versionId, account_id: 'acct',
    context_items: items, project_context: note, updated_at: stamp() }), stamp };
}

test('a correction replaces only that answer and leaves the rest and the note untouched', async () => {
  const f = fixture();
  f.seed('v1', [item('a', 'Alpha'), item('b', 'Bravo')], 'Keep this note');
  const res = await f.save('v1', { context_items: [{ ...item('a', 'Alpha corrected') }] });
  assert.equal(res.status, 200); assert.equal(res.body.verified, true);
  const stored = f.rows.get('ctx-v1');
  assert.equal(stored.context_items.find((i) => i.question_id === 'a').answer, 'Alpha corrected');
  assert.equal(stored.context_items.find((i) => i.question_id === 'b').answer, 'Bravo');
  assert.equal(stored.project_context, 'Keep this note', 'a request that sends no note preserves it');
});

test('removal deletes the answer from storage and verifies it; other answers survive', async () => {
  const f = fixture();
  f.seed('v1', [item('a', 'Alpha'), item('b', 'Bravo'), item('c', null, 'no_reason')], 'Note');
  const res = await f.save('v1', { removed_question_ids: ['a', 'c'], project_context: 'Note' });
  assert.equal(res.status, 200); assert.equal(res.body.removed_count, 2); assert.equal(res.body.item_count, 1);
  const stored = f.rows.get('ctx-v1');
  assert.deepEqual(stored.context_items.map((i) => i.question_id), ['b']);
  assert.equal(JSON.stringify(stored).includes('Alpha'), false, 'the deleted wording is not left in storage');
  assert.deepEqual(model.recordedIntentFromContext(stored.context_items), ['Area b: Bravo']);
});

test('the design note can be edited, then removed with an explicit null', async () => {
  const f = fixture();
  f.seed('v1', [item('a', 'Alpha')], 'Old');
  assert.equal((await f.save('v1', { project_context: 'New note' })).status, 200);
  assert.equal(f.rows.get('ctx-v1').project_context, 'New note');
  assert.equal((await f.save('v1', { project_context: null })).status, 200);
  assert.equal(f.rows.get('ctx-v1').project_context, null);
  assert.equal(f.rows.get('ctx-v1').context_items.length, 1, 'answers are preserved when only the note changes');
});

test('an empty version can gain a first note without any questionnaire', async () => {
  const f = fixture();
  const res = await f.save('v2', { project_context: 'First note' });
  assert.equal(res.status, 200);
  assert.equal(f.rows.get('ctx-v2').project_context, 'First note');
  assert.deepEqual(f.rows.get('ctx-v2').context_items, []);
});

test('editing one version never changes another', async () => {
  const f = fixture();
  f.seed('v1', [item('a', 'One')], 'Note one');
  f.seed('v2', [item('a', 'Two')], 'Note two');
  const before = JSON.stringify(f.rows.get('ctx-v2'));
  assert.equal((await f.save('v1', { removed_question_ids: ['a'], project_context: null })).status, 200);
  assert.deepEqual(f.rows.get('ctx-v1').context_items, []);
  assert.equal(JSON.stringify(f.rows.get('ctx-v2')), before);
});

test('a stale revision is refused and nothing is overwritten; saving and removing one answer together is refused', async () => {
  const f = fixture();
  f.seed('v1', [item('a', 'Alpha')]);
  const stale = await f.save('v1', { expected_context_revision: 'dc2:old', removed_question_ids: ['a'] });
  assert.equal(stale.status, 409);
  assert.equal(f.rows.get('ctx-v1').context_items.length, 1);
  const both = await f.save('v1', { context_items: [item('a', 'Again')], removed_question_ids: ['a'] });
  assert.equal(both.status, 400);
  assert.equal(f.rows.get('ctx-v1').context_items[0].answer, 'Alpha');
});

test('no-reason confirmation replaces an answer and never becomes a reason', async () => {
  const f = fixture();
  f.seed('v1', [item('a', 'Alpha')]);
  assert.equal((await f.save('v1', { context_items: [{ ...item('a'), status: 'no_reason' }] })).status, 200);
  const stored = f.rows.get('ctx-v1').context_items[0];
  assert.equal(stored.status, 'no_reason'); assert.equal(stored.answer, null);
  assert.deepEqual(model.recordedIntentFromContext(f.rows.get('ctx-v1').context_items), []);
});