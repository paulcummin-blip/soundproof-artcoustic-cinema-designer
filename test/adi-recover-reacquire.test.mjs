import assert from 'node:assert/strict';
import { handlePilot } from '../base44/functions/projectSharePilot/handler.js';
import { ENGINEERING_WRITE, digestOf, pickFields } from '../base44/shared/engineeringWriteOutcome.mjs';

// ADI pending-operation recovery on re-acquire, exercised through the real handler.
const PAIR = {
  projectId: '6b0eaa28633190ecc40e3f2d',
  versionId: '6b0eaa30e7b3ff56f149d0b6',
  owner: { user: '6a1166c68ddc81e5ea2cdf6c', account: '6a2690efdfb8492ee7facc01' },
  recipient: { user: '6a830b2bf5c2a90e258e4ba5', account: '6a82f6d2eab0f206c223f012', membership: '6a830ea1be5e4f5cc807b130' },
};

function matches(row, query) {
  return Object.entries(query).every(([key, value]) => {
    if (key === '$or') return value.some(condition => matches(row, condition));
    const actual = key.split('.').reduce((part, k) => part?.[k], row);
    if (value && typeof value === 'object') {
      if ('$in' in value) return value.$in.includes(actual);
      if ('$lte' in value) return actual <= value.$lte;
      if ('$gte' in value) return actual >= value.$gte;
      if ('$gt' in value) return actual > value.$gt;
    }
    return actual === value;
  });
}

function table() {
  const rows = new Map();
  return {
    rows,
    hooks: {},
    async filter(query = {}, sort, limit = Infinity) {
      if (this.hooks.beforeFilter) await this.hooks.beforeFilter();
      const found = [...rows.values()].filter(r => matches(r,query));
      if (sort === 'id') found.sort((a,b)=>a.id.localeCompare(b.id));
      return found.slice(0,limit).map(r=>({...r}));
    },
    async create(data) {
      const id = data.id || `rec-${rows.size + 1}-${Math.random().toString(36).slice(2, 8)}`;
      const row = { ...data, id, created_date: new Date().toISOString(), updated_date: new Date().toISOString() };
      rows.set(id, row);
      return { ...row };
    },
    async update(id, patch) { const next = { ...rows.get(id), ...patch }; rows.set(id, next); return next; },
    async updateMany(query, op) {
      let updated = 0;
      for (const [id, row] of rows) {
        if (matches(row, query)) { rows.set(id, { ...row, ...op.$set }); updated++; }
      }
      return { updated };
    },
  };
}

async function build({ pendingWrite, holder, pendingActor = PAIR.recipient.user }) {
  const e = {};
  for (const n of ['ProjectSharePilotGrant', 'Project', 'ProjectVersion', 'Account', 'AccountMembership', 'User', 'SystemConfig',
    'ProjectAnalysisCache', 'Stage1PlacementCache', 'Stage2PlacementCache', 'OptimiserRunHistory', 'EngineeringCacheQuarantine', 'MonitoredOperation',
    'ProjectAssetExport', 'ReportSnapshot', 'Proposal', 'ProposalSection', 'ProposalGeneration']) e[n] = table();
  const future = new Date(Date.now() + 86400000).toISOString();
  await e.SystemConfig.create({ id: 'cfg', share_pilot_enabled: true, share03_creation_claimed: true });
  await e.Account.create({ id: PAIR.owner.account, name: 'Internal', status: 'active', soundproof_eligible: true, account_type: 'admin', dealer_group: 'OTHER_DEALER', soundproof_access_expires_at: future });
  await e.Account.create({ id: PAIR.recipient.account, name: 'Artcoustic', status: 'active', soundproof_eligible: true, account_type: 'dealer', dealer_group: 'OTHER_DEALER', soundproof_access_expires_at: future });
  await e.User.create({ id: PAIR.owner.user, role: 'admin', account_id: PAIR.owner.account, is_verified: true, disabled: false, soundproof_access_enabled: true });
  await e.User.create({ id: PAIR.recipient.user, role: 'user', account_id: PAIR.recipient.account, is_verified: true, disabled: false, soundproof_access_enabled: true });
  await e.AccountMembership.create({ id: PAIR.recipient.membership, user_id: PAIR.recipient.user, account_id: PAIR.recipient.account, email: 'r@test', status: 'active', access_level: 'FULL_ACCESS', membership_role: 'dealer_admin' });
  await e.Project.create({ id: PAIR.projectId, controlled_save: true, name: 'Test', account_id: PAIR.owner.account, active_version_id: PAIR.versionId });
  await e.ProjectVersion.create({ id: PAIR.versionId, controlled_save: true, project_id: PAIR.projectId, account_id: PAIR.owner.account, version_number: 1, version_name: 'V1', design_state: {} });
  await e.ProjectSharePilotGrant.create({
    id: 'g1', project_id: PAIR.projectId, version_id: PAIR.versionId, owner_account_id: PAIR.owner.account, owner_user_id: PAIR.owner.user,
    recipient_account_id: PAIR.recipient.account, recipient_user_id: PAIR.recipient.user, active: true, generation: 0, revision: 4, fence: 7,
    holder: holder === undefined ? { actor: PAIR.recipient.user, session: 'old', fence: 7, expiresAt: Date.now() - 5000 } : holder,
    pending: { id: 'op-1', actor: pendingActor, fence: 7, admittedAt: Date.now() - 60000, plan: { writes: [pendingWrite] } },
  });
  return e;
}

