import assert from 'node:assert/strict';
import { performSharedEngineeringOperation } from '../base44/shared/sharedEngineeringPersistence.js';
import { quarantineAndRelease } from '../base44/shared/engineeringCacheQuarantine.js';
import { editingAuthority } from '../base44/shared/editingAuthority.mjs';
import { compareAndSet, readGrant } from '../base44/shared/editingGrantStore.js';
import { ENGINEERING_WRITE, digestOf, pickFields } from '../base44/shared/engineeringWriteOutcome.mjs';

const CR = '6afeca03dd5d3a51b1bf7d1b';
const OWNER = '6b103d3c574489d675628ed6';
const PAUL = '6a830b2bf5c2a90e258e4ba5';
const PAUL_ACC = '6a82f6d2eab0f206c223f012';
const P = '6b12c45c7f5ab82cda166a8b';
const V = '6b12c4770d47da831e47f3bd';
const TS = '2026-12-04T10:00:00.000Z';
const STRANDED = 'ec058e6c-5b53-4640-b986-18186755257e';

const matches = (r, q) => Object.entries(q).every(([k, v]) => (v && typeof v === 'object' && v.$in ? v.$in.includes(r[k]) : r[k] === v));
let seq = 0;
const table = (rows = []) => ({
  rows, hooks: {},
  filter: async (q = {}, _s, limit = 100, skip = 0) => rows.filter((r) => matches(r, q)).slice(skip, skip + limit).map((r) => ({ ...r })),
  create: async function (d) { const row = { id: `n${++seq}`, ...d }; if (this.hooks.failBefore) throw new Error('boom'); rows.push(row); if (this.hooks.failAfter) throw new Error('response lost'); return { ...row }; },
  update: async function (id, d) { const row = rows.find((r) => r.id === id); Object.assign(row, d); return { ...row }; },
  deleteMany: async (q) => { const hit = rows.filter((r) => matches(r, q)); hit.forEach((r) => rows.splice(rows.indexOf(r), 1)); return { deleted: hit.length }; },
  updateMany: async (q, u) => { const hit = rows.filter((r) => matches(r, q)); hit.forEach((r) => Object.assign(r, u.$set)); return { updated: hit.length }; },
});
const build = ({ active = true } = {}) => ({
  User: table([
    { id: OWNER, role: 'user', account_id: CR, is_verified: true, soundproof_access_enabled: true },
    { id: PAUL, role: 'user', account_id: PAUL_ACC, is_verified: true, soundproof_access_enabled: true },
  ]),
  AccountMembership: table([
    { id: '6b10396782a1085403b7d33c', user_id: OWNER, account_id: CR, status: 'active', access_level: 'FULL_ACCESS' },
    { id: '6a830ea1be5e4f5cc807b130', user_id: PAUL, account_id: PAUL_ACC, status: 'active', access_level: 'FULL_ACCESS' },
  ]),
  Account: table([CR, PAUL_ACC].map((id) => ({ id, status: 'active', soundproof_eligible: true }))),
  Project: table([
    { id: P, account_id: CR, active_version_id: V, controlled_save: true, updated_date: TS },
    { id: 'a-proj', account_id: 'acc-a', controlled_save: false },
  ]),
  ProjectVersion: table([
    { id: V, project_id: P, account_id: CR, controlled_save: true, updated_date: TS },
    { id: 'a-ver', project_id: 'a-proj', account_id: 'acc-a' },
  ]),
  ProjectSharePilotGrant: table([{
    id: 'g1', created_date: '2026-12-01', project_id: P, version_id: V, owner_account_id: CR, owner_user_id: OWNER,
    recipient_account_id: PAUL_ACC, recipient_user_id: PAUL, active, generation: 1, revision: 0, fence: 3,
    holder: { actor: PAUL, session: 's1', fence: 3, expiresAt: Date.now() + 600000 }, pending: null,
  }]),
  ProjectAnalysisCache: table(), Stage1PlacementCache: table(), Stage2PlacementCache: table(), OptimiserRunHistory: table(),
  EngineeringCacheQuarantine: table(), MonitoredOperation: table(),
});
const PAUL_S = { id: PAUL, role: 'user', account_id: PAUL_ACC };
const OWNER_S = { id: OWNER, role: 'user', account_id: CR };
const A = { id: 'user-a', role: 'user', account_id: 'acc-a' };
const STRANGER = { id: 'user-x', role: 'user', account_id: 'acc-x' };
const ctl = { editing_session: 's1', editing_fence: 3 };
const run = (db, session, body, extra = {}) => performSharedEngineeringOperation(db, {
  session, sharedEditingEnabled: true, sharePilotEnabled: true, ownerAccountId: session.account_id,
  body: { project_id: P, version_id: V, ...body }, ...extra,
});
const grant = (db) => db.ProjectSharePilotGrant.rows[0];
const S1 = 'Stage1PlacementCache';
const S2 = 'Stage2PlacementCache';
const read = async (db, session, entity, extra = {}) => (await run(db, session, { entity, op: 'filter', limit: 5, ...extra })).body.records;
const diag = (db) => db.MonitoredOperation.rows.filter((r) => r.operation_type === 'engineering_cache_write');
let r; let db;

