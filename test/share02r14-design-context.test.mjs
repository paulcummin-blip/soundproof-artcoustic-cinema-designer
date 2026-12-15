import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveDesignContextAccess } from '../base44/shared/designContext/designContextAccess.js';
import { PILOT_PAIRS } from '../base44/shared/sharedProjectAuthority.js';

test('Design Context service scope requires an editable share, and writes require its current idle lease', async () => {
  const pair = PILOT_PAIRS.find(p => p.adminCutover);
  const user = { id: pair.recipient.user, role: 'user' };
  const project = { id: pair.projectId, account_id: pair.owner.account, controlled_save: true };
  const version = { id: pair.versionId, project_id: project.id, account_id: project.account_id, controlled_save: true };
  const holder = { actor: user.id, session: 'session', fence: 3, expiresAt: Date.now() + 60_000 };
  const grant = {
    id: 'grant', project_id: project.id, owner_account_id: project.account_id, owner_user_id: pair.owner.user,
    recipient_account_id: pair.recipient.account, recipient_user_id: user.id, generation: 1, active: true, holder,
  };
  const people = [pair.recipient, pair.owner];
  const records = {
    SystemConfig: [{ share_pilot_enabled: true }],
    Project: [project], ProjectVersion: [version], ProjectSharePilotGrant: [grant],
    User: people.map(p => ({ id: p.user, role: 'user', account_id: p.account, is_verified: true, soundproof_access_enabled: true })),
    AccountMembership: people.map(p => ({ id: p.membership, user_id: p.user, account_id: p.account, access_level: 'FULL_ACCESS', status: 'active' })),
    Account: people.map(p => ({ id: p.account, status: 'active', soundproof_eligible: true })),
  };
  const service = Object.fromEntries(Object.entries(records).map(([key, rows]) => [key, {
    filter: async scope => rows.filter(row => Object.entries(scope).every(([k, v]) => row[k] === v)),
  }]));
  const base44 = { entities: { Project: { get: async () => { throw new Error('ownership'); } } }, asServiceRole: { entities: service } };
  const scope = { projectId: project.id, versionId: version.id };
  const edit = { write: true, editSession: 'session', fence: 3, editingEnabled: 'true' };
  const check = options => resolveDesignContextAccess(base44, user, { ...scope, ...options });
  assert.equal((await check()).entities, service);
  assert.equal((await check(edit)).entities, service);
  assert.equal((await check({ ...edit, fence: 2 })).status, 403);
  assert.equal((await check({ ...edit, editingEnabled: 'false' })).status, 403);
  assert.equal((await check({ versionId: 'foreign' })).status, 404);
  grant.pending = { id: 'pending' };
  assert.equal((await check(edit)).status, 409);
  grant.pending = null;
  // Exercise the real handler without any network or hosted writes.
  const {readFileSync}=await import('node:fs');
  const {upstreamFailure}=await import('../base44/shared/sharePilotDiagnostics.js');
  const {verifyEditingLease}=await import('../base44/shared/sharedEngineeringWriteAdmission.js');
  const model=await import('../base44/shared/designContext/designContextModel.js');
  const persistence=await import('../base44/shared/designContext/designContextPersistence.js');
  const modules={...model,...persistence,upstreamFailure,verifyEditingLease,resolveDesignContextAccess,
    createClientFromRequest:()=>({...base44,auth:{me:async()=>user}}),
    resolveAccountAccess:async()=>({allowed:true,capabilities:{soundProof:true}}),
    globalThis:{Deno:{env:{get:()=>'true'}}}};
  const source=readFileSync('base44/functions/saveDesignContext/entry.ts','utf8')
    .replace(/^import[\s\S]*?from '[^']+';\n/gm,'').replace('export default async function(req)','return async function(req)');
  delete modules.default;
  const handle=new Function(...Object.keys(modules),source)(...Object.values(modules));
  let db=null,writes=0;
  version.updated_date='design1';
  service.DesignContext={
    filter:async()=>db?[db]:[],
    create:async data=>{writes++;db={...data,id:'record',updated_date:'t1'};return db},
    updateMany:async (where,patch)=>{
      if (!Object.entries(where).every(([key,val])=>db[key]===val)) return {updated:0};
      writes++;db={...db,...patch.$set,updated_date:'t2'};return {updated:1};
    }
  };
  const answer={question_id:'q',question:'Reason?',area:'seating',status:'answered',answer:'Clear aisle',decision_fingerprint:'fp'};
  const request=(override={})=>handle({json:async()=>({project_id:project.id,version_id:version.id,
    context_items:[answer],editing_session:'session',editing_fence:3,expected_context_revision:'dc2:none',design_revision:'design1',...override})});
  assert.equal((await request({editing_fence:2})).status,403);
  assert.equal((await request({design_revision:'old'})).status,409);
  assert.equal(writes,0);
  const first=await request();
  assert.equal(first.status,200);
  const ack=await first.json();
  assert.equal(ack.context_revision,persistence.contextRevision(db));
  assert.equal((await request()).status,200,'identical retry acknowledged without writing again');
  assert.equal(writes,1);
  const other={...answer,answer:'Different answer'};
  assert.equal((await request({context_items:[other]})).status,409,'a different stale answer cannot overwrite');
  assert.equal((await request({context_items:[other],expected_context_revision:ack.context_revision})).status,200);
  assert.equal(writes,2);
  assert.equal(db.context_items[0].answer,other.answer);
  const throttled=Object.assign(new Error('temporary'),{response:{status:429,headers:{'retry-after':'22'}}});
  const ownerProbe=base44.entities.Project.get;
  base44.entities.Project.get=async()=>{throw throttled};
  await assert.rejects(check({distinguishReadFailure:true}),error=>error===throttled);
  base44.entities.Project.get=ownerProbe;
  const flag=service.SystemConfig.filter;
  service.SystemConfig.filter=async()=>{throw throttled};
  const unavailable=await check({distinguishReadFailure:true});
  assert.deepEqual([unavailable.status,unavailable.upstream_status,unavailable.retry_after],[503,429,'22']);
  service.SystemConfig.filter=flag;
  holder.expiresAt = Date.now() - 1;
  assert.equal((await check(edit)).status, 403);
  grant.active = false;
  assert.equal((await check()).status, 404);
});
