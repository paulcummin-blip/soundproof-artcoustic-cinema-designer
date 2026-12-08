import assert from 'node:assert/strict';
import { performSharedEngineeringOperation } from '../base44/shared/sharedEngineeringPersistence.js';
import { quarantineAndRelease } from '../base44/shared/engineeringCacheQuarantine.js';
import { ENGINEERING_WRITE, digestOf, pickFields } from '../base44/shared/engineeringWriteOutcome.mjs';

// STEP 3 — replaceable Stage 1/2 placement caches are one conditional write under the
// live editing lease. This suite proves the simpler behaviour AND that it cannot
// overwrite newer valid evidence after handover, lease expiry or revocation.

const CR = '6afeca03dd5d3a51b1bf7d1b';
const OWNER = '6b103d3c574489d675628ed6';
const PAUL = '6a830b2bf5c2a90e258e4ba5';
const PAUL_ACC = '6a82f6d2eab0f206c223f012';
const P = '6b12c45c7f5ab82cda166a8b';
const V = '6b12c4770d47da831e47f3bd';
const TS = '2026-12-04T10:00:00.000Z';

const matches = (r, q) => Object.entries(q).every(([k, v]) => (v && typeof v === 'object' && v.$in ? v.$in.includes(r[k]) : r[k] === v));
let seq = 0;
const table = (rows = []) => ({
  rows, hooks: {},
  filter: async (q = {}, _s, limit = 100, skip = 0) => rows.filter((r) => matches(r, q)).slice(skip, skip + limit).map((r) => ({ ...r })),
  // `beforeWrite` runs between the lease check and the mutation: the race window.
  create: async function (d) { await this.hooks.beforeWrite?.(); const row = { id: `n${++seq}`, ...d }; rows.push(row); return { ...row }; },
  update: async function (id, d) { await this.hooks.beforeWrite?.(); const row = rows.find((r) => r.id === id); Object.assign(row, d); return { ...row }; },
  deleteMany: async (q) => { const hit = rows.filter((r) => matches(r, q)); hit.forEach((r) => rows.splice(rows.indexOf(r), 1)); return { deleted: hit.length }; },
  updateMany: async function (q, u) { await this.hooks.beforeWrite?.(); const hit = rows.filter((r) => matches(r, q)); hit.forEach((r) => Object.assign(r, u.$set)); return { updated: hit.length }; },
});
const build = () => ({
  User: table([
    { id: OWNER, role: 'user', account_id: CR, is_verified: true, soundproof_access_enabled: true },
    { id: PAUL, role: 'user', account_id: PAUL_ACC, is_verified: true, soundproof_access_enabled: true },
  ]),
  AccountMembership: table([
    { id: '6b10396782a1085403b7d33c', user_id: OWNER, account_id: CR, status: 'active', access_level: 'FULL_ACCESS' },
    { id: '6a830ea1be5e4f5cc807b130', user_id: PAUL, account_id: PAUL_ACC, status: 'active', access_level: 'FULL_ACCESS' },
  ]),
  Account: table([CR, PAUL_ACC].map((id) => ({ id, status: 'active', soundproof_eligible: true }))),
  Project: table([{ id: P, account_id: CR, active_version_id: V, controlled_save: true, updated_date: TS }]),
  ProjectVersion: table([{ id: V, project_id: P, account_id: CR, controlled_save: true, updated_date: TS }]),
  ProjectSharePilotGrant: table([{
    id: 'g1', created_date: '2026-12-01', project_id: P, version_id: V, owner_account_id: CR, owner_user_id: OWNER,
    recipient_account_id: PAUL_ACC, recipient_user_id: PAUL, active: true, generation: 1, revision: 0, fence: 3,
    holder: { actor: PAUL, session: 's1', fence: 3, expiresAt: Date.now() + 600000 }, pending: null,
  }]),
  ProjectAnalysisCache: table(), Stage1PlacementCache: table(), Stage2PlacementCache: table(), OptimiserRunHistory: table(),
  EngineeringCacheQuarantine: table(), MonitoredOperation: table(),
});
const PAUL_S = { id: PAUL, role: 'user', account_id: PAUL_ACC };
const ctl = { editing_session: 's1', editing_fence: 3 };
const run = (db, session, body) => performSharedEngineeringOperation(db, {
  session, sharedEditingEnabled: true, sharePilotEnabled: true, ownerAccountId: session.account_id,
  body: { project_id: P, version_id: V, ...body },
});
const grant = (db) => db.ProjectSharePilotGrant.rows[0];
const S1 = 'Stage1PlacementCache';
const S2 = 'Stage2PlacementCache';
const handover = (db) => { Object.assign(grant(db), { holder: { actor: OWNER, session: 's2', fence: 4, expiresAt: Date.now() + 600000 }, fence: 4 }); };
const expire = (db) => { grant(db).holder = { ...grant(db).holder, expiresAt: Date.now() - 1 }; };
const revoke = (db) => { Object.assign(grant(db), { active: false, holder: null }); };
let r; let db;

