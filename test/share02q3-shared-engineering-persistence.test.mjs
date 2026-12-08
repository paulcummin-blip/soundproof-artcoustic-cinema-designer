import assert from 'node:assert/strict';
import { performSharedEngineeringOperation } from '../base44/shared/sharedEngineeringPersistence.js';
import { admitSharedPublication } from '../base44/shared/sharedEngineeringPublication.js';
import { authoriseSharedEngineeringRead } from '../base44/shared/sharedProjectAuthority.js';
import { establishOutcome } from '../base44/shared/pendingOutcome.mjs';
import { findPublication } from '../base44/shared/publishedEngineeringRead.js';

const CR = '6afeca03dd5d3a51b1bf7d1b';
const OWNER = '6b103d3c574489d675628ed6';
const PAUL = '6a830b2bf5c2a90e258e4ba5';
const PAUL_ACC = '6a82f6d2eab0f206c223f012';
const P = '6b12c45c7f5ab82cda166a8b';
const V = '6b12c4770d47da831e47f3bd';
const JAMES_P = 'james-project';
const TS = '2026-12-04T10:00:00.000Z';

const matches = (r, q) => Object.entries(q).every(([k, v]) => (v && typeof v === 'object' && v.$in ? v.$in.includes(r[k]) : r[k] === v));
let seq = 0;
const table = (rows = []) => ({
  rows,
  filter: async (q = {}, _s, limit = 100) => rows.filter((r) => matches(r, q)).slice(0, limit).map((r) => ({ ...r })),
  create: async (d) => { const row = { id: `n${++seq}`, ...d }; rows.push(row); return { ...row }; },
  update: async (id, d) => { const row = rows.find((r) => r.id === id); Object.assign(row, d); return { ...row }; },
  deleteMany: async (q) => { const hit = rows.filter((r) => matches(r, q)); hit.forEach((r) => rows.splice(rows.indexOf(r), 1)); return { deleted: hit.length }; },
  updateMany: async (q, u) => { const hit = rows.filter((r) => matches(r, q)); hit.forEach((r) => Object.assign(r, u.$set)); return { updated: hit.length }; },
});
const build = ({ active = true, holder, pending = null } = {}) => ({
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
    { id: JAMES_P, account_id: 'james-account', controlled_save: false },
  ]),
  ProjectVersion: table([{ id: V, project_id: P, account_id: CR, controlled_save: true, updated_date: TS }]),
  ProjectSharePilotGrant: table([{
    id: 'g1', created_date: '2026-12-01', project_id: P, version_id: V, owner_account_id: CR, owner_user_id: OWNER,
    recipient_account_id: PAUL_ACC, recipient_user_id: PAUL, active, generation: 1, revision: 0, fence: 3,
    holder: holder === undefined ? { actor: PAUL, session: 's1', fence: 3, expiresAt: Date.now() + 60000 } : holder, pending,
  }]),
  ProjectAnalysisCache: table(), Stage1PlacementCache: table(), Stage2PlacementCache: table(), OptimiserRunHistory: table(), EngineeringCacheQuarantine: table(), MonitoredOperation: table(),
});
const PAUL_S = { id: PAUL, role: 'user', account_id: PAUL_ACC };
const OWNER_S = { id: OWNER, role: 'user', account_id: CR };
const ctl = { editing_session: 's1', editing_fence: 3 };
// ADI-STORAGE-01: Stage 2 raw transfers are held in private file storage.
const files = new Map();
const storage = {
  put: async (bytes) => { const uri = `mp/private/t/${files.size + 1}`; files.set(uri, new Uint8Array(bytes)); return uri; },
  get: async (uri) => new Uint8Array(files.get(uri)),
};
const run = (db, session, body, flag = true) => performSharedEngineeringOperation(db, {
  session, sharedEditingEnabled: flag, storage,
  body: { project_id: P, version_id: V, ...body },
});
const OWNER_CTL = { editing_session: 'o1', editing_fence: 3 };
const ownerHolds = () => ({ actor: OWNER, session: 'o1', fence: 3, expiresAt: Date.now() + 60000 });