const FIELDS = ['status', 'current_fingerprint'];
const DATA = { status: 'complete', current_fingerprint: 'fp-1' };
async function planFor(cacheEntity, data = DATA) {
  return {
    entity: ENGINEERING_WRITE, cacheEntity, op: 'create', projectId: PAIR.projectId, versionId: PAIR.versionId,
    accountId: PAIR.owner.account, fields: FIELDS, digest: await digestOf(pickFields(DATA, FIELDS)), stamped: true,
  };
}
const storeRow = (e, cacheEntity, data, opId = 'op-1') => e[cacheEntity].create({ project_id: PAIR.projectId, version_id: PAIR.versionId, cache_op_id: opId, ...data });
const session = (id) => ({ id, role: id === PAIR.owner.user ? 'admin' : 'user', email: `${id}@t`, account_id: id === PAIR.owner.user ? PAIR.owner.account : PAIR.recipient.account });
const acquire = (e, actor = PAIR.recipient.user) => handlePilot(
  new Request('https://app/functions/projectSharePilot', { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ action: 'acquire', project_id: PAIR.projectId, session: 'fresh' }) }),
  { enabled: true, sharedEditingEnabled: true, authenticate: async () => session(actor), service: () => e },
);
const grantOf = (e) => e.ProjectSharePilotGrant.rows.get('g1');

for (const cacheEntity of ['Stage2PlacementCache', 'ProjectAnalysisCache']) {
  // Landed + expired lease: settled and reacquired with a fresh fence.
  let e = await build({ pendingWrite: await planFor(cacheEntity) });
  await storeRow(e, cacheEntity, DATA);
  let res = await acquire(e);
  let body = await res.json();
  assert.equal(res.status, 200, JSON.stringify(body));
  assert.deepEqual([body.acquired, body.pending_settled, body.fence], [true, true, 8], `${cacheEntity}: settled and reacquired`);
  assert.equal(grantOf(e).pending, null);
  assert.equal(grantOf(e).holder.session, 'fresh');
  assert.equal(grantOf(e).holder.fence, 8);
  assert.equal(e.EngineeringCacheQuarantine.rows.size, 0, `${cacheEntity}: nothing quarantined`);

  // Another operation's identical content is not proof (stamped identity).
  e = await build({ pendingWrite: await planFor(cacheEntity) });
  await storeRow(e, cacheEntity, DATA, 'someone-else');
  res = await acquire(e);
  if (cacheEntity === 'ProjectAnalysisCache') {
    assert.equal(res.status, 409);
    assert.equal(grantOf(e).pending.id, 'op-1', 'unverified write is retained');
    assert.equal(e.EngineeringCacheQuarantine.rows.size, 0, 'authoritative cache is never quarantined');
  }
}

// Mismatched content on ProjectAnalysisCache: fails safely, pending retained, fence unchanged.
let e = await build({ pendingWrite: await planFor('ProjectAnalysisCache') });
await storeRow(e, 'ProjectAnalysisCache', { ...DATA, current_fingerprint: 'tampered' });
let res = await acquire(e);
assert.equal(res.status, 409);
assert.equal((await res.json()).error, 'RECOVERY_REQUIRED');
assert.equal(grantOf(e).pending.id, 'op-1');
assert.equal(grantOf(e).fence, 7);
assert.equal(grantOf(e).revision, 4, 'grant untouched');
assert.equal(e.EngineeringCacheQuarantine.rows.size, 0);

// Nothing stored at all: uncertain, retained.
e = await build({ pendingWrite: await planFor('ProjectAnalysisCache') });
res = await acquire(e);
assert.equal(res.status, 409);
assert.equal(grantOf(e).pending.id, 'op-1');

