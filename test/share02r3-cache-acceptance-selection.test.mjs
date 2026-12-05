// SHARE-02R3 — cache eligibility needs positive evidence of acceptance, and
// candidates are validated before the authoritative one is selected.
// Run: node src/test/_p7-run.mjs test/share02r3-cache-acceptance-selection.test.mjs
import assert from 'node:assert/strict';
import { performSharedEngineeringOperation } from '../base44/shared/sharedEngineeringPersistence.js';
import { quarantineAndRelease } from '../base44/shared/engineeringCacheQuarantine.js';
import { ENGINEERING_WRITE, digestOf, pickFields } from '../base44/shared/engineeringWriteOutcome.mjs';
import {
  hydrateStage1PlacementCache, isStage1CacheValid, selectStage1Candidate,
} from '@/components/room/bass/stage1/stage1PlacementPersistence';
import {
  isStage2CacheValid, selectStage2Candidate,
} from '@/components/room/bass/stage2/stage2PlacementPersistence';
import {
  STAGE1_CACHE_VERSION, STAGE1_PLACEMENT_ALGORITHM_VERSION, STAGE1_FAMILY_POLICY_VERSION,
} from '@/components/room/bass/stage1/stage1Constants';
import {
  STAGE2_CACHE_VERSION, STAGE2_RANKING_VERSION, STAGE2_CANONICAL_VERSION,
} from '@/components/room/bass/stage2/stage2Constants';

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
    recipient_account_id: PAUL_ACC, recipient_user_id: PAUL, active: true, generation: 1, revision: 0, fence: 3,
    holder: { actor: PAUL, session: 's1', fence: 3, expiresAt: Date.now() + 600000 }, pending: null,
  }]),
  ProjectAnalysisCache: table(), Stage1PlacementCache: table(), Stage2PlacementCache: table(), OptimiserRunHistory: table(),
  EngineeringCacheQuarantine: table(), MonitoredOperation: table(),
});
const PAUL_S = { id: PAUL, role: 'user', account_id: PAUL_ACC };
const OWNER_S = { id: OWNER, role: 'user', account_id: CR };
const A = { id: 'user-a', role: 'user', account_id: 'acc-a' };
const ctl = { editing_session: 's1', editing_fence: 3 };
const run = (db, session, body) => performSharedEngineeringOperation(db, {
  session, sharedEditingEnabled: true, sharePilotEnabled: true, ownerAccountId: session.account_id,
  body: { project_id: P, version_id: V, ...body },
});
const grant = (db) => db.ProjectSharePilotGrant.rows[0];
const S1 = 'Stage1PlacementCache';
const S2 = 'Stage2PlacementCache';
const read = async (db, session, entity, extra = {}) => (await run(db, session, { entity, op: 'filter', limit: 5, ...extra })).body.records;
// The server returns rows newest-first. The mock keeps insertion order, so the
// newest row is made first by newestFirst().
const newestFirst = (db, entity) => db[entity].rows.reverse();
// Entity adapter exactly as the client sees the service-only cache.
const adapter = (db, session, entity) => ({
  filter: async (_q, _s, limit) => read(db, session, entity, { limit }),
});

const BASE = 'stage1:v1:abc123def456';
const REC_FP = `${BASE}|rec:1,2,4`;
const complete = (q) => ({ quantity: q, status: 'complete', finalists: [{ finalistId: `f${q}` }], aProhibitionValidation: 'PASS' });
const s1Data = (extra = {}) => ({
  stage1_cache_version: STAGE1_CACHE_VERSION,
  placement_algorithm_version: STAGE1_PLACEMENT_ALGORITHM_VERSION,
  family_policy_version: STAGE1_FAMILY_POLICY_VERSION,
  current_fingerprint: REC_FP, status: 'complete',
  one_sub_result: complete(1), two_sub_result: complete(2), four_sub_result: complete(4),
  ...extra,
});
const S2FP = 'stage2:fp:1';
const s2Data = (extra = {}) => ({
  stage2_cache_version: STAGE2_CACHE_VERSION, stage2_ranking_version: STAGE2_RANKING_VERSION,
  stage2_canonical_version: STAGE2_CANONICAL_VERSION, current_fingerprint: S2FP, status: 'complete', ...extra,
});
const create = (db, session, entity, data) => run(db, session, { entity, op: 'create', data, ...ctl });
let r; let db; let h;

