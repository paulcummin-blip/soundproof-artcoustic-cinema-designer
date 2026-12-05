import assert from 'node:assert/strict';
import fs from 'node:fs';
import { performSharedEngineeringOperation } from '../base44/shared/sharedEngineeringPersistence.js';
import { auditEngineeringCacheOwnership, BACKFILL_APPROVAL_TOKEN } from '../base44/shared/engineeringCacheOwnership.js';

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
  rows,
  filter: async (q = {}, _s, limit = 100, skip = 0) => rows.filter((r) => matches(r, q)).slice(skip, skip + limit).map((r) => ({ ...r })),
  create: async (d) => { const row = { id: `n${++seq}`, ...d }; rows.push(row); return { ...row }; },
  update: async (id, d) => { const row = rows.find((r) => r.id === id); Object.assign(row, d); return { ...row }; },
  deleteMany: async (q) => { const hit = rows.filter((r) => matches(r, q)); hit.forEach((r) => rows.splice(rows.indexOf(r), 1)); return { deleted: hit.length }; },
  updateMany: async (q, u) => { const hit = rows.filter((r) => matches(r, q)); hit.forEach((r) => Object.assign(r, u.$set)); return { updated: hit.length }; },
});
const build = ({ active = true, holder } = {}) => ({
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
    { id: 'b-proj', account_id: 'acc-b', controlled_save: false },
    { id: 'orphan-proj', account_id: '' },
  ]),
  ProjectVersion: table([
    { id: V, project_id: P, account_id: CR, controlled_save: true, updated_date: TS },
    { id: 'a-ver', project_id: 'a-proj', account_id: 'acc-a' },
    { id: 'b-ver', project_id: 'b-proj', account_id: 'acc-b' },
    { id: 'orphan-ver', project_id: 'orphan-proj' },
  ]),
  ProjectSharePilotGrant: table([{
    id: 'g1', created_date: '2026-12-01', project_id: P, version_id: V, owner_account_id: CR, owner_user_id: OWNER,
    recipient_account_id: PAUL_ACC, recipient_user_id: PAUL, active, generation: 1, revision: 0, fence: 3,
    holder: holder === undefined ? { actor: PAUL, session: 's1', fence: 3, expiresAt: Date.now() + 60000 } : holder, pending: null,
  }]),
  ProjectAnalysisCache: table(), Stage1PlacementCache: table(), Stage2PlacementCache: table(), OptimiserRunHistory: table(), EngineeringCacheQuarantine: table(), MonitoredOperation: table(),
});
const A = { id: 'user-a', role: 'user', account_id: 'acc-a' };
const B = { id: 'user-b', role: 'user', account_id: 'acc-b' };
const PAUL_S = { id: PAUL, role: 'user', account_id: PAUL_ACC };
const OWNER_S = { id: OWNER, role: 'user', account_id: CR };
const run = (db, session, project_id, version_id, body, extra = {}) => performSharedEngineeringOperation(db, {
  session, sharedEditingEnabled: true, sharePilotEnabled: true, ownerAccountId: session.account_id,
  body: { project_id, version_id, ...body }, ...extra,
});
const S2 = 'Stage2PlacementCache';
const S1 = 'Stage1PlacementCache';

// ── Ordinary dealer: own caches, identity forced from the stored Project ─────
let db = build();
let r = await run(db, A, 'a-proj', 'a-ver', { entity: S2, op: 'create', data: { project_id: 'b-proj', version_id: 'b-ver', account_id: 'acc-b', current_fingerprint: 'f1', status: 'complete' } });
assert.equal(r.status, 200);
assert.deepEqual([db[S2].rows[0].project_id, db[S2].rows[0].version_id, db[S2].rows[0].account_id], ['a-proj', 'a-ver', 'acc-a'], 'forged identity in the payload is replaced by the verified one');
r = await run(db, A, 'a-proj', 'a-ver', { entity: S2, op: 'filter', limit: 1 });
assert.equal(r.body.records.length, 1);
r = await run(db, A, 'a-proj', 'a-ver', { entity: S2, op: 'update', id: db[S2].rows[0].id, data: { status: 'updating', account_id: 'acc-b', project_id: 'b-proj' } });
assert.deepEqual([r.status, db[S2].rows[0].status, db[S2].rows[0].account_id, db[S2].rows[0].project_id], [200, 'updating', 'acc-a', 'a-proj']);