// ── Stage 2 evidence: create, retrieve, update, by collaborator ──────────────
let db = build();
let r = await run(db, PAUL_S, { entity: 'Stage2PlacementCache', op: 'create', data: { project_id: 'forged', version_id: 'forged', current_fingerprint: 'f1', status: 'complete', placement_fingerprint: 'pf1', raw_transfers: { a: { v: 1 } } }, ...ctl });
assert.equal(r.status, 200);
assert.deepEqual([db.Stage2PlacementCache.rows[0].project_id, db.Stage2PlacementCache.rows[0].version_id], [P, V], 'identity is forced to the authorised scope');
r = await run(db, PAUL_S, { entity: 'Stage2PlacementCache', op: 'filter', query: { project_id: P, version_id: V } });
assert.equal(r.body.records.length, 1);
assert.equal(r.body.records[0].current_fingerprint, 'f1');
r = await run(db, PAUL_S, { entity: 'Stage2PlacementCache', op: 'update', id: db.Stage2PlacementCache.rows[0].id, data: { status: 'updating', project_id: 'x' }, ...ctl });
assert.equal(r.status, 200);
assert.deepEqual([db.Stage2PlacementCache.rows[0].status, db.Stage2PlacementCache.rows[0].project_id], ['updating', P]);

// ── ADI run history (account always the owner's) and bounded pruning ─────────
r = await run(db, PAUL_S, { entity: 'OptimiserRunHistory', op: 'create', data: { run_id: 'r1', account_id: PAUL_ACC, terminal_status: 'ok' }, ...ctl });
assert.equal(r.status, 200);
assert.equal(db.OptimiserRunHistory.rows[0].account_id, CR, 'run history keeps the originating dealer account');
await run(db, PAUL_S, { entity: 'OptimiserRunHistory', op: 'create', data: { run_id: 'r2' }, ...ctl });
r = await run(db, PAUL_S, { entity: 'OptimiserRunHistory', op: 'filter', query: { run_id: 'r2' }, limit: 5 });
assert.deepEqual(r.body.records.map((x) => x.run_id), ['r2']);
db.OptimiserRunHistory.rows.push({ id: 'foreign', project_id: JAMES_P, version_id: 'jv' });
r = await run(db, PAUL_S, { entity: 'OptimiserRunHistory', op: 'delete_many', ids: [db.OptimiserRunHistory.rows[0].id, 'foreign'], ...ctl });
assert.equal(r.body.deleted, 1, 'only rows of the authorised project/version can be deleted');
assert.ok(db.OptimiserRunHistory.rows.some((x) => x.id === 'foreign'));

// ── Completed bass evidence cache: restore, fingerprint-safe ─────────────────
r = await run(db, PAUL_S, { entity: 'ProjectAnalysisCache', op: 'create', data: { status: 'complete', current_fingerprint: 'bass-fp', completed_by_fingerprint: { 'bass-fp': { ok: 1 } }, account_id: PAUL_ACC }, ...ctl });
assert.equal(r.status, 200);
assert.equal(db.ProjectAnalysisCache.rows[0].account_id, CR);
r = await run(db, PAUL_S, { entity: 'ProjectAnalysisCache', op: 'filter', query: {} });
assert.equal(r.body.records[0].completed_by_fingerprint['bass-fp'].ok, 1, 'evidence restored');
// Engineering publication cannot be written here (publishEngineering owns it).
r = await run(db, PAUL_S, { entity: 'ProjectAnalysisCache', op: 'update', id: db.ProjectAnalysisCache.rows[0].id, data: { engineering_publications: { 'wrong-fp': {} } }, ...ctl });
assert.equal(r.status, 400);
assert.equal(db.ProjectAnalysisCache.rows[0].engineering_publications, undefined);
assert.equal(findPublication({ engineering_publications: {} }, 'wrong-fp'), null);

