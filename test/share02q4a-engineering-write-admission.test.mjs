import assert from 'node:assert/strict';
import { performSharedEngineeringOperation } from '../base44/shared/sharedEngineeringPersistence.js';
import { editingAuthority } from '../base44/shared/editingAuthority.mjs';
import { compareAndSet, readGrant } from '../base44/shared/editingGrantStore.js';
import { establishOutcome } from '../base44/shared/pendingOutcome.mjs';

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
  create: async function (d) { const row = { id: `n${++seq}`, ...d }; if (this.hooks.beforeCommit) await this.hooks.beforeCommit(); rows.push(row); if (this.hooks.afterCommit) await this.hooks.afterCommit(); return { ...row }; },
  update: async function (id, d) { const row = rows.find((r) => r.id === id); if (this.hooks.afterCommit) { Object.assign(row, d); await this.hooks.afterCommit(); } Object.assign(row, d); return { ...row }; },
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
  ]),
  ProjectVersion: table([
    { id: V, project_id: P, account_id: CR, controlled_save: true, updated_date: TS },
    { id: 'a-ver', project_id: 'a-proj', account_id: 'acc-a' },
  ]),
  ProjectSharePilotGrant: table([{
    id: 'g1', created_date: '2026-12-01', project_id: P, version_id: V, owner_account_id: CR, owner_user_id: OWNER,
    recipient_account_id: PAUL_ACC, recipient_user_id: PAUL, active, generation: 1, revision: 0, fence: 3,
    holder: holder === undefined ? { actor: PAUL, session: 's1', fence: 3, expiresAt: Date.now() + 60000 } : holder, pending: null,
  }]),
  ProjectAnalysisCache: table(), Stage1PlacementCache: table(), Stage2PlacementCache: table(), OptimiserRunHistory: table(), EngineeringCacheQuarantine: table(), MonitoredOperation: table(),
});
const PAUL_S = { id: PAUL, role: 'user', account_id: PAUL_ACC };
const OWNER_S = { id: OWNER, role: 'user', account_id: CR };
const A = { id: 'user-a', role: 'user', account_id: 'acc-a' };
const ctl = { editing_session: 's1', editing_fence: 3 };
const run = (db, session, body, extra = {}) => performSharedEngineeringOperation(db, {
  session, sharedEditingEnabled: true, sharePilotEnabled: true, ownerAccountId: session.account_id,
  body: { project_id: P, version_id: V, ...body }, ...extra,
});
const grant = (db) => db.ProjectSharePilotGrant.rows[0];
const S1 = 'Stage1PlacementCache';
// STEP-3: the admission mechanics below are exercised on an AUTHORITATIVE entity (completed
// bass evidence). Replaceable placement caches take no admission; see the Step 3 test.
const S2 = 'ProjectAnalysisCache';
const transition = (db) => editingAuthority({ compareAndSet: (id, rev, next) => compareAndSet(db, id, rev, next) });
const readers = (db) => ({ readEngineeringRecords: async (entity, query) => db[entity].filter(query, '-updated_date', 100) });
let r;

