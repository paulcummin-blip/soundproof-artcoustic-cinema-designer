import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { reportWriter } from '../base44/shared/reportDesignIntent/reportWriter.js';
import { premiumWriter } from '../base44/shared/adiWriter/premiumWriter.js';
import { writerIncidentFields, readWriterLimit } from '../base44/shared/adiWriter/writerLimitDiagnostics.js';
import { recordProposalGenerationIncident, recordSystemIncident } from '../base44/shared/systemHealth/incidentRecorder.js';

const sample = {prompt:'Confidential text', file_urls:['https://test.invalid/secret-image']};
const headers = {'retry-after':'12.5','x-request-id':'req_abcdef1234','x-ratelimit-remaining-tokens':'0',
 'x-ratelimit-reset-tokens':'2m13.1s','x-ratelimit-limit-requests':'500','x-ratelimit-remaining-project-requests':'3',
 'x-should-retry':'false', 'authorization':'private-key'};
function fixture(kind, error, status=429) {
  let count=0;
  const wire = async () => {
    count++;
    return {ok:false, status, headers:new Headers(headers), json:async()=>({error})};
  };
  const writer = kind === 'report' ? reportWriter('sk-test-key',wire) : premiumWriter('sk-test-key',{fetchImpl:wire});
  return {writer, count:()=>count};
}

for (const [code,reason] of [['insufficient_quota','allowance'],['project_spend_limit_exceeded','allowance'],
 ['api_key_spend_limit_exceeded','allowance'],['slow_down','rate_limit'],['rate_limit_exceeded','rate_limit'],
 ['request_too_large','request_size'],['new_provider_detail','unknown']]) {
  test('429 classifies '+code+' without disclosing provider data or retrying',async()=>{
    const {writer,count}=fixture('report',{code,message:'a private name sk-test-key',type:'private-value'});
    await assert.rejects(writer(sample),{message:'Report writer unavailable (http_429).'});
    assert.equal(count(),1);
    const fields=writerIncidentFields(writer,'original');
    assert.equal(fields.http_status,429);
    const info=JSON.parse(fields.diagnostic_summary.slice('Writer 429 '.length,-' original'.length));
    assert.equal(info.reason,reason);
    assert.equal(info.retry_after_ms,12500);
    assert.equal(info.request_id,'req_abcdef1234');
    assert.equal(info.remaining_tokens,0);
    assert.equal(info.remaining_project_requests,3);
    assert.equal(info.reset_tokens,'2m13.1s');
    assert.equal(info.should_retry,false);
    assert.ok(info.prompt_characters>=sample.prompt.length);
    assert.equal(info.image_count,1);
    assert.doesNotMatch(JSON.stringify([fields,writer.calls]),/private|Confidential|secret-image|sk-test|new_provider_detail/);
    assert.doesNotMatch(JSON.stringify(writer.calls),/request_id|retry_after|req_abcdef/);
  });
}
test('a single oversized input is distinguished from a busy minute',()=>{
  const d=readWriterLimit({status:429},{error:{type:'tokens',code:'rate_limit_exceeded',
    message:'Request too large for model on tokens per min (TPM): Limit 80000, Requested 87000.'}});
  assert.equal(d.reason,'request_size');
  assert.equal(d.provider_requested,87000);
  assert.equal(d.provider_limit,80000);
  assert.equal(d.unit,'TPM');
  assert.equal(d.retry_after_ms,null);
});
test('invalid metadata stays unknown, milliseconds take priority, no unsafe strings survive',()=>{
  const response={status:429,headers:new Headers({'retry-after':'20','retry-after-ms':'810','x-request-id':'user@example.com',
    'x-ratelimit-remaining-requests':'confidential','x-ratelimit-reset-requests':'untrusted value'})};
  const d=readWriterLimit(response,null);
  assert.equal(d.retry_after_ms,810);
  assert.equal(d.request_id,null);
  assert.equal(d.reason,'unknown');
  assert.equal(d.remaining_requests,undefined);
  assert.equal(d.reset_requests,undefined);
  assert.equal(readWriterLimit({status:429,headers:{get(){throw Error('test')}}},null).reason,'unknown');
});
test('a wait suggested only in the error is numeric and never overrides a header',()=>{
  const p={error:{code:'rate_limit_exceeded',message:'Private context. Please try again in 2.25s.'}};
  const info=readWriterLimit({status:429},p);
  assert.equal(info.retry_after_ms,2250);
  assert.equal(info.retry_source,'provider_hint');
  assert.doesNotMatch(JSON.stringify(info),/Private context/);
  assert.equal(readWriterLimit({status:429,headers:new Headers({'retry-after':'8'})},p).retry_after_ms,8000);
  assert.equal(readWriterLimit({status:429},{error:{...p.error,code:'insufficient_quota'}}).retry_after_ms,null);
});
test('limits stay local to the failed writer and clear on a new call',async()=>{
  let n=0;
  const a=reportWriter('sk-test-key',async()=>({ok:false,status:++n===1?429:503,json:async()=>null}));
  const b=fixture('proposal',null).writer;
  await assert.rejects(a(sample),/http_429/);
  assert.equal(writerIncidentFields(a,'A').http_status,429);
  assert.deepEqual(writerIncidentFields(b,'B'),{diagnostic_summary:'B'});
  await assert.rejects(a(sample),/http_503/);
  assert.deepEqual(writerIncidentFields(a,'A'),{diagnostic_summary:'A'});
});
for (const kind of ['report','proposal']) test(kind+' stores the 429 in a private incident occurrence',async()=>{
  const {writer,count}=fixture(kind,{type:'insufficient_quota',message:'private customer'});
  await assert.rejects(writer(sample),/http_429/);
  assert.equal(count(),1);
  const rows=[];
  const client={asServiceRole:{entities:{
    IncidentOccurrence:{create:async row=>{rows.push(row);return {...row,id:'one'}},update:async()=>{}},
    SystemHealthIncident:{filter:async()=>[],get:async()=>({id:'test',occurrence_count:1,initial_notification_claimed:true}),
      create:async row=>({...row,id:'test'}),update:async()=>{},updateMany:async()=>({matchedCount:0})}
  }}};
  const common={runtime_environment:'preview',test_run_id:'test-26a'};
  if(kind==='report') await recordSystemIncident(client,{...common,component:'report_generation',operation:'generateReportDesignIntent',
    error_code:'REPORT_NARRATIVE_FAILED',severity:'medium',...writerIncidentFields(writer,'summary')});
  else await recordProposalGenerationIncident(client,{...common,writer,incidentContext:{errorCode:'PROVIDER_FAILED',failureType:'provider_failed'}});
  assert.equal(rows.length,1);
  assert.equal(rows[0].http_status,429);
  assert.match(rows[0].diagnostic_summary,/insufficient_quota/);
  assert.doesNotMatch(rows[0].diagnostic_summary,/private customer/);
});
test('both Technical Report routes and the proposal bind the actual writer to their incident',()=>{
  const read=name=>readFileSync(new URL('../base44/functions/'+name+'/entry.ts',import.meta.url),'utf8');
  const report=read('generateReportDesignIntent');
  assert.equal(report.match(/writer: coreInput\.invokeLLM/g)?.length,2);
  assert.match(report,/writerIncidentFields\(writer, buildNarrativeFailureDiagnostic\(attempt\)\)/);
  const proposal=read('generateProposal');
  assert.match(proposal,/invokeLLM: proposalWriter,/);
  const incident=proposal.split('await recordProposalGenerationIncident(base44, {')[1]?.split('\n        });')[0];
  assert.match(incident,/writer: proposalWriter,/);
});