// ── Owner operation with control; owner without control cannot write ─────────
db = build({ holder: ownerHolds() });
r = await run(db, OWNER_S, { entity: 'Stage2PlacementCache', op: 'create', data: { current_fingerprint: 'o' }, ...OWNER_CTL });
assert.equal(r.status, 200);
r = await run(db, OWNER_S, { entity: 'Stage2PlacementCache', op: 'create', data: { current_fingerprint: 'o2' }, editing_session: 'wrong', editing_fence: 3 });
assert.ok([403, 409].includes(r.status));
assert.equal(db.Stage2PlacementCache.rows.length, 1);
db = build(); // Paul holds
r = await run(db, OWNER_S, { entity: 'Stage2PlacementCache', op: 'create', data: {}, ...OWNER_CTL });
assert.equal(r.status, 409);
assert.equal(db.Stage2PlacementCache.rows.length, 0);
r = await run(db, OWNER_S, { entity: 'Stage2PlacementCache', op: 'filter', query: {} });
assert.equal(r.status, 200, 'the owner can still read while a collaborator edits');

// ── Rejections: writes without control, expired, revoked, switch off ─────────
db = build();
for (const extra of [{}, { editing_session: 's1' }, { editing_session: 'other', editing_fence: 3 }, { editing_session: 's1', editing_fence: 2 }]) {
  r = await run(db, PAUL_S, { entity: 'Stage2PlacementCache', op: 'create', data: {}, ...extra });
  assert.ok([403, 409].includes(r.status), `write without current control refused (${r.status})`);
}
assert.equal(db.Stage2PlacementCache.rows.length, 0);
db = build({ holder: { actor: PAUL, session: 's1', fence: 3, expiresAt: Date.now() - 1 } });
assert.equal((await run(db, PAUL_S, { entity: 'Stage2PlacementCache', op: 'create', data: {}, ...ctl })).status, 403);
assert.equal((await run(db, PAUL_S, { entity: 'Stage2PlacementCache', op: 'filter', query: {} })).status, 200, 'an expired session may still read');
db = build({ holder: { actor: OWNER, session: 'o1', fence: 4, expiresAt: Date.now() + 60000 } });
assert.equal((await run(db, PAUL_S, { entity: 'Stage2PlacementCache', op: 'create', data: {}, ...ctl })).status, 409);
db = build({ active: false });
for (const op of ['filter', 'create']) assert.equal((await run(db, PAUL_S, { entity: 'Stage2PlacementCache', op, data: {}, query: {}, ...ctl })).status, 403, 'revoked grant');
db = build();
assert.equal((await run(db, PAUL_S, { entity: 'Stage2PlacementCache', op: 'create', data: {}, ...ctl }, false)).status, 403, 'editing switch off');
assert.equal((await run(db, PAUL_S, { entity: 'Stage2PlacementCache', op: 'filter', query: {} }, false)).status, 200);

// ── Incorrect project / version / entity / user ─────────────────────────────
db = build();
for (const scope of [{ version_id: 'wrong-version' }, { project_id: JAMES_P }, { project_id: 'nonexistent' }]) {
  assert.equal((await run(db, PAUL_S, { entity: 'Stage2PlacementCache', op: 'create', data: {}, ...scope, ...ctl })).status, 403);
}
assert.equal((await run(db, PAUL_S, { entity: 'Project', op: 'update', id: P, data: { name: 'x' }, ...ctl })).status, 400, 'no other entity is reachable');
assert.equal((await run(db, PAUL_S, { entity: 'Stage2PlacementCache', op: 'delete_many', ids: ['a'], ...ctl })).status, 400, 'only run history can be deleted');
assert.equal((await run(db, { id: 'stranger', role: 'user', account_id: 'x' }, { entity: 'Stage2PlacementCache', op: 'filter', query: {} })).status, 403);
// A cache row of another version cannot be updated through this version.
db.Stage2PlacementCache.rows.push({ id: 'other-ver', project_id: P, version_id: 'other', status: 'complete' });
assert.equal((await run(db, PAUL_S, { entity: 'Stage2PlacementCache', op: 'update', id: 'other-ver', data: { status: 'x' }, ...ctl })).status, 404);
assert.equal(db.Stage2PlacementCache.rows[0].status, 'complete');

