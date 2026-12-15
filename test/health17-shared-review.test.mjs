import test from 'node:test';
import assert from 'node:assert/strict';
import {controlledReview,reviewFields} from '../base44/shared/controlledProposalReview.js';
import {sharedReadiness} from '../base44/shared/sharedProposalReadiness.js';
import {resolveDocumentAccess} from '../base44/shared/controlledDocumentWrite.js';
import {PILOT_PAIRS,resolveSharedEvidenceRead} from '../base44/shared/sharedProjectAuthority.js';
import {documentKey} from '../base44/shared/proposalApproval/documentDecision.js';
import {requireIssuableProposal} from '../base44/shared/sharedProposalIssuance.js';
import {matchesSelectionInputs} from '../base44/shared/publicationSelectionIdentity.js';
import {confirmedOutdated} from '../src/components/room/bass/bassReconciliationStatus.js';
import {requestReadiness,readingQueue,forgetReadiness} from '../src/components/proposal/sourceAuthority/sharedReadinessQueue.js';

const access={allowed:true,capabilities:{soundProof:true}};
function fixture(){
  const pair=PILOT_PAIRS[0],people=[pair.owner,pair.recipient],user={id:pair.recipient.user,role:'user'};
  const key={project_id:pair.projectId,version_id:pair.versionId,account_id:pair.owner.account};
  const project={id:key.project_id,account_id:key.account_id,controlled_save:true,notes:'private'};
  const version={id:key.version_id,project_id:key.project_id,account_id:key.account_id,controlled_save:true,design_state:{},published_fingerprint:'eng',updated_date:'date'};
  const grant={id:'grant',project_id:project.id,owner_account_id:project.account_id,owner_user_id:pair.owner.user,
    recipient_account_id:pair.recipient.account,recipient_user_id:user.id,generation:3,active:true,
    holder:{actor:user.id,session:'current',fence:3,expiresAt:Date.now()+60000}};
  const p={...key,id:'prop',proposal_type:'single',metadata:{brief_coverage_required:false},
    engineering_snapshot:{identity:{engineeringFingerprint:'eng'}},selected_version_ids:[version.id],status:'generated'};
  const records={SystemConfig:[{share_pilot_enabled:true}],Project:[project],ProjectVersion:[version],ProjectSharePilotGrant:[grant],
    User:people.map(x=>({id:x.user,role:x.role||'user',account_id:x.account,is_verified:true,soundproof_access_enabled:true})),
    AccountMembership:people.map(x=>({id:x.membership,user_id:x.user,account_id:x.account,access_level:'FULL_ACCESS',status:'active'})),
    Account:people.map(x=>({id:x.account,status:'active',account_type:x.role||'dealer',soundproof_eligible:true})),
    Proposal:[p],ProposalGeneration:[{...key,proposal_id:'prop',generation_id:'g'},{...key,proposal_id:'other',generation_id:'h'}],
    ProjectAssetExport:[{...key,document_type:'speaker_design'},{...key,version_id:'other',document_type:'speaker_design'}],
    ReportSnapshot:[{...key,report_type:'project'}]};
  const db=Object.fromEntries(Object.entries(records).map(([k,table])=>[k,{filter:async q=>structuredClone(table.filter(row=>Object.entries(q).every(([f,v])=>row[f]===v)))}]));
  const api={entities:{Project:{get:async()=>null}},asServiceRole:{entities:db}};
  const body={shared:true,project_id:project.id,version_id:version.id,proposal_id:'prop',editing_session:'current',editing_fence:3};
  return {key,project,version,p,db,api,body,records,grant,user,
    open:()=>controlledReview(api,user,access,body),read:()=>resolveDocumentAccess(api,user,body,false,{distinguishReadFailure:true})};
}