// Concurrent grant change during verification: conditional update loses, nothing is settled.
e = await build({ pendingWrite: await planFor('ProjectAnalysisCache') });
await storeRow(e, 'ProjectAnalysisCache', DATA);
let fired = false;
e.ProjectAnalysisCache.hooks.beforeFilter = async () => {
  if (fired) return;
  fired = true;
  const g = grantOf(e);
  e.ProjectSharePilotGrant.rows.set('g1', { ...g, revision: g.revision + 1 });
};
res = await acquire(e);
assert.equal(res.status, 409);
assert.equal(grantOf(e).pending.id, 'op-1', 'concurrent change keeps the pending operation');
assert.equal(grantOf(e).fence, 7);

// Unrelated actor (the owner) cannot settle another actor's pending operation.
e = await build({ pendingWrite: await planFor('ProjectAnalysisCache') });
await storeRow(e, 'ProjectAnalysisCache', DATA);
res = await acquire(e, PAIR.owner.user);
assert.equal(res.status, 409);
assert.equal(grantOf(e).pending.id, 'op-1');
assert.equal(grantOf(e).holder.session, 'old');

// Unrelated, unauthenticated-to-the-pair user is denied outright.
res = await acquire(e, 'stranger');
assert.equal(res.status, 403);
assert.equal(grantOf(e).pending.id, 'op-1');

// A live original lease is never cleared by recovery.
e = await build({ pendingWrite: await planFor('ProjectAnalysisCache'), holder: { actor: PAIR.recipient.user, session: 'old', fence: 7, expiresAt: Date.now() + 60000 } });
await storeRow(e, 'ProjectAnalysisCache', DATA);
res = await acquire(e);
assert.equal(res.status, 409);
assert.equal(grantOf(e).pending.id, 'op-1');
assert.equal(grantOf(e).holder.session, 'old');

console.log('adi-recover-reacquire: all assertions passed');

const { reconcileExpiredCacheGrant, reconcileExpiredCacheReceipts } = await import('../base44/shared/reconcileExpiredCacheReceipts.js');
const now = Date.now();
const receipt = { completed_by_fingerprint: { 'cal:v8:test': { status: 'complete', seats: [1,2] } } };
const cachePlan = { entity: ENGINEERING_WRITE, cacheEntity: 'ProjectAnalysisCache', op: 'update',
  recordId: 'cache', fields: Object.keys(receipt), digest: await digestOf(receipt),
  projectId: PAIR.projectId, accountId: PAIR.owner.account, versionId: PAIR.versionId };
async function abandoned(plan = cachePlan) {
  const entities = await build({ pendingWrite: plan });
  await entities.ProjectAnalysisCache.create({ id: 'cache', project_id: PAIR.projectId,
    version_id: PAIR.versionId, account_id: PAIR.owner.account, ...receipt });
  return entities;
}
async function statusOf(e, actor, action = 'holder', extra = {}) {
  return handlePilot(new Request('https://app/functions/projectSharePilot', {
    method:'POST', headers:{'content-type':'application/json'},
    body:JSON.stringify({project_id:PAIR.projectId,action,...extra})
  }), { enabled:true,sharedEditingEnabled:true,authenticate:async()=>session(actor),service:()=>e });
}
{
  const e = await abandoned();
  assert.equal((await (await statusOf(e,PAIR.owner.user)).json()).unresolved_save,true);
  assert.equal((await acquire(e,PAIR.owner.user)).status,409);
  const savedRow = structuredClone(e.ProjectAnalysisCache.rows.get('cache'));
  const [a,b] = await Promise.all([reconcileExpiredCacheReceipts(e),reconcileExpiredCacheReceipts(e)]);
  assert.equal(a.settled+b.settled,1,'two sweeps can settle exactly once');
  assert.equal(grantOf(e).revision,5);
  assert.equal(grantOf(e).fence,7);
  assert.equal(grantOf(e).holder,null);
  assert.equal(grantOf(e).pending,null);
  assert.deepEqual(e.ProjectAnalysisCache.rows.get('cache'),savedRow);
  assert.equal(e.EngineeringCacheQuarantine.rows.size,0);
  assert.equal((await reconcileExpiredCacheReceipts(e)).checked,0);
  assert.equal((await (await statusOf(e,PAIR.owner.user)).json()).unresolved_save,false);
  const dealer = await (await acquire(e,PAIR.owner.user)).json();
  assert.deepEqual([dealer.acquired,dealer.fence],[true,8]);
  assert.notEqual((await statusOf(e,PAIR.recipient.user,'renew',{session:'old',fence:7})).status,200);
  assert.equal((await acquire(e,PAIR.recipient.user)).status,409);
  assert.equal((await statusOf(e,PAIR.owner.user,'release',{session:'fresh',fence:8})).status,200);
}