// ── Interrupted write recovery: pending publication keeps evidence not-current ─
db = build();
const shared = await authoriseSharedEngineeringRead(db, PAUL_S, P, V);
const adm = await admitSharedPublication(db, { shared, actor: PAUL, editSession: 's1', fence: 3, fingerprint: 'fp', sharedEditingEnabled: true, newSaveId: 'sv1' });
assert.equal(adm.status, 'ok');
// STEP-3: a replaceable placement cache is not admitted, so an unresolved AUTHORITATIVE
// operation neither blocks it nor is touched by it.
const pendingBefore = db.ProjectSharePilotGrant.rows[0].pending;
r = await run(db, PAUL_S, { entity: 'Stage2PlacementCache', op: 'create', data: { current_fingerprint: 'a' }, ...ctl });
assert.equal(r.status, 200, 'a background cache write is not blocked by a pending authoritative operation');
assert.equal(db.Stage2PlacementCache.rows.length, 1);
assert.deepEqual(db.ProjectSharePilotGrant.rows[0].pending, pendingBefore, 'a cache write leaves the pending operation exactly as it was');
// An authoritative write still meets the pending operation.
r = await run(db, PAUL_S, { entity: 'ProjectAnalysisCache', op: 'create', data: { x: 1 }, ...ctl });
assert.deepEqual([r.status, r.body.error], [409, 'RECOVERY_REQUIRED']);
const pending = db.ProjectSharePilotGrant.rows[0].pending;
const rd = (v, c) => ({ readVersion: async () => v, readProject: async () => null, readCache: async () => c });
assert.notEqual(await establishOutcome(pending, rd({ id: V, updated_date: TS, published_fingerprint: null }, null)), 'landed');
assert.notEqual(await establishOutcome(pending, rd({ id: V, updated_date: '2026-12-04T10:05:00.000Z', published_fingerprint: 'fp' }, { engineering_publications: {} })), 'landed');
assert.equal(await establishOutcome(pending, rd({ id: V, updated_date: '2026-12-04T10:05:00.000Z', published_fingerprint: 'fp' }, { engineering_publications: { fp: { engineering_fingerprint: 'fp' } } })), 'landed');

// ── Ordinary dealer-owned (unshared) projects: no shared authority at all ────
db = build({ active: false });
assert.equal((await run(db, OWNER_S, { entity: 'ProjectAnalysisCache', op: 'filter', query: {} })).status, 403,
  'unshared projects never use the shared path for the other caches; the client uses direct entity access');
// SECURITY-01: the service-only placement caches now serve the verified owner.
assert.equal((await run(db, OWNER_S, { entity: 'Stage2PlacementCache', op: 'filter', query: {} }, true)).status, 200);

console.log('SHARE-02Q3 tests passed');
// A rejected create is uncertain. Keep the safe upstream evidence for the
// operator without disclosing it to the caller or releasing the pending write.
db = build();
db.Stage2PlacementCache.create = async () => {
  throw Object.assign(new Error('private upstream message'), {
    code: 'RATE_LIMITED',
    response: { status: 429, headers: { 'retry-after': '5' } },
  });
};
r = await run(db, PAUL_S, { entity: 'Stage2PlacementCache', op: 'create', data: { current_fingerprint: 'f-rejected' }, ...ctl });
assert.equal(r.status, 409);
assert.doesNotMatch(JSON.stringify(r.body), /RATE_LIMITED|retry_after|private upstream message/);
const rejected = db.MonitoredOperation.rows.find((row) => row.current_stage === 'write_rejected');
assert.equal(rejected?.error_code, 'WRITE_UNCERTAIN');
assert.match(rejected.diagnostic_summary, /upstream_status=429 upstream_code=RATE_LIMITED retry_after=5 upstream_kind=rate_limit/);
assert.doesNotMatch(rejected.diagnostic_summary, /private upstream message/);
assert.equal(db.ProjectSharePilotGrant.rows[0].pending, null, 'a rejected cache write never leaves a pending operation');