// Stage 1 guarded update_many (the repaired-response path) works for the owner.
await run(db, A, 'a-proj', 'a-ver', { entity: S1, op: 'create', data: { current_fingerprint: 'fp.1', status: 'complete', one_sub_result: { x: 1 }, completed_by_fingerprint: { 'fp.1': { one_sub_result: { x: 1 } } } } });
const s1id = db[S1].rows[0].id;
r = await run(db, A, 'a-proj', 'a-ver', { entity: S1, op: 'update_many', query: { id: s1id, status: 'complete' }, update: { $set: { one_sub_result: { x: 2 }, 'completed_by_fingerprint.fp.1.one_sub_result': { x: 2 } } } });
assert.equal(r.body.result.updated, 1);
assert.deepEqual(db[S1].rows[0].one_sub_result, { x: 2 });
for (const bad of [
  { $set: { current_fingerprint: 'evil' } },
  { $set: { account_id: 'acc-b' } },
  { $set: { 'completed_by_fingerprint.$where.one_sub_result': 1 } },
  { $unset: { one_sub_result: 1 } },
]) {
  r = await run(db, A, 'a-proj', 'a-ver', { entity: S1, op: 'update_many', query: { id: s1id }, update: bad });
  assert.equal(r.status, 400, 'update_many only accepts result-bucket $set keys');
}
r = await run(db, A, 'a-proj', 'a-ver', { entity: S1, op: 'update_many', query: { $or: [{ id: s1id }] }, update: { $set: { one_sub_result: {} } } });
assert.equal(r.status, 400);

// ── Unrelated dealer account and forged project/version/account identity ─────
for (const op of [
  { op: 'filter' },
  { op: 'create', data: { current_fingerprint: 'x' } },
  { op: 'update', id: db[S2].rows[0].id, data: { status: 'x' } },
  { op: 'update_many', query: { id: s1id }, update: { $set: { one_sub_result: {} } } },
]) {
  for (const entity of [S1, S2]) {
    r = await run(db, B, 'a-proj', 'a-ver', { entity, ...op });
    assert.equal(r.status, 403, `unrelated dealer rejected (${entity} ${op.op})`);
  }
}
r = await run(db, B, 'b-proj', 'a-ver', { entity: S2, op: 'filter' });
assert.equal(r.status, 403, "own project with another dealer's version is refused");
r = await run(db, B, 'a-proj', 'b-ver', { entity: S2, op: 'filter' });
assert.equal(r.status, 403, 'version of another project is refused');
r = await run(db, { ...B, account_id: 'acc-a' }, 'a-proj', 'a-ver', { entity: S2, op: 'filter' }, { ownerAccountId: 'acc-b' });
assert.equal(r.status, 403, 'a forged session account is not what authorises: the server-resolved account is');
assert.equal(db[S2].rows.length, 1, 'nothing was written by rejected requests');
r = await run(db, A, 'orphan-proj', 'orphan-ver', { entity: S2, op: 'filter' });
assert.equal(r.status, 403, 'a project with no account is unresolved and denied');
r = await run(db, A, 'missing', 'missing', { entity: S2, op: 'filter' });
assert.equal(r.status, 403);
r = await run(db, A, 'a-proj', 'a-ver', { entity: S2, op: 'delete_many', ids: ['x'] });
assert.equal(r.status, 400, 'placement caches are never bulk-deleted through the gateway');