// ── Authorised writes on every engineering entity are admitted and settled ────
let db = build();
const revisionBefore = grant(db).revision;
r = await run(db, PAUL_S, { entity: S2, op: 'create', data: { current_fingerprint: 'f1', status: 'complete' }, ...ctl });
assert.deepEqual([r.status, r.body.editing_settled, grant(db).pending], [200, true, null], 'collaborator create admitted and settled');
assert.ok(grant(db).revision > revisionBefore, 'admission and settlement went through the grant revision');
assert.equal(grant(db).fence, 3, 'fence unchanged by a write');
r = await run(db, PAUL_S, { entity: S2, op: 'update', id: db[S2].rows[0].id, data: { status: 'updating' }, ...ctl });
assert.deepEqual([r.status, r.body.editing_settled, grant(db).pending], [200, true, null]);
await run(db, PAUL_S, { entity: S1, op: 'create', data: { current_fingerprint: 'fp.1', status: 'complete', one_sub_result: { x: 1 } }, ...ctl });
r = await run(db, PAUL_S, { entity: S1, op: 'update_many', query: { id: db[S1].rows[0].id, status: 'complete' }, update: { $set: { one_sub_result: { x: 2 } } }, ...ctl });
assert.deepEqual([r.status, r.body.result.updated, 'editing_settled' in r.body, grant(db).pending], [200, 1, false, null], 'conditional repair performed with its predicate and no admission');
assert.deepEqual(db[S1].rows[0].one_sub_result, { x: 2 });
r = await run(db, PAUL_S, { entity: 'ProjectAnalysisCache', op: 'create', data: { status: 'complete', current_fingerprint: 'b1', completed_by_fingerprint: { b1: { ok: 1 } } }, ...ctl });
assert.deepEqual([r.status, grant(db).pending], [200, null], 'completed bass evidence');
await run(db, PAUL_S, { entity: 'OptimiserRunHistory', op: 'create', data: { run_id: 'r1' }, ...ctl });
await run(db, PAUL_S, { entity: 'OptimiserRunHistory', op: 'create', data: { run_id: 'r2' }, ...ctl });
const ids = db.OptimiserRunHistory.rows.map((x) => x.id);
r = await run(db, PAUL_S, { entity: 'OptimiserRunHistory', op: 'delete_many', ids, ...ctl });
assert.deepEqual([r.status, r.body.deleted, db.OptimiserRunHistory.rows.length, grant(db).pending], [200, 2, 0, null], 'ADI run history delete admitted and settled');
r = await run(db, PAUL_S, { entity: 'OptimiserRunHistory', op: 'delete_many', ids: ['nothing'], ...ctl });
assert.deepEqual([r.status, r.body.deleted, grant(db).pending], [200, 0, null], 'nothing to delete admits nothing');

// Owner of the controlled project holding control.
db = build({ holder: { actor: OWNER, session: 'o1', fence: 3, expiresAt: Date.now() + 60000 } });
r = await run(db, OWNER_S, { entity: S2, op: 'create', data: { current_fingerprint: 'o' }, editing_session: 'o1', editing_fence: 3 });
assert.deepEqual([r.status, r.body.editing_settled, grant(db).pending], [200, true, null], 'owner write admitted and settled');

// ── Conditional predicates are preserved ─────────────────────────────────────
db = build();
await run(db, PAUL_S, { entity: S1, op: 'create', data: { current_fingerprint: 'fp', status: 'complete', one_sub_result: { x: 1 } }, ...ctl });
r = await run(db, PAUL_S, { entity: S1, op: 'update_many', query: { id: db[S1].rows[0].id, status: 'updating' }, update: { $set: { one_sub_result: { x: 9 } } }, ...ctl });
assert.deepEqual([r.status, r.body.result.updated, db[S1].rows[0].one_sub_result, grant(db).pending], [200, 0, { x: 1 }, null], 'a predicate that matches nothing writes nothing and leaves no admission');