// ── 1. STEP-3: successful persistence is one write: no stamp, no pending, no success record ─
db = build();
for (const entity of [S1, S2]) {
  const revisionBefore = grant(db).revision;
  r = await run(db, PAUL_S, { entity, op: 'create', data: { current_fingerprint: 'fp1', status: 'complete' }, ...ctl });
  assert.deepEqual([r.status, 'editing_settled' in r.body, grant(db).pending, grant(db).revision], [200, false, null, revisionBefore], `${entity} persists without admission`);
  assert.equal(r.body.record.cache_op_id, undefined, 'a replaceable cache row carries no operation identity');
  assert.equal((await read(db, PAUL_S, entity)).length, 1, `${entity} is eligible and readable`);
}
assert.equal(diag(db).length, 0, 'a successful cache write adds no System Health writes');

// ── 2. Failed creation: cache failure never blocks design work ───────────────
db = build();
db[S2].hooks.failBefore = true;
r = await run(db, PAUL_S, { entity: S2, op: 'create', data: { current_fingerprint: 'f' }, ...ctl });
assert.deepEqual([r.status, r.body.error, grant(db).pending], [409, 'WRITE_UNCERTAIN', null], 'a failed cache write leaves nothing pending');
const failed = diag(db)[0];
assert.deepEqual([failed.state, failed.error_code, failed.stage_timeline.map((t) => t.stage).slice(-1)[0]], ['failed', 'WRITE_UNCERTAIN', 'write_rejected']);
db[S2].hooks.failBefore = false;
r = await run(db, PAUL_S, { entity: S2, op: 'create', data: { current_fingerprint: 'regen' }, ...ctl });
assert.deepEqual([r.status, grant(db).pending], [200, null], 'regeneration succeeds immediately');
assert.equal(db.EngineeringCacheQuarantine.rows.length, 0, 'nothing is quarantined');
assert.equal(grant(db).holder.session, 's1', 'exclusive editing authority is retained');
assert.equal((await read(db, PAUL_S, S2))[0].current_fingerprint, 'regen');

// ── 3. A historically quarantined operation stays ineligible ─────────────────
const lateOp = 'historic-op';
db.EngineeringCacheQuarantine.rows.push({ id: 'qm', project_id: P, version_id: V, cache_entity: S2, operation_id: lateOp, stamped: true, plan_op: 'create', plan_fields: [], plan_digest: null });
db[S2].rows.push({ id: 'late', project_id: P, version_id: V, account_id: CR, current_fingerprint: 'f', cache_op_id: lateOp, updated_date: '2030-01-01' });
let rows = await read(db, PAUL_S, S2, { limit: 5 });
assert.ok(!rows.some((x) => x.id === 'late'), 'late write never selected, even though project/version/fingerprint match');
assert.equal(rows.length, 1);
r = await run(db, PAUL_S, { entity: S2, op: 'update', id: 'late', data: { status: 'complete' }, ...ctl });
assert.deepEqual([r.status, r.body.error], [409, 'CACHE_RECORD_QUARANTINED'], 'a quarantined row cannot be revived by update');
r = await run(db, PAUL_S, { entity: S2, op: 'update_many', query: { id: 'late' }, update: { $set: { one_sub_result: { x: 1 } } }, ...ctl });
assert.equal(r.body.error, 'CACHE_RECORD_QUARANTINED');