// ── Legacy records: restored without a stamp; mismatched stamps withheld ─────
db = build();
db[S2].rows.push({ id: 'legacy', project_id: 'a-proj', version_id: 'a-ver', current_fingerprint: 'old', status: 'complete', raw_transfers: { a: 1 } });
r = await run(db, A, 'a-proj', 'a-ver', { entity: S2, op: 'filter' });
assert.deepEqual([r.body.records.length, r.body.records[0].raw_transfers.a], [1, 1], 'historical unstamped cache still restores');
r = await run(db, A, 'a-proj', 'a-ver', { entity: S2, op: 'update', id: 'legacy', data: { status: 'updating' } });
assert.equal(r.status, 200, 'and can still be updated by its owner');
assert.equal(db[S2].rows[0].current_fingerprint, 'old', 'content is preserved (no invalidation)');
db[S2].rows.push({ id: 'foreign', project_id: 'a-proj', version_id: 'a-ver', account_id: 'acc-b', current_fingerprint: 'forged' });
r = await run(db, A, 'a-proj', 'a-ver', { entity: S2, op: 'filter', limit: 5 });
assert.deepEqual([r.body.records.map((x) => x.id), r.body.withheld], [['legacy'], 1], 'a record stamped for another account is withheld and counted');
r = await run(db, A, 'a-proj', 'a-ver', { entity: S2, op: 'update', id: 'foreign', data: { status: 'x' } });
assert.equal(r.status, 403);

// ── Controlled-save project: owner writes need exclusive editing control ─────
const ctl = (session, fence = 3) => ({ editing_session: session, editing_fence: fence });
db = build({ holder: { actor: OWNER, session: 'o1', fence: 3, expiresAt: Date.now() + 60000 } });
r = await run(db, OWNER_S, P, V, { entity: S2, op: 'filter' });
assert.equal(r.status, 200, 'owner reads a controlled project without control');
r = await run(db, OWNER_S, P, V, { entity: S2, op: 'create', data: { current_fingerprint: 'c1' } });
assert.equal(r.status, 403, 'direct owner write without editing control is refused');
r = await run(db, OWNER_S, P, V, { entity: S2, op: 'create', data: { current_fingerprint: 'c1' }, ...ctl('stale') });
assert.equal(r.status, 409, 'wrong session refused');
r = await run(db, OWNER_S, P, V, { entity: S2, op: 'create', data: { current_fingerprint: 'c1' }, ...ctl('o1', 2) });
assert.equal(r.status, 409, 'stale fence refused');
r = await run(db, OWNER_S, P, V, { entity: S2, op: 'create', data: { current_fingerprint: 'c1' }, ...ctl('o1') });
assert.equal(r.status, 200, 'owner holding control writes');
assert.equal(db[S2].rows[0].account_id, CR);
r = await run(db, OWNER_S, P, V, { entity: S2, op: 'create', data: { current_fingerprint: 'c2' }, ...ctl('o1') }, { sharedEditingEnabled: false });
assert.equal(r.status, 403, 'editing switched off blocks controlled writes');
db = build(); // Paul holds control
r = await run(db, OWNER_S, P, V, { entity: S2, op: 'create', data: { current_fingerprint: 'c1' }, ...ctl('s1') });
assert.equal(r.status, 409, 'owner cannot write while the collaborator holds control');

