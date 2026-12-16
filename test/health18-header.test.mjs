import test from 'node:test';
import assert from 'node:assert/strict';
import { findInterruptedHeader, storedProposalHeader } from '../base44/shared/proposalHeaderReceipt.js';
import { settleLandedPendingCacheWrite } from '../base44/shared/settleLandedPendingCacheWrite.js';
import { DOCUMENT_WRITE, digestOf } from '../base44/shared/engineeringWriteOutcome.mjs';
import { issuedReadRecovery } from '../src/components/library/issuedDocument/issuedReadRecovery.js';
import { reportUploadReceiptApi } from '../src/components/library/issuedDocument/reportUploadReceipt.js';

async function setup(){
  const version={id:'v',project_id:'p',account_id:'a',version_name:'Original',published_at:'date',published_fingerprint:'f'};
  const project={id:'p',active_version_id:'v',account_id:'a'};
  const citation={project_report_snapshot_id:'snap',version_id:'v'};
  const metadata={source_identity:{project_id:'p',version_id:'v',version_label:'Version 1 - Original',engineering_fingerprint:'f',published_at:'date'},
    report_evidence:[citation],project_interpretation:{generated_at:'t',text:'same'}};
  const data={project_id:'p',account_id:'a',creation_request_id:'req',proposal_type:'system_summary',selected_version_ids:['v'],
    version_id:'v',title:'Cinema',status:'generating',narrative_goal:'cinema',client_brief:'fictional',
    engineering_snapshot:{identity:{projectId:'p',versionId:'v',engineeringFingerprint:'f'},report_evidence:citation},metadata};
  const original={...data,document_operation_id:'stamped'};
  const row={...original,id:'row',created_date:'t',updated_date:'t',metadata:{project_interpretation:metadata.project_interpretation,
    word_count:'standard',language:'en-GB',tone:'professional',selected_versions:[]}};
  const write={entity:DOCUMENT_WRITE,cacheEntity:'Proposal',op:'create',projectId:'p',versionId:'v',accountId:'a',fields:Object.keys(original),digest:await digestOf(original)};
  const pending={actor:'recipient',id:'stamped',fence:8,plan:{writes:[write]}};
  const grant={id:'grant',revision:10,active:true,pending,holder:{expiresAt:20,actor:'recipient',fence:8},fence:8};
  const ops=[{state:'failed',current_stage:'preparing_evidence'}], sections=[];
  let count=0;
  const table = rows=>({filter:async()=>rows});
  const entities={Proposal:table([row]),ProposalSection:table(sections),ProposalGeneration:table([]),MonitoredOperation:table(ops),
    ProjectSharePilotGrant:{...table([grant]),updateMany:async(q,u)=>{
      assert.equal(q.revision,10);assert.equal(q['pending.id'],'stamped');assert.equal(q.active,true);
      assert.equal(u.$set.pending,null);assert.equal(u.$set.holder,null);count++;return {updated:1};
    }}};
  const run=(actor='recipient')=>settleLandedPendingCacheWrite(entities,{actor,records:{version,project},grantId:'grant',now:()=>30});
  const resume=options=>findInterruptedHeader({project,version,entities},storedProposalHeader(data),options);
  return {run,resume,version,row,data,pending,grant,ops,sections,count:()=>count};
}
test('same actor can settle a proven failed header only after expiry, then reuse just that empty row',async()=>{
  const f=await setup();
  assert.equal((await f.run()).status,'settled');assert.equal(f.count(),1);
  assert.equal((await f.resume()).id,'row');
  assert.equal((await f.resume({requireMatch:true})).id,'row');
  f.data.client_brief='different';assert.equal(await f.resume(),null);
  await assert.rejects(f.resume({requireMatch:true}),e=>e.status===409);
  assert.equal(f.row.status,'generating');
  const h=storedProposalHeader(f.data);
  assert.deepEqual(h.metadata.clarification_answers,[]);assert.equal(h.metadata.word_count,'standard');
  assert.equal(h.metadata.report_evidence[0].project_report_snapshot_id,'snap');
});
test('never release a live, mismatched, edited, revoked, superseded or populated proposal',async()=>{
  for(const change of [f=>f.row.title='other',f=>f.version.published_fingerprint='changed',f=>f.row.updated_date='other',
    f=>f.grant.active=false,f=>f.grant.holder.actor='another',f=>f.grant.holder.expiresAt=31,f=>f.pending.fence=9,f=>f.sections.push({id:'any'}),
    f=>f.ops[0].state='running',f=>f.row.document_operation_id='other',f=>f.pending.plan.writes[0].digest='different',
    f=>f.row.metadata.word_count='other',f=>f.row.metadata.source_identity={},f=>f.row.version_id='different']){
    const f=await setup();change(f);assert.notEqual((await f.run()).status,'settled');assert.equal(f.count(),0);
  }
  const f=await setup();assert.equal((await f.run('different')).status,'denied');assert.equal(f.count(),0);
});
test('one joined document read, one hinted retry, no retained response and no cross-context response',async()=>{
  let n=0,ctx=1;const body={project_id:'p',version_id:'v',record_id:'a'};
  const read=issuedReadRecovery(async()=>{if(++n===1)throw {status:503,data:{upstream_status:429,rate_limited:true,retry_after:0}};return n},()=>ctx);
  const a=read(body);assert.equal(a,read(body));assert.equal(await a,2);assert.equal(await read(body),3);
  const other=read(body);ctx++;await assert.rejects(other,/access changed/);
  for(const status of [403,409,429,503]){
    let calls=0;
    const denied=issuedReadRecovery(async()=>{calls++;throw {status}},()=>ctx);
    await assert.rejects(denied(body));assert.equal(calls,1);
  }
});
test('speaker and proposal resume only when exact operation status proves there is no writer',async()=>{
  for(const type of ['speaker_design','system_design_summary','proposal'])for(const status of ['ready','unknown','writing','refused','stored']){
    const entry={issued:{uploadOperationId:'op',recordRecoveryVersion:1},uploadReceiptConfirmed:true,fileUri:'private'};
    const calls=[];
    const api=reportUploadReceiptApi({entry,invoke:async({action,row,operation_id})=>{
      assert.equal(row.document_type,type);assert.equal(operation_id,'op');calls.push(action);
      return {data:{state:calls.length===1?'unknown':calls.length===2?status:'stored'}};
    }});
    const result=api.create({document_type:type});
    if(['ready','stored'].includes(status))assert.equal((await result).state,'stored');
    else await assert.rejects(result);
    assert.equal(calls.length,status==='ready'?3:2);
  }
});