// ── Rejections ───────────────────────────────────────────────────────────────
db = build();
for (const extra of [{}, { editing_session: 's1' }, { editing_session: 'x', editing_fence: 3 }, { editing_session: 's1', editing_fence: 2 }]) {
  r = await run(db, PAUL_S, { entity: S2, op: 'create', data: { current_fingerprint: 'n' }, ...extra });
  assert.ok([403, 409].includes(r.status), 'no current control, no write');
}
assert.deepEqual([db[S2].rows.length, grant(db).pending], [0, null], 'rejections write and admit nothing');
db = build({ holder: { actor: PAUL, session: 's1', fence: 3, expiresAt: Date.now() - 1 } });
r = await run(db, PAUL_S, { entity: S2, op: 'create', data: { current_fingerprint: 'n' }, ...ctl });
assert.deepEqual([r.status, r.body.error, db[S2].rows.length, grant(db).pending], [403, 'EXPIRED', 0, null], 'expired session refused');
db = build({ active: false });
r = await run(db, PAUL_S, { entity: S2, op: 'create', data: { current_fingerprint: 'n' }, ...ctl });
assert.equal(r.status, 403, 'revoked grant refused');
db = build();
r = await run(db, OWNER_S, { entity: S2, op: 'create', data: { current_fingerprint: 'n' }, editing_session: 's1', editing_fence: 3 });
assert.deepEqual([r.status, r.body.error], [409, 'IN_USE'], 'owner is refused while the collaborator holds control');
r = await run(db, PAUL_S, { entity: S2, op: 'create', data: {}, ...ctl }, { sharedEditingEnabled: false });
assert.equal(r.status, 403);

// ── An existing pending operation blocks a conflicting write ─────────────────
db = build();
const other = { id: 'other-save', actor: PAUL, fence: 3, admittedAt: Date.now(), plan: { writes: [{ entity: 'EngineeringPublication', fingerprint: 'fp' }] } };
grant(db).pending = other;
r = await run(db, PAUL_S, { entity: S2, op: 'create', data: { current_fingerprint: 'a' }, ...ctl });
assert.deepEqual([r.status, r.body.error, db[S2].rows.length, grant(db).pending.id], [409, 'RECOVERY_REQUIRED', 0, 'other-save'], 'blocked, and the other operation is untouched');

// ── Interrupted write: committed but never acknowledged ──────────────────────
db = build();
db[S2].hooks.afterCommit = async () => { throw new Error('connection lost'); };
r = await run(db, PAUL_S, { entity: S2, op: 'create', data: { current_fingerprint: 'int', status: 'complete' }, ...ctl });
assert.deepEqual([r.status, r.body.error], [409, 'WRITE_UNCERTAIN']);
const pending = grant(db).pending;
assert.ok(pending, 'the admission stays in place');
const w = pending.plan.writes[0];
assert.deepEqual([w.entity, w.cacheEntity, w.projectId, w.versionId, w.accountId], ['EngineeringCacheWrite', S2, P, V, CR], 'plan names the exact scope');
// Release, transfer and a new acquire are all refused while unresolved.
let t = await transition(db)(await readGrant(db, 'g1'), { action: 'release', actor: PAUL, session: 's1', fence: 3 });
assert.equal(t.status, 'recovery_required', 'release is blocked while an admitted write is unresolved');
db.ProjectSharePilotGrant.rows[0].holder.expiresAt = Date.now() - 1;
t = await transition(db)(await readGrant(db, 'g1'), { action: 'acquire', actor: OWNER, session: 'o1', fence: 0 });
assert.equal(t.status, 'recovery_required', 'control cannot transfer to the other participant');
db.ProjectSharePilotGrant.rows[0].holder.expiresAt = Date.now() + 60000;
// The persisted record proves it landed, so the existing recovery path clears it.
assert.equal(await establishOutcome(pending, readers(db)), 'landed');
// The identical retry resumes the admission, sees it already landed and does not write twice.
db[S2].hooks.afterCommit = null;
r = await run(db, PAUL_S, { entity: S2, op: 'create', data: { current_fingerprint: 'int', status: 'complete' }, ...ctl });
assert.deepEqual([r.status, r.body.resumed, r.body.editing_settled, db[S2].rows.length, grant(db).pending], [200, true, true, 1, null], 'safe resume: settled without a duplicate write');