// ── 1. A newer incomplete record alongside an older valid record ─────────────
db = build();
const valid = (await create(db, PAUL_S, S1, s1Data())).body.record;
const incomplete = (await create(db, PAUL_S, S1, s1Data({ status: 'updating', one_sub_result: null }))).body.record;
newestFirst(db, S1);
h = await hydrateStage1PlacementCache(P, V, adapter(db, PAUL_S, S1));
assert.equal(h.recordId, incomplete.id, 'both rows are eligible; the newest is the default');
assert.equal(isStage1CacheValid(h, REC_FP), false, 'the newest alone would be invalid and hide the valid record');
assert.equal(selectStage1Candidate(h, REC_FP).recordId, valid.id, 'validate first, then select: the older valid record is chosen');
assert.equal(isStage1CacheValid(selectStage1Candidate(h, REC_FP), REC_FP), true);

// ── 2. Multiple non-quarantined records with the same fingerprint ────────────
db = build();
const first = (await create(db, PAUL_S, S1, s1Data())).body.record;
const second = (await create(db, PAUL_S, S1, s1Data())).body.record;
const stale = (await create(db, PAUL_S, S1, s1Data({ stage1_cache_version: 999 }))).body.record;
newestFirst(db, S1); // stale (newest), second, first
h = await hydrateStage1PlacementCache(P, V, adapter(db, PAUL_S, S1));
assert.equal(h.recordId, stale.id);
const picked = selectStage1Candidate(h, REC_FP);
assert.equal(picked.recordId, second.id, 'the newest VALID eligible record wins; an invalid newer one is skipped');
assert.notEqual(picked.recordId, first.id);
const OTHER = 'stage1:v1:other|rec:1,2,4';
assert.equal(selectStage1Candidate(h, OTHER).recordId, stale.id, 'no valid candidate for another fingerprint: newest returned, workflow recalculates');
assert.equal(isStage1CacheValid(selectStage1Candidate(h, OTHER), OTHER), false);

// Stage 2 uses the same validate-then-select rule.
db = build();
const s2ok = (await create(db, PAUL_S, S2, s2Data())).body.record;
await create(db, PAUL_S, S2, s2Data({ status: 'updating' }));
newestFirst(db, S2);
const rows2 = (await read(db, PAUL_S, S2)).map((x) => ({ ...x, recordId: x.id }));
assert.equal(rows2.length, 2);
const hyd2 = { ...rows2[0], alternates: rows2.slice(1) };
assert.equal(isStage2CacheValid(hyd2, S2FP), false);
assert.equal(selectStage2Candidate(hyd2, S2FP).recordId, s2ok.id);

// ── 3. An unaccepted operation ID never makes a row eligible ─────────────────
db = build();
await create(db, PAUL_S, S1, s1Data());
db[S1].rows.unshift({ id: 'unaccepted', project_id: P, version_id: V, account_id: CR, cache_op_id: 'op-never-settled', ...s1Data() });
assert.equal((await read(db, PAUL_S, S1)).some((x) => x.id === 'unaccepted'), false, 'an op id that is not quarantined is still not enough');
assert.equal((await read(db, PAUL_S, S1)).length, 1);
assert.equal((await read(db, OWNER_S, S1)).length, 1, 'same rule for the owner');
db[S1].rows.unshift({ id: 'mismatch', project_id: P, version_id: V, account_id: CR, cache_op_id: 'op-b', cache_accepted_op_id: 'op-a', ...s1Data() });
assert.equal((await read(db, PAUL_S, S1)).some((x) => x.id === 'mismatch'), false, 'acceptance for another operation is not acceptance');
r = await create(db, PAUL_S, S1, s1Data({ cache_op_id: 'forged', cache_accepted_op_id: 'forged' }));
assert.notEqual(r.body.record.cache_op_id, 'forged', 'a caller cannot forge an operation identity');
const stored = db[S1].rows.find((x) => x.id === r.body.record.id);
assert.equal(stored.cache_accepted_op_id, stored.cache_op_id, 'acceptance is the server own settlement evidence');
// An unsettled write (response lost, still pending) is not usable and not accepted.
db = build();
db[S2].hooks.failAfter = true;
r = await create(db, PAUL_S, S2, s2Data());
assert.equal(r.body.error, 'WRITE_UNCERTAIN');
db[S2].hooks.failAfter = false;
assert.equal(db[S2].rows.length, 1);
assert.equal(db[S2].rows[0].cache_accepted_op_id, undefined, 'no acceptance without settlement');
assert.equal((await read(db, PAUL_S, S2)).length, 0, 'unresolved result does not influence calculations');