test('controlled review requires the current grant, lease, access and single draft',async t=>{
  const old=globalThis.Deno;
  globalThis.Deno={env:{get:()=> 'true'}};
  t.after(()=>{globalThis.Deno=old;});
  const f=fixture(),control=await f.open();
  assert.deepEqual((await control.entities.ProposalGeneration.filter({proposal_id:'other'})).map(g=>g.generation_id),['g']);
  await assert.rejects(controlledReview(f.api,f.user,{},f.body),{status:403});
  f.grant.generation++;
  await assert.rejects(control.current(),{status:409});
  for(const change of [f=>f.grant.active=false,f=>f.grant.holder.fence++,f=>f.grant.holder.expiresAt=0,
    f=>f.grant.pending={id:'pending'},f=>f.p.status='issued',f=>f.p.account_id='other',
    f=>f.body.proposal_id={$ne:null},f=>f.p.selected_version_ids.push('other'),f=>f.user.id='unrelated']){
    const separate=fixture();change(separate);await assert.rejects(separate.open());
  }
});
test('only visible content travels to the shared review',()=>{
  const hidden={dealer_notes:'private',review_receipts:'private',audit:'private',edited_by:'private'};
  const result=reviewFields({...hidden,fields:[{text:'visible',...hidden}],document_validation:{document_sections:[{body:'visible',...hidden}]}});
  assert.match(JSON.stringify(result),/visible/);assert.doesNotMatch(JSON.stringify(result),/private/);
});
test('one readiness response with a fresh grant check and no private project fields',async()=>{
  const f=fixture(),scope=await f.read();
  const result=await sharedReadiness(scope,f.read,'true');
  assert.equal(result.items.length,1);assert.equal(result.snapshots.length,1);assert.equal(result.project.notes,undefined);
  await assert.rejects(sharedReadiness(scope,f.read,'false'),{status:403});
  f.version.updated_date='new';await assert.rejects(sharedReadiness(scope,f.read,'true'),{status:409});
  f.version.updated_date='date';f.grant.generation++;await assert.rejects(sharedReadiness(scope,f.read,'true'),{status:409});
  f.grant.active=false;await assert.rejects(sharedReadiness(scope,f.read,'true'));
});
test('an approval binds the uploaded PDF, revision and one registration',async()=>{
  const {key,p,db,records}=fixture();
  const v={valid:true,document_sections:[{id:'s',body:'Text'}]};
  const hash='a'.repeat(64);
  const issue=uploadedHash=>requireIssuableProposal({service:{entities:db},identity:key,row:{document_type:'proposal',source_record_id:p.id},
    fingerprint:'eng',uploadedHash,readDocument:async()=>v});
  await assert.rejects(issue(hash));
  p.review_receipts=JSON.stringify([{revision:await documentKey(p,v),pdf_sha256:hash}]);
  await assert.rejects(issue('b'.repeat(64)),{code:'PROPOSAL_PDF_MISMATCH'});
  assert.equal((await issue(hash)).id,p.id);
  v.document_sections[0].body='Revised';await assert.rejects(issue(hash));
  v.document_sections[0].body='Text';p.photo_layout='changed';await assert.rejects(issue(hash));
  delete p.photo_layout;records.ProjectAssetExport.push({...key,source_record_id:p.id});
  await assert.rejects(issue(hash),{code:'PROPOSAL_ALREADY_ISSUED'});
});
test('failed reads and superseded identities never authorise reassessment',()=>{
  const status={matched:false,cacheKey:'k'};
  for(const reason of ['cache-record-unavailable','reconciling','identity-changed-during-read','reconciliation-error: failed','missing-rebuilt-identity'])
    assert.equal(confirmedOutdated({...status,reason},'k'),false);
  assert.equal(confirmedOutdated({...status,reason:'missing bass row',readStatus:'unavailable'},'k'),false);
  assert.equal(confirmedOutdated({...status,reason:'no-saved-contract-for-rebuilt-identity: exact key not found'},'k'),true);
  assert.equal(confirmedOutdated({...status,reason:'missing bass row'},'other'),false);
});
test('different occupied coordinates or Primary seats invalidate the old result separately',()=>{
  const {project,version}=fixture();
  const seats=[{id:'a',x:1.9,y:2.91,z:1.2,priority:'primary'}];
  version.design_state.seating_positions=structuredClone(seats);
  const pub={report_snapshot:{report_project:{project_id:project.id,version_id:version.id,seating_positions:seats}}};
  assert.equal(matchesSelectionInputs(project,version,pub),true);
  seats[0].x+=0.1;assert.equal(matchesSelectionInputs(project,version,pub),false);
  seats[0].x=1.9;seats[0].priority='secondary';assert.equal(matchesSelectionInputs(project,version,pub),false);
});
test('in-flight sharing expires at completion, on retry and on navigation',async()=>{
  let context={generation:1},calls=0;
  const load=()=>requestReadiness('p','v',()=>context,async()=>{calls++;return {project:{id:'p'},version:{id:'v',project_id:'p'},items:[],snapshots:[]}});
  await Promise.all([load(),load()]);assert.equal(calls,1);await load();assert.equal(calls,2);
  const stalled=load();forgetReadiness('p','v',context);const next=load();await assert.rejects(stalled);await next;
  const obsolete=load();context={generation:2};await assert.rejects(obsolete);await load();
});
test('limit work across versions without changing order or continuing after navigation',async()=>{
  let n=0,peak=0;
  const queue=readingQueue(()=>true);
  const ids=['a','b','c','d','e'];
  const out=await Promise.all(ids.map(id=>queue(async()=>{peak=Math.max(peak,++n);await new Promise(r=>setImmediate(r));n--;return id;})));
  assert.deepEqual(out,ids);assert.equal(peak,2);
  await assert.rejects(readingQueue(()=>false)(()=>assert.fail('ran stale work')));
});
test('an upstream rate limit survives the unavailable classification',async()=>{
  const {db}=fixture();db.SystemConfig.filter=async()=>{throw Object.assign(new Error('limited'),{response:{status:429}});};
  const result=await resolveSharedEvidenceRead(db,{},'p','v');assert.equal(result.status,'unavailable');assert.equal(result.upstream_status,429);
});

