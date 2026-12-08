import assert from 'node:assert/strict';
import { performSharedEngineeringOperation } from '../base44/shared/sharedEngineeringPersistence.js';
import { ENGINEERING_WRITE, acknowledgesEngineeringWrite, digestOf, pickFields } from '../base44/shared/engineeringWriteOutcome.mjs';

// STEP 4 — a successful authoritative write acknowledgement settles directly (no
// confirming read). An acknowledgement that cannot establish the whole outcome is
// verified from the stored record exactly as before, and an unverifiable write leaves
// the admission in place. Owner and collaborator take the same path.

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
  rows, reads: 0, hooks: {},
  filter: async function (q = {}, _s, limit = 100, skip = 0) { this.reads++; return rows.filter((r) => matches(r, q)).slice(skip, skip + limit).map((r) => ({ ...r })); },
  create: async function (d) { const row = { id: `n${++seq}`, ...d }; if (this.hooks.lose) return this.hooks.lose(row, rows); rows.push(row); return this.hooks.response ? this.hooks.response(row) : { ...row }; },
  update: async function (id, d) { const row = rows.find((r) => r.id === id); Object.assign(row, d); return this.hooks.response ? this.hooks.response(row) : { ...row }; },
  deleteMany: async (q) => { const hit = rows.filter((r) => matches(r, q)); hit.forEach((r) => rows.splice(rows.indexOf(r), 1)); return { deleted: hit.length }; },
  updateMany: async (q, u) => { const hit = rows.filter((r) => matches(r, q)); hit.forEach((r) => Object.assign(r, u.$set)); return { updated: hit.length }; },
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
const OWNER_S = { id: OWNER, role: 'user', account_id: CR };
const run = (db, session, body, ctl) => performSharedEngineeringOperation(db, {
  session, sharedEditingEnabled: true, sharePilotEnabled: true, ownerAccountId: session.account_id,
  body: { project_id: P, version_id: V, ...body, ...ctl },
});
const grant = (db) => db.ProjectSharePilotGrant.rows[0];
const handoverToOwner = (db) => { Object.assign(grant(db), { holder: { actor: OWNER, session: 's2', fence: 4, expiresAt: Date.now() + 600000 }, fence: 4 }); };
const PAUL_CTL = { editing_session: 's1', editing_fence: 3 };
const OWNER_CTL = { editing_session: 's2', editing_fence: 4 };
const ROW = { current_fingerprint: 'fp', status: 'complete' };
const CACHE = 'ProjectAnalysisCache';
let r; let db;

// ── 1. Unit: what an acknowledgement can establish ─────────────────────────────────
const fields = Object.keys(ROW);
const base = { entity: ENGINEERING_WRITE, cacheEntity: CACHE, projectId: P, versionId: V, fields, digest: await digestOf(pickFields(ROW, fields)) };
const stored = { id: 'r1', project_id: P, version_id: V, ...ROW };
assert.equal(await acknowledgesEngineeringWrite({ ...base, op: 'create' }, { record: stored }), true, 'the exact stored record establishes a create');
assert.equal(await acknowledgesEngineeringWrite({ ...base, op: 'update', recordId: 'r1' }, { record: stored }), true, 'the exact stored record establishes an update');
assert.equal(await acknowledgesEngineeringWrite({ ...base, op: 'update', recordId: 'other' }, { record: stored }), false, 'a different record is not the targeted write');
assert.equal(await acknowledgesEngineeringWrite({ ...base, op: 'create' }, { record: { ...stored, status: 'stale' } }), false, 'different content is not acknowledged');
assert.equal(await acknowledgesEngineeringWrite({ ...base, op: 'create' }, { record: { ...stored, version_id: 'other' } }), false, 'a different scope is not acknowledged');
assert.equal(await acknowledgesEngineeringWrite({ ...base, op: 'create' }, { record: { id: 'r1' } }), false, 'a partial record is not acknowledged');
assert.equal(await acknowledgesEngineeringWrite({ ...base, op: 'create' }, undefined), false, 'no acknowledgement is not acknowledged');
assert.equal(await acknowledgesEngineeringWrite({ ...base, op: 'update_many', recordId: 'r1' }, { updated: 1 }), false, 'a bare count is never proof of the saved content');
assert.equal(await acknowledgesEngineeringWrite({ ...base, op: 'delete_many', ids: ['r1'] }, { deleted: 1 }), false, 'a delete is always verified');