const keep = async (change, expected) => {
  const e = await abandoned();
  const g = grantOf(e);
  await change(e,g);
  const before = structuredClone(grantOf(e));
  assert.equal(await reconcileExpiredCacheGrant(e,grantOf(e),Date.now()),expected);
  assert.deepEqual(grantOf(e),before);
};
await keep(e=>e.ProjectAnalysisCache.rows.delete('cache'),'unproven');
await keep(e=>e.ProjectAnalysisCache.update('cache',{completed_by_fingerprint:{}}),'unproven');
await keep(e=>e.ProjectAnalysisCache.update('cache',{account_id:'foreign'}),'unproven');
await keep(e=>e.ProjectAnalysisCache.update('cache',{updated_date:'2001-01-01T00:00:00Z'}),'unproven');
await keep((e,g)=>{g.holder.expiresAt=now+60000},'protected');
await keep((e,g)=>{g.closing_holder={expiresAt:now+60000}},'protected');
await keep((e,g)=>{g.active=false},'protected');
await keep((e,g)=>{g.fence++},'protected');
await keep((e,g)=>{g.pending.plan.writes=[cachePlan,cachePlan]},'protected');
await keep((e,g)=>{g.pending.plan.writes=[{...cachePlan,entity:'EngineeringPublication'}]},'protected');
await keep((e,g)=>{g.pending.plan.writes=[{...cachePlan,cacheEntity:'Stage2PlacementCache'}]},'protected');
await keep((e,g)=>{g.pending.plan.writes=[{...cachePlan,stamped:true}]},'unproven');
await keep((e,g)=>{g.pending.plan.writes=[{...cachePlan,op:'create',recordId:undefined}]},'protected');
await keep(e=>e.ProjectVersion.update(PAIR.versionId,{controlled_save:false}),'protected');
{
  const e = await abandoned();
  e.ProjectAnalysisCache.hooks.beforeFilter=async()=>{throw new Error('transient cache read')};
  assert.equal((await reconcileExpiredCacheReceipts(e)).failed,1);
  assert.equal(grantOf(e).pending.id,'op-1');
  delete e.ProjectAnalysisCache.hooks.beforeFilter;
  assert.equal((await reconcileExpiredCacheReceipts(e)).settled,1);
}
{
  const e = await abandoned();
  e.ProjectAnalysisCache.hooks.beforeFilter=async()=>{
    await e.ProjectSharePilotGrant.update('g1',{revision:5,holder:{...grantOf(e).holder,expiresAt:Date.now()+60000}});
  };
  assert.equal((await reconcileExpiredCacheReceipts(e)).changed,1);
  assert.equal(grantOf(e).pending.id,'op-1');
}
{
  const e = await abandoned({...cachePlan,op:'create',recordId:undefined,stamped:true});
  await e.ProjectAnalysisCache.update('cache',{cache_op_id:'op-1'});
  await e.ProjectAnalysisCache.create({...e.ProjectAnalysisCache.rows.get('cache'),id:'duplicate'});
  assert.equal((await reconcileExpiredCacheReceipts(e)).unproven,1);
  e.ProjectAnalysisCache.rows.delete('duplicate');
  assert.equal((await reconcileExpiredCacheReceipts(e)).settled,1);
}
{
  const e = await abandoned();
  for (let i=0;i<25;i++) {
    const id='a'+String(i).padStart(2,'0');
    const g=structuredClone(grantOf(e));
    g.pending.plan.writes[0].digest='missing';
    await e.ProjectSharePilotGrant.create({...g,id,project_id:id});
  }
  const result=await reconcileExpiredCacheReceipts(e);
  assert.deepEqual([result.checked,result.protected,result.settled],[26,25,1]);
}
{
  const e = await abandoned();
  const status = async actor => (await (await statusOf(e,actor)).json());
  assert.equal((await status(PAIR.recipient.user)).verify_cache_operation,'op-1');
  assert.equal((await status(PAIR.owner.user)).verify_cache_operation,undefined);
  assert.equal((await statusOf(e,PAIR.owner.user,'recover',{save_id:'op-1'})).status,403);
  assert.equal((await statusOf(e,PAIR.recipient.user,'recover',{save_id:'another'})).status,409);
  assert.equal(grantOf(e).pending.id,'op-1');
  assert.equal((await statusOf(e,PAIR.recipient.user,'recover',{save_id:'op-1'})).status,200);
  assert.equal((await status(PAIR.recipient.user)).unresolved_save,false);
  assert.equal(grantOf(e).holder,null);
  assert.equal(grantOf(e).fence,7);
}
console.log('SHARE-03 expired authoritative receipt and dealer handover checks passed');