// ── 4. Duplicates and superseded generations ─────────────────────────────────
db[S2].rows.push({ id: 'late2', project_id: P, version_id: V, account_id: CR, current_fingerprint: 'f', cache_op_id: lateOp, updated_date: '2031-01-01' });
rows = await read(db, PAUL_S, S2, { limit: 1 });
assert.deepEqual(rows.map((x) => x.current_fingerprint), ['regen'], 'duplicates of a quarantined op are excluded; limit still fills from eligible rows');

// ── 5. Lost write response: the replaceable cache is simply written again ────
db = build();
db[S2].hooks.failAfter = true;
const data = { current_fingerprint: 'lost', status: 'complete' };
r = await run(db, PAUL_S, { entity: S2, op: 'create', data, ...ctl });
assert.equal(r.body.error, 'WRITE_UNCERTAIN');
assert.equal(grant(db).pending, null, 'no pending operation is left to recover');
db[S2].hooks.failAfter = false;
r = await run(db, PAUL_S, { entity: S2, op: 'create', data, ...ctl });
assert.deepEqual([r.status, grant(db).pending, db[S2].rows.length], [200, null, 2], 'the retry succeeds; duplicates are tolerated by readers');
assert.equal((await read(db, PAUL_S, S2, { limit: 5 })).length, 2);
assert.equal(db.EngineeringCacheQuarantine.rows.length, 0);

// ── 6. A historical unaccepted operation row is still not used ───────────────
db = build();
db[S2].rows.push({ id: 'inflight', project_id: P, version_id: V, account_id: CR, cache_op_id: 'op-pending' });
assert.equal((await read(db, PAUL_S, S2)).length, 0, 'an unaccepted historical row is not eligible');
// A full rewrite of that row clears the historical stamp, so fresh content is eligible.
r = await run(db, PAUL_S, { entity: S2, op: 'update', id: 'inflight', data: { current_fingerprint: 'fresh', status: 'complete' }, ...ctl });
assert.equal(r.status, 200);
assert.deepEqual((await read(db, PAUL_S, S2)).map((x) => x.current_fingerprint), ['fresh'], 'rewritten content is eligible');

// ── 7. Authoritative saves and publications are never released ───────────────
for (const entity of ['ProjectVersion', 'EngineeringPublication']) {
  db = build();
  grant(db).pending = { id: 'auth-save', actor: PAUL, fence: 3, admittedAt: Date.now(), plan: { writes: [{ entity, id: V, projectId: P, versionId: V, revision: TS }] } };
  const q = await quarantineAndRelease(db, { grantId: 'g1', actor: PAUL });
  assert.equal(q.status, 'not_quarantinable');
  assert.ok(grant(db).pending, `${entity} stays unresolved`);
  r = await run(db, PAUL_S, { entity: S2, op: 'create', data: { current_fingerprint: 'z' }, ...ctl });
  assert.equal(r.status, 200, 'a cache write is not blocked by a pending authoritative save');
  assert.equal(grant(db).pending.id, 'auth-save', 'and it neither releases nor alters it');
  r = await run(db, PAUL_S, { entity: 'ProjectAnalysisCache', op: 'create', data: { current_fingerprint: 'z' }, ...ctl });
  assert.equal(r.body.error, 'RECOVERY_REQUIRED', 'an authoritative write still meets the pending save');
  assert.equal(db.EngineeringCacheQuarantine.rows.length, 0);
}