// ── Interrupted before commit: nothing landed, still unresolved ──────────────
db = build();
db[S2].hooks.beforeCommit = async () => { throw new Error('timeout'); };
r = await run(db, PAUL_S, { entity: S2, op: 'create', data: { current_fingerprint: 'nope' }, ...ctl });
assert.equal(r.body.error, 'WRITE_UNCERTAIN');
assert.equal(await establishOutcome(grant(db).pending, readers(db)), 'uncertain', 'untouched records never prove failure');
r = await run(db, PAUL_S, { entity: S2, op: 'create', data: { current_fingerprint: 'different' }, ...ctl });
// STEP-3: an unresolved AUTHORITATIVE write is never quarantined or superseded by a different write.
assert.deepEqual([r.status, r.body.error], [409, 'RECOVERY_REQUIRED'], 'a different authoritative write is refused');
assert.equal(db.EngineeringCacheQuarantine.rows.length, 0, 'authoritative evidence is never quarantined');
db[S2].hooks.beforeCommit = null;
r = await run(db, PAUL_S, { entity: S2, op: 'create', data: { current_fingerprint: 'nope' }, ...ctl });
assert.deepEqual([r.status, r.body.editing_settled, db[S2].rows.length, grant(db).pending], [200, true, 1, null], 'the identical write resumes, lands once and settles');
r = await run(db, OWNER_S, { entity: S2, op: 'create', data: {}, editing_session: 'o1', editing_fence: 3 });
assert.equal(r.status, 409, 'the other participant remains locked out until control changes properly');

// ── Landed but unverifiable ──────────────────────────────────────────────────
db = build();
const realCreate = db[S2].create;
db[S2].create = async function (d) { return realCreate.call(this, { ...d, current_fingerprint: 'mangled' }); };
r = await run(db, PAUL_S, { entity: S2, op: 'create', data: { current_fingerprint: 'real' }, ...ctl });
assert.deepEqual([r.status, r.body.error, !!grant(db).pending], [409, 'WRITE_UNVERIFIED', true], 'a write that cannot be verified stays admitted');

// ── Revocation during an admitted write: settlement preserves it ─────────────
db = build();
db[S2].hooks.afterCommit = async () => {
  const g = await readGrant(db, 'g1');
  const res = await transition(db)(g, { action: 'revoke', actor: OWNER });
  assert.equal(res.status, 'ok');
};
r = await run(db, PAUL_S, { entity: S2, op: 'create', data: { current_fingerprint: 'rv' }, ...ctl });
assert.deepEqual([r.status, r.body.editing_settled, grant(db).active, grant(db).pending, grant(db).holder], [200, true, false, null, null], 'revocation is honoured once the admitted write settles');
r = await run(db, PAUL_S, { entity: S2, op: 'create', data: { current_fingerprint: 'after' }, ...ctl });
assert.equal(r.status, 403, 'writes after revocation are refused');

// ── Release during an admitted write is blocked until it settles ─────────────
db = build();
let releaseDuring;
db[S2].hooks.afterCommit = async () => { releaseDuring = await transition(db)(await readGrant(db, 'g1'), { action: 'release', actor: PAUL, session: 's1', fence: 3 }); };
await run(db, PAUL_S, { entity: S2, op: 'create', data: { current_fingerprint: 'rl' }, ...ctl });
assert.equal(releaseDuring.status, 'recovery_required');
db[S2].hooks.afterCommit = null;
t = await transition(db)(await readGrant(db, 'g1'), { action: 'release', actor: PAUL, session: 's1', fence: 3 });
assert.equal(t.status, 'ok', 'release succeeds once settled');

// ── Ordinary dealer-owned workflows are unchanged ────────────────────────────
db = build();
const grantBefore = JSON.stringify(grant(db));
const PLACEMENT = 'Stage2PlacementCache';
r = await run(db, A, { project_id: 'a-proj', version_id: 'a-ver', entity: PLACEMENT, op: 'create', data: { current_fingerprint: 'plain' } });
assert.deepEqual([r.status, 'editing_settled' in r.body, db[PLACEMENT].rows.length], [200, false, 1], 'no admission for an uncontrolled dealer project');
r = await run(db, A, { project_id: 'a-proj', version_id: 'a-ver', entity: PLACEMENT, op: 'update', id: db[PLACEMENT].rows[0].id, data: { status: 'complete' } });
assert.equal(r.status, 200);
assert.equal(JSON.stringify(grant(db)), grantBefore, 'the share grant is never touched');

