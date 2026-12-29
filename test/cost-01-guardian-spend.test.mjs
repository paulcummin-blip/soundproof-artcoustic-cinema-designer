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