// SHARE-04: legacy write_rejected, matching server incident, intact prior row.
{
  const refused = async () => {
    const e=await abandoned(), g=grantOf(e);
    e.SystemHealthIncident=table();
    const scope={operation_id:g.pending.id,project_id:PAIR.projectId,version_id:PAIR.versionId,account_id:PAIR.owner.account};
    await e.ProjectAnalysisCache.update('cache',{updated_date:new Date(g.pending.admittedAt-19000).toISOString(),completed_by_fingerprint:{prior:true}});
    const stages=['admitted','write_started','write_rejected'].map((stage,i)=>({stage,timestamp:new Date(g.pending.admittedAt+100+i*100).toISOString()}));
    await e.MonitoredOperation.create({...scope,id:'monitor',operation_type:'engineering_cache_write',
      stage_timeline:stages,last_progress_at:stages[2].timestamp,current_stage:'write_rejected',state:'failed',
      data_committed:null,error_code:'WRITE_UNCERTAIN',diagnostic_summary:'ProjectAnalysisCache.update digest='+cachePlan.digest.slice(0,16)+' code=WRITE_UNCERTAIN upstream_status=429 upstream_code=ERR_BAD_REQUEST retry_after=37 upstream_kind=rate_limit'});
    await e.SystemHealthIncident.create({...scope,id:'incident',component:'shared_engineering_persistence',operation:'ProjectAnalysisCache.update',
      error_code:'SHARED_PERSISTENCE_UNCERTAIN',stage_failed:'write_uncertain',error_detail:'code=WRITE_UNCERTAIN. Upstream HTTP 429.'});
    return e;
  };
  const verify=e=>statusOf(e,PAIR.recipient.user,'recover',{save_id:'op-1'});
  const e=await refused();
  const previous=structuredClone(e.ProjectAnalysisCache.rows.get('cache'));
  const response=await verify(e);
  assert.equal(response.status,200);
  assert.equal((await response.json()).cache_write_committed,false);
  assert.equal(grantOf(e).holder,null);
  assert.equal(grantOf(e).pending,null);
  assert.equal(grantOf(e).fence,7);
  assert.deepEqual(previous,e.ProjectAnalysisCache.rows.get('cache'));
  assert.equal((await acquire(e,PAIR.owner.user)).status,200);
  assert.equal((await acquire(e)).status,409);
  assert.equal(grantOf(e).fence,8);
  const both=await refused();
  const results=await Promise.all([verify(both),verify(both)]);
  assert.equal(results.filter(x=>x.status===200).length,1);
  assert.equal(grantOf(both).revision,5);
  for(const change of [
    e=>e.SystemHealthIncident.rows.clear(),
    e=>e.SystemHealthIncident.update('incident',{error_detail:'Upstream HTTP 500.'}),
    e=>e.MonitoredOperation.update('monitor',{account_id:'other'}),
    e=>e.MonitoredOperation.update('monitor',{stage_timeline:[]}),
    e=>e.MonitoredOperation.update('monitor',{diagnostic_summary:'HTTP 429'}),
    e=>e.MonitoredOperation.update('monitor',{data_committed:true}),
    e=>e.MonitoredOperation.create({...e.MonitoredOperation.rows.get('monitor'),id:'duplicate'}),
    e=>e.ProjectAnalysisCache.update('cache',{updated_date:new Date().toISOString()}),
    e=>e.ProjectAnalysisCache.update('cache',receipt),
    (e,g)=>{g.pending.replayed=true},
    (e,g)=>{g.pending.plan.writes=[{...cachePlan,fields:['engineering_publications']}]},
    (e,g)=>{g.holder.expiresAt=Date.now()+60000},
    (e,g)=>{g.pending.plan.writes=[{...cachePlan,entity:'ProjectVersion'}]},
  ]){
    const a=await refused();
    await change(a,grantOf(a));
    const original=structuredClone(grantOf(a));
    assert.notEqual((await verify(a)).status,200,String(change));
    assert.deepEqual(grantOf(a),original);
  }
  const recent=await refused();
  recent.SystemHealthIncident.rows.clear();
  await recent.MonitoredOperation.update('monitor',{data_committed:false,error_code:'CACHE_RATE_LIMITED',
    data_integrity_summary:JSON.stringify(['CACHE_RATE_LIMITED','ProjectAnalysisCache','update','cache',cachePlan.digest])});
  assert.equal((await verify(recent)).status,200);
  console.log('SHARE-04 refusal evidence, abandoned session, concurrent recovery and dealer controls passed');
}