// ── Shared access and revoked sharing ────────────────────────────────────────
db = build();
r = await run(db, PAUL_S, P, V, { entity: S2, op: 'create', data: { project_id: 'x', account_id: PAUL_ACC, current_fingerprint: 's1' }, ...ctl('s1') });
assert.equal(r.status, 200);
assert.deepEqual([db[S2].rows[0].project_id, db[S2].rows[0].account_id], [P, CR], 'collaborator writes carry the originating account');
r = await run(db, PAUL_S, P, V, { entity: S2, op: 'create', data: { current_fingerprint: 's2' } });
assert.equal(r.status, 403, 'collaborator needs editing control');
r = await run(db, PAUL_S, P, V, { entity: S1, op: 'filter' });
assert.equal(r.status, 200, 'authorised shared read');
r = await run(db, PAUL_S, P, V, { entity: S2, op: 'filter' }, { sharePilotEnabled: false });
assert.equal(r.status, 403, 'pilot switched off denies shared access');
db = build({ active: false });
for (const op of [{ op: 'filter' }, { op: 'create', data: { current_fingerprint: 'r' }, ...ctl('s1') }]) {
  r = await run(db, PAUL_S, P, V, { entity: S2, ...op });
  assert.equal(r.status, 403, `revoked share denied (${op.op})`);
}
r = await run(db, PAUL_S, 'a-proj', 'a-ver', { entity: S2, op: 'filter' });
assert.equal(r.status, 403, 'the collaborator has no access to unshared dealer projects');

// ── Ownership audit: dry-run default, approval-gated backfill ────────────────
db = build();
db[S1].rows.push(
  { id: 'l1', project_id: 'a-proj', version_id: 'a-ver' },
  { id: 'l2', project_id: 'a-proj', version_id: 'a-ver', account_id: 'acc-a' },
  { id: 'l3', project_id: 'a-proj', version_id: 'a-ver', account_id: 'acc-b' },
  { id: 'l4', project_id: 'gone', version_id: 'gone' },
  { id: 'l5', project_id: 'a-proj', version_id: 'b-ver' },
  { id: 'l6' },
);
let rep = await auditEngineeringCacheOwnership(db, { entity: S1 });
let e = rep.entities[S1];
assert.deepEqual([rep.mode, e.owned, e.backfillable, e.unresolved, e.stamped], ['DRY_RUN', 1, 1, 4, 0]);
assert.deepEqual(e.unresolvedRecords.map((x) => x.reason).sort(), ['ACCOUNT_MISMATCH', 'MISSING_IDENTITY', 'PROJECT_NOT_FOUND', 'VERSION_NOT_FOUND']);
rep = await auditEngineeringCacheOwnership(db, { entity: S1, apply: true });
assert.deepEqual([rep.mode, rep.approvalRequiredToApply, db[S1].rows[0].account_id], ['DRY_RUN', true, undefined], 'apply without approval changes nothing');
rep = await auditEngineeringCacheOwnership(db, { entity: S1, apply: true, approval: BACKFILL_APPROVAL_TOKEN });
assert.deepEqual([rep.mode, rep.entities[S1].stamped, db[S1].rows[0].account_id], ['APPLIED', 1, 'acc-a']);
assert.equal(db[S1].rows.length, 6, 'no record was deleted');
assert.equal(db[S1].rows[2].account_id, 'acc-b', 'unresolved records are left untouched');

// ── Entities are service-only; no client path reaches them directly ──────────
for (const name of [S1, S2]) {
  const schema = JSON.parse(fs.readFileSync(`base44/entities/${name}.jsonc`, 'utf8'));
  for (const op of ['read', 'create', 'update', 'delete']) {
    assert.match(schema.rls[op].user_condition.role, /SERVICE_ONLY/, `${name} ${op} is service-only`);
  }
  assert.ok(schema.properties.account_id, `${name} carries a server-stamped account_id`);
}
const stage1 = fs.readFileSync('src/components/room/bass/stage1/stage1PlacementPersistence.js', 'utf8');
const stage2 = fs.readFileSync('src/components/room/bass/stage2/stage2PlacementPersistence.js', 'utf8');
const access = fs.readFileSync('src/components/state/engineeringEntityAccess.js', 'utf8');
assert.doesNotMatch(stage1 + stage2, /base44\.entities\.Stage[12]PlacementCache/, 'no direct entity access remains');
assert.match(access, /serviceOnly/, 'placement caches always route through the authorised operation');

console.log('SECURITY-01 engineering cache isolation: all assertions passed');