// ── 4. A successfully settled cache result is usable ─────────────────────────
db = build();
r = await create(db, PAUL_S, S2, s2Data());
assert.deepEqual([r.status, r.body.editing_settled], [200, true]);
assert.equal(db[S2].rows[0].cache_accepted_op_id, db[S2].rows[0].cache_op_id);
assert.equal((await read(db, PAUL_S, S2)).length, 1);
// A resumed identical write (response lost, but it landed) is settled and accepted once.
db = build();
db[S2].hooks.failAfter = true;
const lostData = s2Data({ current_fingerprint: 'lost' });
await create(db, PAUL_S, S2, lostData);
db[S2].hooks.failAfter = false;
r = await create(db, PAUL_S, S2, lostData);
assert.deepEqual([r.body.resumed, grant(db).pending, db[S2].rows.length], [true, null, 1]);
assert.equal((await read(db, PAUL_S, S2)).length, 1, 'verified-landed write becomes eligible exactly once');
// An update re-stamps the row and it is accepted again once that update settles.
r = await run(db, PAUL_S, { entity: S2, op: 'update', id: db[S2].rows[0].id, data: { status: 'updating' }, ...ctl });
assert.equal(r.status, 200);
assert.equal(db[S2].rows[0].cache_accepted_op_id, db[S2].rows[0].cache_op_id);

// ── 5. A late-arriving superseded result ─────────────────────────────────────
db = build();
db[S2].hooks.failBefore = true;
await create(db, PAUL_S, S2, s2Data({ current_fingerprint: 'old' }));
db[S2].hooks.failBefore = false;
r = await create(db, PAUL_S, S2, s2Data({ current_fingerprint: 'new' }));
assert.equal(r.body.editing_settled, true);
const lateOp = db.EngineeringCacheQuarantine.rows[0].operation_id;
db[S2].rows.unshift({ id: 'late-q', project_id: P, version_id: V, account_id: CR, cache_op_id: lateOp, cache_accepted_op_id: lateOp, ...s2Data({ current_fingerprint: 'old' }), updated_date: '2035-01-01' });
db[S2].rows.unshift({ id: 'late-u', project_id: P, version_id: V, account_id: CR, cache_op_id: 'op-superseded', ...s2Data({ current_fingerprint: 'old' }), updated_date: '2036-01-01' });
assert.deepEqual((await read(db, PAUL_S, S2)).map((x) => x.current_fingerprint), ['new'], 'quarantined (even if marked accepted) and unaccepted late rows are excluded');
r = await run(db, PAUL_S, { entity: S2, op: 'update', id: 'late-q', data: { status: 'complete' }, ...ctl });
assert.equal(r.body.error, 'CACHE_RECORD_QUARANTINED');

// ── 6. Valid legacy cache restoration ────────────────────────────────────────
db = build();
db[S1].rows.push({ id: 'legacy', project_id: P, version_id: V, ...s1Data() });
h = await hydrateStage1PlacementCache(P, V, adapter(db, PAUL_S, S1));
assert.equal(h.recordId, 'legacy');
assert.equal(isStage1CacheValid(selectStage1Candidate(h, REC_FP), REC_FP), true, 'valid historical record restored without migration');
assert.equal(db[S1].rows[0].cache_op_id, undefined, 'historical record is untouched');

