import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from "node:fs";
import { runtimeForSpend, estimateDocumentSpend, monitorDocumentSpend, reportSpendIdentity, proposalSpendIdentity, observeDocumentSpend } from '../base44/shared/guardian/documentSpend.js';
import { normalizeFailureMechanism } from '../base44/shared/systemHealth/notificationGroupKey.js';
const call = (i,o,id,c=0,w=0,r=0) => ({requested_model:'gpt-6.3-astra',returned_model:'gpt-6.3-astra',provider_response_id:id,explicit_no_breakpoints:true,usage:{input_tokens:i,output_tokens:o,cached_input_tokens:c,cache_write_tokens:w,reasoning_tokens:r}});
const estimate = (...calls) => estimateDocumentSpend([{calls}]);
test('priced from actual input/output counters; reasoning not double counted', () => {
  assert.ok(Math.abs(estimate(call(50000,5000,'a',0,0,3000)).estimated_pence-46.98)<1e-9);
  assert.ok(Math.abs(estimate(call(55000,6000,'b')).estimated_pence-53.244)<1e-9);
  assert.equal(estimate(call(50000,5000,'a')).exceeds_limit,false);
  assert.equal(estimate(call(55000,6000,'b')).exceeds_limit,true);
});
test('exact 50p not over; a fraction over is', () => {
  const rows=[{calls:[call(60000,0,'a')]}];
  assert.equal(estimateDocumentSpend(rows,.5/.48).exceeds_limit,false);
  assert.equal(estimateDocumentSpend(rows,.50001/.48).exceeds_limit,true);
});
test('cache weights replace input; long context prices and duplicate provider IDs', () => {
  const a=call(100000,10000,'a',20000,10000);
  assert.ok(Math.abs(estimate(a,a).lower_usd-(70000*8+20000*.4+10000*10+10000*40)/1e6)<1e-9);
  assert.ok(Math.abs(estimate(call(300000,10000,'b')).lower_usd-5.4)<1e-9);
});
test('missing usage is incomplete, but proven lower bound can trigger', () => {
  const missing={requested_model:'gpt-6.3-astra',usage:null};
  const e=estimate(call(55000,6000,'a'),missing);
  assert.equal(e.complete,false); assert.equal(e.estimated_pence,null); assert.equal(e.exceeds_limit,true);
  assert.equal(estimate(missing).exceeds_limit,false);
  assert.equal(estimate(call(1000,100,'c',null,null)).complete,false);
  assert.equal(estimate(call(1000,100,'d',0,null)).complete,true);
});
test('report snapshot shares stages; proposal retry traces original generation', () => {
  assert.deepEqual(reportSpendIdentity({id:'s',generated_at:'t'}),['snapshot','s','t']);
  const p={creation_request_id:'request'};
  const chain=[{generation_id:'g1',generation_number:1},{generation_id:'g2',generation_number:2,retry_of_generation_id:'g1'}];
  assert.deepEqual(proposalSpendIdentity(p,chain,'g2',{},'x'),['create','request']);
  assert.deepEqual(proposalSpendIdentity(p,chain,null,{generation_id:'g3'},'x'),['generation','g3']);
});
test('ledger persists numeric calls even on failure; no calls means no row; no copy', async () => {
  const rows=[];const base44={asServiceRole:{entities:{DocumentApiSpend:{create:async data=>rows.push(data)}}}};
  const writer={calls:[{...call(1000,100,'a'),prompt:'SECRET',output:'SECRET',apiKey:'SECRET'}]};
  const metadata={documentType:'technical_report',identity:['snapshot','s','t'],stage:'narrative',projectId:'p',runtimeEnvironment:'preview'};
  await assert.rejects(observeDocumentSpend(base44,writer,metadata,async()=>{throw Error('fail')}));
  await observeDocumentSpend(base44,{calls:[]},metadata,async()=>42);
  await observeDocumentSpend(base44,writer,{...metadata,stage:'product_commentary'},async()=>42);
  await observeDocumentSpend(base44,writer,{...metadata,runtimeEnvironment:'production'},async()=>42);
  assert.equal(rows.length,3); assert.equal(rows[0].document_key,rows[1].document_key); assert.notEqual(rows[0].document_key,rows[2].document_key);
  assert.equal(JSON.stringify(rows).includes('SECRET'),false);
});
test('combined report stages and corrections cross threshold, distinct document alerts, failed delivery retried, pause respected',async()=>{
  const key='a'.repeat(64),key2='b'.repeat(64);
  const rows=[{id:'a',document_key:key,runtime_environment:'preview',stage:'narrative',calls:[call(35000,3000,'a')]},{id:'b',document_key:key,runtime_environment:'preview',stage:'product_commentary',calls:[call(20000,3000,'b')]},{id:'c',document_key:key2,runtime_environment:'preview',calls:[call(55000,6000,'c')]}];
  const reviewed=new Set(),sent=new Set(),attempts=[]; let fail=true;
  const store={pending:async()=>rows.filter(r=>!reviewed.has(r.id)),rows:async key=>rows.filter(r=>r.document_key===key),alreadyAlerted:async row=>sent.has(row.document_key),alert:async row=>{attempts.push(row.document_key);if(fail&&row.document_key===key)return false;sent.add(row.document_key);return true},review:async row=>reviewed.add(row.id)};
  assert.equal((await monitorDocumentSpend(store,{allowed:async()=>false})).reviewed,0);
  const one=await monitorDocumentSpend(store);assert.equal(one.reviewed,1);assert.equal(one.alerted,1);
  fail=false;const two=await monitorDocumentSpend(store);assert.equal(two.reviewed,2);assert.equal(two.alerted,1);
  rows.push({id:'d',document_key:key,runtime_environment:'preview',calls:[call(1000,100,'d')]});
  assert.equal((await monitorDocumentSpend(store)).alerted,0);assert.equal(attempts.length,3);
  assert.notEqual(normalizeFailureMechanism({component:'document_cost',error_code:'DOCUMENT_API_COST_EXCEEDED',detail:'costdoc:'+key}),normalizeFailureMechanism({component:'document_cost',error_code:'DOCUMENT_API_COST_EXCEEDED',detail:'costdoc:'+key2}));
});
test('Technical Report usage and incidents follow the same environment for initial, rewrite and commentary paths',()=>{
  const classify=origin=>runtimeForSpend({headers:new Headers(origin?{origin}: {})});
  assert.equal(classify('https://preview-sandbox.example.invalid'),'preview');
  assert.equal(classify('https://app.example.invalid'),'production');
  assert.equal(classify(null),'production');
  for(const name of ['generateReportDesignIntent','generateReportProductCommentary']){
    const source=readFileSync(new URL('../base44/functions/'+name+'/entry.ts',import.meta.url),'utf8');
    assert.ok(source.includes('const reportEnvironment = runtimeForSpend(req);'));
    assert.ok(source.includes('runtimeEnvironment: reportEnvironment'));
    assert.ok(source.includes('runtime_environment: reportEnvironment'));
    if(name==='generateReportDesignIntent')assert.equal(source.split('writer: coreInput.invokeLLM, reportEnvironment });').length-1,2);
  }
});

