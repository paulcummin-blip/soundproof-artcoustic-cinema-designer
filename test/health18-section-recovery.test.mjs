import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {findInterruptedHeader,storedProposalHeader} from '../base44/shared/proposalHeaderReceipt.js';
import {sharedGenerationRow,readSharedGeneration} from '../base44/shared/proposalGeneration/proposalGenerationEntity.js';
import {digestOf} from '../base44/shared/engineeringWriteOutcome.mjs';
import {resolveSections} from '../base44/shared/proposalGenerationPrompts.js';
import {resolveSectionTitle} from '../base44/shared/systemDesignSummarySections.js';
function fresh(){
 const identity={project_id:'p',version_id:'v',account_id:'a'};
 const project={id:'p',active_version_id:'v',account_id:'a'};
 const version={id:'v',account_id:'a',project_id:'p',published_fingerprint:'eng'};
 const data=storedProposalHeader({...identity,creation_request_id:'first',status:'generating',
   title:'Test',selected_version_ids:['v'],proposal_type:'system_summary',client_brief:'saved',
   metadata:{source_identity:{engineering_fingerprint:'eng'},report_evidence:[{id:'report'}],
     project_interpretation:{generated_at:'original',stage:'interpret'}}});
 const row={...structuredClone(data),id:'draft',updated_date:'a',document_operation_id:'header'};
 const next=structuredClone(data);next.creation_request_id='next';next.metadata.project_interpretation.generated_at='new';
 const template=resolveSections('system_summary').map((s,i)=>({account_id:'a',section_type:s.type,
   section_key:s.key,title:resolveSectionTitle(s.type,s.title,'system_summary'),order_index:i,
   body:'',is_enabled:true,locked:false,dealer_notes:''}));
 const sections=template.map((t,i)=>({...t,...identity,id:'s'+i,proposal_id:row.id,document_operation_id:'op'+i,
   created_date:'a',updated_date:'a'})).reverse();
 const op={state:'running',current_stage:'preparing_evidence',last_progress_at:new Date(Date.now()-1250000).toISOString()};
 const records={MonitoredOperation:[op],Proposal:[row],ProposalSection:sections,ProposalGeneration:[],ProposalEdit:[]};
 const entities=Object.fromEntries(Object.entries(records).map(([k,v])=>[k,{filter:async()=>v}]));
 const run=async()=>{let verified;const resume=await findInterruptedHeader({entities,project,version},next,{
   actor:'recipient',template,requireMatch:true,onVerified:x=>{verified=x}});
   return {resume,verified}};
 return {run,sections,op,next,row,records,version};
}
test('confirmed stalled original has the exact ordered blank sections, including the disabled-on-publication option',async()=>{
 const f=fresh();const {resume,verified}=await f.run();
 assert.equal(resume.id,'draft');assert.equal(verified.stalled,true);
 assert.equal(verified.prior.length,9);assert.equal(verified.prior[8].section_type,'presented_options');
 f.sections.length=0;f.op.current_stage='writing_proposal';f.op.initiated_by='recipient';
 f.op.state='failed';f.op.error_code='evidence_unavailable';f.op.data_committed=true;
 assert.equal((await f.run()).verified.prior.length,0);
});
test('monitored stall requires unchanged inputs, no saved work, and no running, ambiguous or completed operation',async()=>{
 for(const change of [
  f=>f.op.last_progress_at=new Date().toISOString(),f=>f.op.state='completed',f=>f.op.initiated_by='other',
  f=>f.op.current_stage='writing_proposal',f=>f.records.MonitoredOperation.push({...f.op}),
  f=>f.row.review_receipts='approved',f=>f.row.photo_layout='crop',f=>f.next.client_brief='different',
  f=>f.next.metadata.report_evidence=[],f=>f.version.published_fingerprint='new',
  f=>f.sections.pop(),f=>f.sections[0].body='already written',f=>f.sections[0].updated_date='new',
  f=>f.sections[2].order_index=0,f=>f.sections[0].dealer_notes='private',f=>f.sections[0].account_id='foreign',
  f=>f.sections[0].metadata={},f=>f.records.ProposalEdit.push({}),f=>f.records.ProposalGeneration.push({}),
 ]){const f=fresh();change(f);await assert.rejects(f.run(),{status:409},String(change))}
});
test('service attribution is independent of the generation author and covered by the receipt',async()=>{
 const input={created_by:'Author',record_fingerprint:'fingerprint',proposal_id:'one'};
 const stored=sharedGenerationRow(input,{created_by:'Service'});
 assert.equal(stored.created_by,'Service');assert.deepEqual(readSharedGeneration(stored),input);
 assert.notEqual(await digestOf(stored),await digestOf({...stored,generation_author:'changed'}));
 assert.deepEqual(readSharedGeneration(input),input);
});
test('failure phase retains the retry and back controls after a stale readiness message clears',()=>{
 const s=readFileSync('src/components/proposal/wizard/GenerateStep.jsx','utf8');
 const failure=s.slice(s.indexOf('if (error || phase === GENERATION_PHASE.FAILED)'));
 assert.match(failure,/onClick=\{onRetry\}/);assert.match(failure,/onClick=\{onBack\}/);
});
