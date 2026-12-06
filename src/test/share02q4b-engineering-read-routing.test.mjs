import assert from 'node:assert/strict';
import { performSharedEngineeringOperation } from '../../base44/shared/sharedEngineeringPersistence.js';
import { auditEngineeringCacheOwnership } from '../../base44/shared/engineeringCacheOwnership.js';

const CR = '6afeca03dd5d3a51b1bf7d1b';
const OWNER = '6b103d3c574489d675628ed6';
const PAUL = '6a830b2bf5c2a90e258e4ba5';
const PAUL_ACC = '6a82f6d2eab0f206c223f012';
const P = '6b12c45c7f5ab82cda166a8b';
const V = '6b12c4770d47da831e47f3bd';

const matches = (r, q) => Object.entries(q).every(([k, v]) => r[k] === v);
const table = (rows = []) => ({
  rows, lastProjection: null,
  filter: async function (q = {}, _s, limit = 100, _skip = 0, fields) {
    this.lastProjection = fields || null;
    return rows.filter((r) => matches(r, q)).slice(0, limit).map((r) => {
      if (!fields) return { ...r };
      const out = {}; for (const f of ['id', ...fields]) if (f in r) out[f] = r[f]; return out;
    });
  },
  updateMany: async (q, u) => { const hit = rows.filter((r) => matches(r, q)); hit.forEach((r) => Object.assign(r, u.$set)); return { updated: hit.length }; },
});
const build = ({ active = true } = {}) => ({
  Account: table([CR, PAUL_ACC, 'acc-x'].map((id) => ({ id, status: 'active', soundproof_eligible: true }))),
  Project: table([
    { id: P, account_id: CR, active_version_id: V, controlled_save: true },
    { id: 'a-proj', account_id: 'acc-a' },
  ]),
  ProjectVersion: table([
    { id: V, project_id: P, account_id: CR, controlled_save: true },
    { id: 'a-ver', project_id: 'a-proj', account_id: 'acc-a' },
  ]),
  User: table([
    { id: OWNER, role: 'user', account_id: CR, is_verified: true, soundproof_access_enabled: true },
    { id: PAUL, role: 'user', account_id: PAUL_ACC, is_verified: true, soundproof_access_enabled: true },
  ]),
  AccountMembership: table([
    { id: '6b10396782a1085403b7d33c', user_id: OWNER, account_id: CR, status: 'active', access_level: 'FULL_ACCESS' },
    { id: '6a830ea1be5e4f5cc807b130', user_id: PAUL, account_id: PAUL_ACC, status: 'active', access_level: 'FULL_ACCESS' },
  ]),
  ProjectSharePilotGrant: table([{
    id: 'g1', created_date: '2026-12-01', project_id: P, version_id: V, owner_account_id: CR, owner_user_id: OWNER,
    recipient_account_id: PAUL_ACC, recipient_user_id: PAUL, active, generation: 1, revision: 0, fence: 3,
    holder: null, pending: null,
  }]),
  Stage1PlacementCache: table([
    { id: 'legacy1', project_id: P, version_id: V, current_fingerprint: 'fp.legacy', status: 'complete' },
    { id: 'stamped1', project_id: P, version_id: V, account_id: CR, current_fingerprint: 'fp.new', status: 'complete' },
    { id: 'foreign1', project_id: P, version_id: V, account_id: 'acc-x', current_fingerprint: 'fp.foreign', status: 'complete' },
    { id: 'a-legacy', project_id: 'a-proj', version_id: 'a-ver', current_fingerprint: 'fp.a', status: 'complete' },
  ]),
  Stage2PlacementCache: table([{ id: 'legacy2', project_id: P, version_id: V, current_fingerprint: 'fp2', status: 'complete' }]),
  EngineeringCacheQuarantine: table(), MonitoredOperation: table(),
  ProjectAnalysisCache: table([{
    id: 'pac1', project_id: P, version_id: V, account_id: CR, status: 'complete', current_fingerprint: 'b1',
    completed_by_fingerprint: { b1: { ok: 1 } }, engineering_publications: { big: { x: 1 } },
  }]),
});
const OWNER_S = { id: OWNER, role: 'user', account_id: CR };
const PAUL_S = { id: PAUL, role: 'user', account_id: PAUL_ACC };
const run = (db, session, body, extra = {}) => performSharedEngineeringOperation(db, {
  session, sharedEditingEnabled: true, sharePilotEnabled: true, ownerAccountId: session.account_id,
  body: { project_id: P, version_id: V, ...body }, ...extra,
});
const ids = (r) => r.body.records.map((x) => x.id).sort();
let r;
let db = build();

// ── Legacy cache restoration: owner reads unattributed rows via the stored Project/Version ──
r = await run(db, OWNER_S, { entity: 'Stage1PlacementCache', op: 'filter', query: {}, limit: 10 });
assert.deepEqual([r.status, ids(r), r.body.withheld], [200, ['legacy1', 'stamped1'], 1], 'legacy and stamped rows restored; another account\'s row withheld');
r = await run(db, OWNER_S, { entity: 'Stage2PlacementCache', op: 'filter', query: {}, limit: 10 });
assert.deepEqual([r.status, ids(r)], [200, ['legacy2']], 'legacy Stage 2 row restored');
r = await run(db, { id: 'u-a', role: 'user', account_id: 'acc-a' }, { project_id: 'a-proj', version_id: 'a-ver', entity: 'Stage1PlacementCache', op: 'filter', query: {} });
assert.deepEqual([r.status, ids(r)], [200, ['a-legacy']], 'an ordinary dealer project restores its legacy cache');
// A caller-supplied account identity changes nothing.
r = await run(db, OWNER_S, { entity: 'Stage1PlacementCache', op: 'filter', query: { account_id: 'acc-x' }, account_id: 'acc-x', limit: 10 });
assert.deepEqual(ids(r), ['legacy1', 'stamped1'], 'caller-supplied account is ignored');