// ── 7. Safe regeneration when no eligible cache exists ───────────────────────
db = build();
db[S1].rows.push({ id: 'u1', project_id: P, version_id: V, account_id: CR, cache_op_id: 'op-1', ...s1Data() });
db[S1].rows.push({ id: 'u2', project_id: P, version_id: V, account_id: CR, cache_op_id: 'op-2', cache_accepted_op_id: 'op-other', ...s1Data() });
h = await hydrateStage1PlacementCache(P, V, adapter(db, PAUL_S, S1));
assert.equal(h, null, 'no eligible evidence');
assert.equal(isStage1CacheValid(selectStage1Candidate(h, REC_FP), REC_FP), false, 'the existing workflow recalculates');
r = await create(db, PAUL_S, S1, s1Data());
assert.equal(r.status, 200);
h = await hydrateStage1PlacementCache(P, V, adapter(db, PAUL_S, S1));
assert.equal(h.recordId, r.body.record.id, 'regenerated, accepted result is now the only eligible one');

// ── 8. The stranded operation ────────────────────────────────────────────────
db = build();
const histData = { current_fingerprint: 'hist', status: 'complete', project_id: P, version_id: V, account_id: CR };
const histFields = Object.keys(histData);
const histWrite = { entity: ENGINEERING_WRITE, cacheEntity: S2, op: 'create', projectId: P, versionId: V, accountId: CR, fields: histFields, digest: await digestOf(pickFields(histData, histFields)) };
grant(db).pending = { id: STRANDED, actor: PAUL, fence: 3, admittedAt: Date.now(), plan: { writes: [histWrite] } };
db[S2].rows.push({ id: 'legacy-ok', project_id: P, version_id: V, account_id: CR, current_fingerprint: 'older', status: 'complete' });
db[S2].rows.push({ id: 'stranded-late', ...histData });
assert.deepEqual((await read(db, PAUL_S, S2)).map((x) => x.id), ['legacy-ok'], 'late stranded result excluded while pending');
assert.equal((await quarantineAndRelease(db, { grantId: 'g1', actor: PAUL })).status, 'quarantined');
assert.equal(grant(db).pending, null);
assert.equal(db.EngineeringCacheQuarantine.rows[0].operation_id, STRANDED);
db[S2].rows.push({ id: 'stranded-late-2', ...histData, updated_date: '2040-01-01' });
assert.deepEqual((await read(db, PAUL_S, S2)).map((x) => x.id), ['legacy-ok'], 'late/duplicate stranded results stay ineligible');
assert.deepEqual((await read(db, OWNER_S, S2)).map((x) => x.id), ['legacy-ok']);
r = await create(db, PAUL_S, S2, { current_fingerprint: 'hist', status: 'complete' });
assert.equal(r.status, 200);
assert.ok((await read(db, PAUL_S, S2)).some((x) => x.id === r.body.record.id), 'newly generated, accepted evidence stays usable');
assert.equal((await read(db, PAUL_S, S2)).some((x) => x.id.startsWith('stranded')), false);

// ── 9. Authoritative saves and publications stay protected ───────────────────
for (const entity of ['ProjectVersion', 'EngineeringPublication']) {
  db = build();
  grant(db).pending = { id: 'auth-save', actor: PAUL, fence: 3, admittedAt: Date.now(), plan: { writes: [{ entity, id: V, projectId: P, versionId: V, revision: TS }] } };
  assert.equal((await quarantineAndRelease(db, { grantId: 'g1', actor: PAUL })).status, 'not_quarantinable');
  assert.ok(grant(db).pending, `${entity} stays unresolved`);
  r = await create(db, PAUL_S, S2, s2Data());
  assert.equal(r.body.error, 'RECOVERY_REQUIRED');
  assert.equal(db.EngineeringCacheQuarantine.rows.length, 0);
  assert.equal(db[S2].rows.length, 0, 'no cache write is performed while an authoritative operation is unresolved');
}

// ── 10. Ordinary dealer-owned project: accepted in the same write ────────────
db = build();
r = await run(db, A, { project_id: 'a-proj', version_id: 'a-ver', entity: S1, op: 'create', data: s1Data() });
assert.equal(r.status, 200);
assert.equal(r.body.record.cache_accepted_op_id, r.body.record.cache_op_id);
assert.equal((await read(db, A, S1, { project_id: 'a-proj', version_id: 'a-ver' })).length, 1);
assert.equal(db.MonitoredOperation.rows.length, 0, 'no extra diagnostics for ordinary dealers');

console.log('SHARE-02R3 cache acceptance and selection: all assertions passed');