console.log('SHARE-02Q4A engineering write admission: all assertions passed');
// SHARE-04: explicit entity rejection, an intact active lease and a normal retry.
{
  const refusal = { originalError: {code:'ERR_BAD_REQUEST',response:{status:429,headers:{'retry-after':'37'}}} };
  const body = { entity:S2, op:'update', id:'cache', data:{status:'complete',current_fingerprint:'new'}, ...ctl };
  const setup = () => {
    const e=build();
    e[S2].rows.push({id:'cache',project_id:P, version_id:V,account_id:CR,updated_date:TS,
      current_fingerprint:'old',status:'complete',engineering_publications:{published:{unchanged:true}}});
    return e;
  };
  const e=setup(), before=structuredClone(e[S2].rows[0]), active=structuredClone(grant(e).holder);
  const update=e[S2].update;
  e[S2].update=async()=>{throw refusal};
  const failed=await run(e,PAUL_S,body);
  assert.deepEqual([failed.status,failed.body.error,failed.body.editing_settled],[429,'CACHE_RATE_LIMITED',true]);
  assert.deepEqual(grant(e).holder,active);
  assert.equal(grant(e).pending,null);
  assert.deepEqual(e[S2].rows[0],before);
  assert.equal(e.MonitoredOperation.rows[0].data_committed,false);
  assert.equal((await run(e,OWNER_S,{...body,editing_session:'another'})).status,409);
  e[S2].update=update;
  assert.equal((await run(e,PAUL_S,body)).body.editing_settled,true);
  assert.equal(e[S2].rows[0].current_fingerprint,'new');
  for (const error of [new Error('timeout'),{status:429},{response:{status:429}},{response:{status:503,headers:{'retry-after':'10'}}},{response:{status:413}}]) {
    const a=setup();
    a[S2].update=async()=>{throw error};
    assert.equal((await run(a,PAUL_S,body)).body.error,'WRITE_UNCERTAIN');
    assert.ok(grant(a).pending);
  }
  for(const change of ['row','fence','replay','read','cas']){
    const a=setup();
    a[S2].update=async()=>{
      if(change==='row') a[S2].rows[0].current_fingerprint='other';
      if(change==='fence') grant(a).fence++;
      if(change==='replay') grant(a).pending.replayed=true;
      if(change==='read') a[S2].filter=async()=>{throw new Error('network')};
      if(change==='cas') a.ProjectSharePilotGrant.updateMany=async()=>({updated:0});
      throw refusal;
    };
    assert.equal((await run(a,PAUL_S,body)).body.editing_settled,false,change);
    assert.ok(grant(a).pending,change);
  }
  const uncertain=setup();
  uncertain[S2].update=async()=>{throw new Error('timeout')};
  await run(uncertain,PAUL_S,body);
  uncertain[S2].update=async()=>{throw refusal};
  assert.equal((await run(uncertain,PAUL_S,body)).body.error,'WRITE_UNCERTAIN');
  assert.equal(grant(uncertain).pending.replayed,true);
  const big=setup();
  big[S2].update=async()=>{throw {response:{status:413,data:{code:'entity_record_too_large'}}}};
  assert.equal((await run(big,PAUL_S,body)).body.error,'RECORD_TOO_LARGE');
  assert.equal(grant(big).pending,null);
  const created=setup();
  created.OptimiserRunHistory.hooks.beforeCommit=async()=>{throw refusal};
  assert.equal((await run(created,PAUL_S,{...ctl,entity:'OptimiserRunHistory',op:'create',data:{run_id:'sample'}})).body.editing_settled,true);
  assert.equal(created.OptimiserRunHistory.rows.length,0);
  console.log('SHARE-04 direct rejection, protection and retry passed');
}