// ── Unrelated account, wrong scope ───────────────────────────────────────────
for (const who of [{ id: 'stranger', role: 'user', account_id: 'acc-x' }, { id: 'stranger2', role: 'user', account_id: 'acc-a' }]) {
  r = await run(db, who, { entity: 'Stage1PlacementCache', op: 'filter', query: {} });
  assert.equal(r.status, 403, 'unrelated account refused');
  r = await run(db, who, { entity: 'ProjectAnalysisCache', op: 'filter', query: {} });
  assert.equal(r.status, 403);
}
r = await run(db, OWNER_S, { entity: 'Stage1PlacementCache', op: 'filter', query: {}, project_id: 'a-proj', version_id: 'a-ver' });
assert.equal(r.status, 403, 'an owner cannot read another dealer\'s project');

// ── Authorised collaborator reads without holding control ────────────────────
r = await run(db, PAUL_S, { entity: 'Stage1PlacementCache', op: 'filter', query: {}, limit: 10 });
assert.deepEqual([r.status, ids(r)], [200, ['legacy1', 'stamped1']], 'collaborator restores Stage 1 cache');
r = await run(db, PAUL_S, { entity: 'ProjectAnalysisCache', op: 'filter', query: {}, limit: 10 });
assert.equal(r.status, 200, 'collaborator reads completed bass evidence');
assert.equal(r.body.records.length, 1);

// ── Field projection keeps the large publication map out of status reads ─────
r = await run(db, PAUL_S, {
  entity: 'ProjectAnalysisCache', op: 'filter', query: {}, limit: 100,
  fields: ['id', 'project_id', 'version_id', 'status', 'current_fingerprint', 'completed_by_fingerprint'],
});
assert.equal(r.status, 200);
assert.ok(!('engineering_publications' in r.body.records[0]), 'projection excludes publications');
assert.ok('completed_by_fingerprint' in r.body.records[0]);
assert.ok(db.ProjectAnalysisCache.lastProjection.includes('account_id'), 'ownership field always projected');
r = await run(db, PAUL_S, { entity: 'ProjectAnalysisCache', op: 'filter', query: {}, fields: ['id; drop', 'x'] });
assert.equal(db.ProjectAnalysisCache.lastProjection, null, 'malformed projection is ignored, not trusted');
r = await run(db, OWNER_S, { entity: 'ProjectAnalysisCache', op: 'filter', query: {}, fields: ['id', 'status'] });
assert.deepEqual([r.status, Object.keys(r.body.records[0]).sort()], [200, ['account_id', 'id', 'status']], 'owner projection');

// ── Revoked grant ────────────────────────────────────────────────────────────
db = build({ active: false });
for (const entity of ['Stage1PlacementCache', 'Stage2PlacementCache', 'ProjectAnalysisCache']) {
  r = await run(db, PAUL_S, { entity, op: 'filter', query: {} });
  assert.equal(r.status, 403, `revoked collaborator refused (${entity})`);
}
r = await run(db, OWNER_S, { entity: 'Stage1PlacementCache', op: 'filter', query: {}, limit: 10 });
assert.equal(r.status, 200, 'owner still reads after revocation');
db = build();
r = await run(db, PAUL_S, { entity: 'Stage1PlacementCache', op: 'filter', query: {} }, { sharePilotEnabled: false });
assert.equal(r.status, 403, 'pilot switch off refuses the collaborator');

// ── Conditional repair keeps its predicate and legacy rows stay repairable by the owner ──
db = build();
db.Stage1PlacementCache.rows[0].one_sub_result = { x: 1 };
const { editing_session, editing_fence } = { editing_session: 's1', editing_fence: 3 };
r = await run(db, OWNER_S, { entity: 'Stage1PlacementCache', op: 'update_many', query: { id: 'legacy1', status: 'updating' }, update: { $set: { one_sub_result: { x: 2 } } }, editing_session, editing_fence });
assert.ok([403, 409].includes(r.status), 'controlled repair without control is refused, never bypassed');
assert.deepEqual(db.Stage1PlacementCache.rows[0].one_sub_result, { x: 1 });

// ── Audit stays read-only by default; legacy rows are reported, never rewritten ──
db = build();
const before = JSON.stringify(db.Stage1PlacementCache.rows);
const report = await auditEngineeringCacheOwnership(db, {});
assert.ok(report, 'audit runs');
assert.equal(JSON.stringify(db.Stage1PlacementCache.rows), before, 'dry-run changes nothing');
assert.equal(db.Stage1PlacementCache.rows.length, 4, 'no cache deleted');
const unapproved = await auditEngineeringCacheOwnership(db, { apply: true, approval: 'wrong' });
assert.equal(JSON.stringify(db.Stage1PlacementCache.rows), before, 'apply without the approval token changes nothing');
assert.ok(unapproved);

console.log('SHARE-02Q4B engineering read routing: all assertions passed');