import { reviewTestSpend } from '../base44/shared/guardian/documentSpend.js';
const devRequest = new Request('https://preview.example.invalid',{headers:{'X-Data-Env':'dev'}});
function ledger() {
  const rows=[],controls=[];
  const matches=(r,query)=>Object.keys(query).every(k=>query[k]===r[k]);
  const DocumentApiSpend={
    create:async data=>{const row={id:String(rows.length),...data};rows.push(row);return row},
    filter:async (query,order,limit)=>rows.filter(r=>matches(r,query)).slice(0,limit),
    updateMany:async (query,patch)=>rows.filter(r=>matches(r,query)).forEach(r=>Object.assign(r,patch.$set))
  };
  const base44={asServiceRole:{entities:{GuardianControl:{filter:async()=>controls},DocumentApiSpend}}};
  const record=async(calls,extra={})=>observeDocumentSpend(base44,{calls},{documentType:'technical_report',identity:['snapshot','saved','time'],
    stage:'narrative',projectId:'p',runtimeEnvironment:'preview',testData:devRequest,...extra},async()=>42);
  return {base44,rows,controls,record};
}
test('Cinema C test records get automatic cost estimates, failed draft remains chargeable and separate from the successful run',async()=>{
 const {rows,record,base44}=ledger();
 await record([call(21817,1764,'a'),call(22000,1812,'b')],{testData:null});
 await record([call(21925,1405,'c')]);
 await record([call(8239,924,'d')],{stage:'product_commentary'});
 await record([call(18831,1585,'e'),call(7539,1525,'f')],{documentType:'client_proposal',stage:'proposal_generation'});
 assert.ok(rows.every(r=>r.monitor_state==='reviewed' && r.estimate.delivery==='test_only'));
 assert.equal(rows[2].estimate.calls,4);
 assert.equal(rows[2].estimate.exceeds_limit,true);
 assert.equal(rows[2].estimate.estimated_pence.toFixed(2),'64.84');
 assert.equal((rows[1].estimate.operation_pence+rows[2].estimate.operation_pence).toFixed(2),'26.19');
 assert.equal(rows[3].estimate.estimated_pence.toFixed(2),'26.26');
 assert.equal((await reviewTestSpend(base44,devRequest)).reviewed,0);
});
test('Test cost recovery cannot review production, accept caller environment hints, bypass pause or send alerts',async()=>{
 const {base44,controls,record,rows}=ledger();
 controls.push({enabled:false,authority_level:1});
 await record([call(80000,7000,'a')]);
 await record([call(4000,10,'b')],{runtimeEnvironment:'production'});
 assert.ok(rows.every(row=>row.monitor_state==='pending'));
 controls.pop();
 for (const req of [new Request('https://preview.test'),new Request('https://preview.test',{headers:{'X-Data-Env':'prod'}})]){
   await assert.rejects(reviewTestSpend(base44,req),/Test Data required/);
 }
 const result=await reviewTestSpend(base44,devRequest);
 assert.equal(result.reviewed,1);assert.equal(result.alerted,0);assert.ok(result.documents[0].over);
 assert.equal(rows[1].monitor_state,'pending');
});
test('An invisible spend event cannot receive a zero estimate or be marked reviewed',async()=>{
 let wrote=false;
 const result=await monitorDocumentSpend({pending:async()=>[{id:'missing',document_key:'x'}],rows:async()=>[],review:async()=>{wrote=true}});
 assert.equal(result.incomplete,1);assert.equal(wrote,false);
});
test('A missing earlier reading stays unknown and a proven 50p warning survives Test Data review',async()=>{
 const {rows,record,base44}=ledger();
 const parts=[[{...call(0,0,'missing'),usage:null}],[call(21817,1764,'a'),call(22000,1812,'b')],[call(21925,1405,'c')],[call(8239,924,'d')]];
 for (const calls of parts)await record(calls,{testData:null});
 await record([call(18831,1585,'e'),call(7539,1525,'f')],{documentType:'client_proposal',testData:null});
 const result=await reviewTestSpend(base44,devRequest);
 assert.equal(result.reviewed,5);assert.equal(result.pending,false);
 const [report,proposal]=result.documents;
 assert.equal(report.pence,null);assert.equal(report.unknown,1);
 assert.equal(report.lowerPence.toFixed(2),'64.84');
 assert.ok(report.over);assert.equal(result.alerted,0);
 assert.equal(proposal.pence.toFixed(2),'26.26');assert.equal(proposal.over,false);
 assert.ok(rows.every(row=>row.monitor_state==='reviewed'));
});