for (const entity of [S1, S2]) {
  // ── 1. Before the write: stale session, expired lease, handover, revocation ──────
  db = build(); handover(db);
  r = await run(db, PAUL_S, { entity, op: 'create', data: { current_fingerprint: 'old' }, ...ctl });
  assert.deepEqual([r.status, r.body.error, db[entity].rows.length], [409, 'IN_USE', 0], `${entity}: after handover the old session writes nothing`);

  db = build(); expire(db);
  r = await run(db, PAUL_S, { entity, op: 'create', data: { current_fingerprint: 'old' }, ...ctl });
  assert.deepEqual([r.status, r.body.error, db[entity].rows.length], [403, 'EXPIRED', 0], `${entity}: an expired lease writes nothing`);

  db = build(); revoke(db);
  r = await run(db, PAUL_S, { entity, op: 'create', data: { current_fingerprint: 'old' }, ...ctl });
  assert.equal(r.status === 403 && db[entity].rows.length === 0, true, `${entity}: revoked access writes nothing`);

  // ── 3. Newer valid evidence is not overwritten by a stale replacement ────────────
  db = build();
  db[entity].rows.push({ id: 'row1', project_id: P, version_id: V, account_id: CR, current_fingerprint: 'fp-A', status: 'complete', updated_date: '2026-12-08T10:00:00.000Z' });
  // Another session writes newer evidence into the row between this request's read and its write.
  db[entity].hooks.beforeWrite = null;
  const realUpdate = db[entity].update.bind(db[entity]);
  let raced = false;
  const filterOnce = db[entity].filter;
  db[entity].filter = async function (...args) {
    const out = await filterOnce.apply(this, args);
    // after the request's first read of the row, a newer session lands fp-B
    if (!raced && args[0]?.id === 'row1') {
      raced = true;
      Object.assign(db[entity].rows[0], { current_fingerprint: 'fp-B', updated_date: '2026-12-08T10:00:05.000Z' });
    }
    return out;
  };
  r = await run(db, PAUL_S, { entity, op: 'update', id: 'row1', data: { current_fingerprint: 'fp-stale', status: 'complete' }, ...ctl });
  assert.deepEqual([r.status, r.body.error], [409, 'CACHE_SUPERSEDED'], `${entity}: a stale replacement is refused`);
  assert.equal(db[entity].rows[0].current_fingerprint, 'fp-B', `${entity}: the newer evidence is retained`);
  db[entity].filter = filterOnce; void realUpdate;

  // An unchanged row is replaced normally with one write and no pending operation.
  db = build();
  db[entity].rows.push({ id: 'row1', project_id: P, version_id: V, account_id: CR, current_fingerprint: 'fp-A', updated_date: '2026-12-08T10:00:00.000Z' });
  r = await run(db, PAUL_S, { entity, op: 'update', id: 'row1', data: { current_fingerprint: 'fp-C', status: 'complete' }, ...ctl });
  assert.deepEqual([r.status, db[entity].rows[0].current_fingerprint, grant(db).pending, grant(db).revision], [200, 'fp-C', null, 0]);

  // ── 4. A guarded result update (update_many) respects the lease and its own predicate
  db = build();
  db[entity].rows.push({ id: 'row1', project_id: P, version_id: V, account_id: CR, current_fingerprint: 'fp-A', one_sub_result: { v: 1 } });
  const bucket = { id: 'row1', current_fingerprint: 'fp-A' };
  handover(db);
  r = await run(db, PAUL_S, { entity, op: 'update_many', query: bucket, update: { $set: { one_sub_result: { v: 2 } } }, ...ctl });
  assert.deepEqual([r.status, db[entity].rows[0].one_sub_result.v], [409, 1], `${entity}: a stale session cannot update results`);
  db = build();
  db[entity].rows.push({ id: 'row1', project_id: P, version_id: V, account_id: CR, current_fingerprint: 'fp-NEW', one_sub_result: { v: 1 } });
  r = await run(db, PAUL_S, { entity, op: 'update_many', query: bucket, update: { $set: { one_sub_result: { v: 2 } } }, ...ctl });
  assert.deepEqual([r.status, r.body.result.updated, db[entity].rows[0].one_sub_result.v], [200, 0, 1], `${entity}: a superseded fingerprint matches nothing`);
}