// ── 2. Collaborator: acknowledged create settles with no confirming read ─────────────
db = build();
r = await run(db, PAUL_S, { entity: CACHE, op: 'create', data: ROW }, PAUL_CTL);
const acknowledgedReads = db[CACHE].reads;
assert.deepEqual([r.status, r.body.editing_settled, grant(db).pending], [200, true, null], 'acknowledged write settles and releases the pending slot');
assert.equal(db[CACHE].rows.length, 1);

// ── 3. The same write whose acknowledgement is partial is read back, then settles ───
db = build();
db[CACHE].hooks.response = (row) => ({ id: row.id });
r = await run(db, PAUL_S, { entity: CACHE, op: 'create', data: ROW }, PAUL_CTL);
assert.deepEqual([r.status, r.body.editing_settled, grant(db).pending], [200, true, null], 'readback still settles a stored write');
assert.equal(db[CACHE].reads, acknowledgedReads + 1, 'exactly one confirming read is made when the response cannot establish the outcome');

// ── 4. A write that responds with nothing and stored nothing is unverified ───────────
db = build();
db[CACHE].hooks.lose = async () => ({ id: 'ghost' });
r = await run(db, PAUL_S, { entity: CACHE, op: 'create', data: ROW }, PAUL_CTL);
assert.deepEqual([r.status, r.body.error], [409, 'WRITE_UNVERIFIED']);
assert.equal(grant(db).pending?.id, r.body.save_id, 'the admission stays in place for verification');

// ── 6. Conditional update (replaceable placement cache, simplified in Step 3) ───────
// It takes no pending operation: it applies when the caller's comparison matches and
// changes nothing when a newer row has superseded it, and never blocks other saves.
const PLACEMENT = 'Stage1PlacementCache';
db = build();
db[PLACEMENT].rows.push({ id: 'row1', project_id: P, version_id: V, account_id: CR, current_fingerprint: 'old' });
r = await run(db, PAUL_S, { entity: PLACEMENT, op: 'update_many', query: { id: 'row1', current_fingerprint: 'old' }, update: { $set: { one_sub_result: { done: true } } } }, PAUL_CTL);
assert.deepEqual([r.status, r.body.result.updated, grant(db).pending, db[PLACEMENT].rows[0].one_sub_result], [200, 1, null, { done: true }]);
db = build();
db[PLACEMENT].rows.push({ id: 'row1', project_id: P, version_id: V, account_id: CR, current_fingerprint: 'newer' });
r = await run(db, PAUL_S, { entity: PLACEMENT, op: 'update_many', query: { id: 'row1', current_fingerprint: 'old' }, update: { $set: { one_sub_result: { done: false } } } }, PAUL_CTL);
assert.deepEqual([r.status, r.body.result.updated, grant(db).pending, db[PLACEMENT].rows[0].one_sub_result], [200, 0, null, undefined], 'a superseded conditional update changes nothing and leaves nothing pending');

// ── 7. Deletes are always verified from the stored records ───────────────────────────
const RUNS = 'OptimiserRunHistory';
db = build();
db[RUNS].rows.push({ id: 'row1', project_id: P, version_id: V, account_id: CR, run_id: 'a' });
const beforeDelete = db[RUNS].reads;
r = await run(db, PAUL_S, { entity: RUNS, op: 'delete_many', ids: ['row1'] }, PAUL_CTL);
assert.deepEqual([r.status, r.body.editing_settled, db[RUNS].rows.length], [200, true, 0]);
assert.ok(db[RUNS].reads - beforeDelete >= 2, 'ownership read plus the confirming read');

// ── 8. The owner takes exactly the same path ─────────────────────────────────────────
db = build();
handoverToOwner(db);
r = await run(db, OWNER_S, { entity: CACHE, op: 'create', data: ROW }, OWNER_CTL);
assert.deepEqual([r.status, r.body.editing_settled, grant(db).pending], [200, true, null]);
assert.equal(db[CACHE].reads, acknowledgedReads, 'owner and collaborator make the same reads');
db = build();
handoverToOwner(db);
db[CACHE].hooks.response = (row) => ({ id: row.id });
r = await run(db, OWNER_S, { entity: CACHE, op: 'create', data: ROW }, OWNER_CTL);
assert.equal(db[CACHE].reads, acknowledgedReads + 1, 'and the same single readback when the response is partial');

// ── 9. Protection retained: a stale session is still refused before anything is written
db = build();
handoverToOwner(db);
r = await run(db, PAUL_S, { entity: CACHE, op: 'create', data: ROW }, PAUL_CTL);
assert.equal(r.status === 409 || r.status === 403, true);
assert.equal(db[CACHE].rows.length, 0, 'a superseded session never writes');

console.log('STEP-4 save acknowledgement: all assertions passed');