// ── 8. The stranded historical operation ─────────────────────────────────────
db = build();
const histData = { current_fingerprint: 'hist', status: 'complete', project_id: P, version_id: V, account_id: CR };
const histFields = Object.keys(histData);
const histWrite = { entity: ENGINEERING_WRITE, cacheEntity: S2, op: 'create', projectId: P, versionId: V, accountId: CR, fields: histFields, digest: await digestOf(pickFields(histData, histFields)) };
grant(db).pending = { id: STRANDED, actor: PAUL, fence: 3, admittedAt: Date.now(), plan: { writes: [histWrite] } };
db[S2].rows.push({ id: 'legacy-ok', project_id: P, version_id: V, account_id: CR, current_fingerprint: 'older', status: 'complete' });
// The existing recovery path still clears a historical pending cache write (no new one can arise).
db[S2].rows.push({ id: 'stranded-late', ...histData });
assert.equal((await quarantineAndRelease(db, { grantId: 'g1', actor: OWNER })).status, 'denied', 'only the pending actor');
const q = await quarantineAndRelease(db, { grantId: 'g1', actor: PAUL });
assert.equal(q.status, 'quarantined');
assert.deepEqual([grant(db).pending, grant(db).holder?.session], [null, 's1']);
const marker = db.EngineeringCacheQuarantine.rows[0];
assert.deepEqual([marker.operation_id, marker.stamped, marker.plan_digest], [STRANDED, false, histWrite.digest]);
// Late-arriving result after quarantine, including one with a later timestamp and a duplicate.
db[S2].rows.push({ id: 'stranded-late-2', ...histData, updated_date: '2040-01-01' });
assert.deepEqual((await read(db, PAUL_S, S2)).map((x) => x.id), ['legacy-ok'], 'historical late/duplicate results stay permanently ineligible');
assert.deepEqual((await read(db, OWNER_S, S2)).map((x) => x.id), ['legacy-ok'], 'same rule for the owner');
// A regeneration is a new calculation with its own content, so it is eligible.
r = await run(db, PAUL_S, { entity: S2, op: 'create', data: { current_fingerprint: 'hist-regen', status: 'complete', total_runtime_ms: 1234 }, ...ctl });
assert.equal(r.status, 200);
assert.ok((await read(db, PAUL_S, S2)).some((x) => x.total_runtime_ms === 1234), 'regenerated content is eligible');
assert.equal(diag(db).some((d) => d.stage_timeline.some((t) => t.stage === 'quarantined')), true, 'quarantine is diagnosed');

// ── 9. Account isolation, unrelated and revoked access, ordinary dealers ─────
db = build();
await run(db, PAUL_S, { entity: S2, op: 'create', data: { current_fingerprint: 'iso' }, ...ctl });
assert.equal((await run(db, STRANGER, { entity: S2, op: 'filter' })).status, 403);
assert.equal((await run(db, A, { entity: S2, op: 'filter' })).status, 403);
db = build({ active: false });
assert.equal((await run(db, PAUL_S, { entity: S2, op: 'filter' })).status, 403, 'revoked collaborator denied');
db = build();
const before = JSON.stringify(grant(db));
r = await run(db, A, { project_id: 'a-proj', version_id: 'a-ver', entity: S1, op: 'create', data: { current_fingerprint: 'plain' } });
assert.deepEqual([r.status, 'editing_settled' in r.body, db[S1].rows.length], [200, false, 1]);
assert.equal(r.body.record.cache_op_id, undefined, 'dealer-owned cache writes carry no operation identity');
assert.equal((await read(db, A, S1, { project_id: 'a-proj', version_id: 'a-ver' })).length, 1);
assert.equal(JSON.stringify(grant(db)), before);
assert.equal(diag(db).length, 0, 'ordinary dealer writes add no diagnostics writes');

// ── 10. Legacy compatibility: rows without an identity remain readable ───────
db = build();
db[S1].rows.push({ id: 'old', project_id: P, version_id: V, current_fingerprint: 'legacy' });
assert.deepEqual((await read(db, PAUL_S, S1)).map((x) => x.id), ['old']);

console.log('SHARE-02R2 recoverable placement cache authority: all assertions passed');