// ── 2. The race: authority is lost WHILE the evidence file uploads (after the first
// check, before the row is written). The check immediately before the mutation catches it.
const withStorage = (state, lose) => {
  const files = new Map();
  let n = 0;
  const storage = {
    puts: 0, files,
    put: async (bytes) => { storage.puts += 1; lose(state); const uri = `mp/private/t/${++n}`; files.set(uri, new Uint8Array(bytes)); return uri; },
    get: async (uri) => files.get(uri),
  };
  return storage;
};
const evidenceData = { current_fingerprint: 'stale', placement_fingerprint: 'pf', raw_transfers: { a: { re: [1, 2, 3], im: [4, 5, 6] } } };
for (const [label, lose, code] of [['handover', handover, 'IN_USE'], ['lease expiry', expire, 'EXPIRED'], ['revocation', revoke, 'EDITING_CONTROL_REQUIRED']]) {
  for (const op of ['create', 'update']) {
    db = build();
    db[S2].rows.push({ id: 'row1', project_id: P, version_id: V, account_id: CR, current_fingerprint: 'newer', updated_date: '2026-12-08T10:00:00.000Z' });
    const storage = withStorage(db, lose);
    const before = JSON.stringify(db[S2].rows);
    r = await performSharedEngineeringOperation(db, {
      session: PAUL_S, sharedEditingEnabled: true, sharePilotEnabled: true, ownerAccountId: PAUL_ACC, storage,
      body: { project_id: P, version_id: V, entity: S2, op, ...(op === 'update' ? { id: 'row1' } : {}), data: evidenceData, ...ctl },
    });
    assert.equal(storage.puts, 1, `${op} after ${label}: evidence was being uploaded (${JSON.stringify(r.body)})`);
    assert.equal(r.body.error, code, `${op} after ${label}`);
    assert.equal(JSON.stringify(db[S2].rows), before, `${op} after ${label}: no row written, newer evidence untouched`);
  }
}

// ── 5. Authoritative writes keep full admission; caches never touch the pending slot ──
db = build();
r = await run(db, PAUL_S, { entity: 'ProjectAnalysisCache', op: 'create', data: { current_fingerprint: 'auth' }, ...ctl });
assert.equal('editing_settled' in r.body, true, 'authoritative write is still admitted and settled');
db = build();
grant(db).pending = { id: 'auth-save', actor: PAUL, fence: 3, admittedAt: Date.now(), plan: { writes: [{ entity: 'ProjectVersion', id: V, projectId: P, versionId: V, revision: TS }] } };
r = await run(db, PAUL_S, { entity: S2, op: 'create', data: { current_fingerprint: 'x' }, ...ctl });
assert.deepEqual([r.status, grant(db).pending.id], [200, 'auth-save'], 'a cache write neither waits on nor alters a pending authoritative save');

// ── 6. Historical pending cache operations are still recoverable ─────────────────────
db = build();
const hist = { current_fingerprint: 'hist', status: 'complete', project_id: P, version_id: V, account_id: CR };
const fields = Object.keys(hist);
const write = { entity: ENGINEERING_WRITE, cacheEntity: S2, op: 'create', projectId: P, versionId: V, accountId: CR, fields, digest: await digestOf(pickFields(hist, fields)) };
grant(db).pending = { id: 'legacy-pending', actor: PAUL, fence: 3, admittedAt: Date.now(), plan: { writes: [write] } };
r = await quarantineAndRelease(db, { grantId: 'g1', actor: PAUL });
assert.deepEqual([r.status, grant(db).pending, db.EngineeringCacheQuarantine.rows[0].operation_id], ['quarantined', null, 'legacy-pending'], 'historical pending cache write is recovered');

console.log('STEP-3 cache write simplification: all assertions passed');