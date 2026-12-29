import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {documentTranslation} from '../base44/shared/international/documentTranslation/service.js';
import {premiumWriter} from '../base44/shared/adiWriter/premiumWriter.js';
import {observeDocumentSpend,estimateDocumentSpend} from '../base44/shared/guardian/documentSpend.js';
import {scriptedWriter,GERMAN,world,memoryTable,passagesOf} from './fixtures/translationFixtures.mjs';

const init=(type='technical')=>{
  const {store,admin}=world(), mock=scriptedWriter({translations:i=>GERMAN[i.english]||'Geänderte Beschreibung'});
  const source={id:'source',type,identities:['Mr Fictional'],revision:'1',accountId:'account',projectId:'project',narrative:[]};
  const passages=passagesOf(type);
  const user={id:'owner'};
  const run=(action,extra={})=>documentTranslation({source,user,store,access:admin,writer:mock.make,body:{passages,action,locale:'de',...extra}});
  const approve=async()=>{
    const state=await run('open');
    for (const batch of state.pending) await run('translate',{batch,plan:state.plan});
    const draft=await run('assemble',{plan:state.plan});
    assert.deepEqual(draft.current.problems,{});
    await run('approve',{revision_id:draft.current.id});
    mock.requests.length=0;
  };
  return {store,source,user,passages,run,approve,requests:mock.requests};
};
for(const type of ['technical','proposal']){
  test(type+' exact reuse needs a fresh approval but no new paid calls',async()=>{
    const {source,run,approve,requests}=init(type);
    await approve();
    source.revision='2';
    const state=await run('open');
    assert.equal(state.cost.estimated_pence,0);
    assert.equal(state.batches,0);
    assert.ok(state.cost.reused>2);
    await assert.rejects(run('export'));
    const draft=await run('assemble');
    assert.equal(draft.current.status,'draft');
    await assert.rejects(run('export'));
    await run('approve',{revision_id:draft.current.id});
    await run('export');assert.equal(requests.length,0);
  });
  test(type+' one new passage gets one translation and one review',async()=>{
    const {source,passages,run,approve,requests}=init(type);
    await approve();source.revision='2';
    passages.s0001='New description';
    const state=await run('open');
    assert.equal(state.cost.passages,1);
    await run('translate',{batch:0,plan:state.plan});
    await run('translate',{batch:0,plan:state.plan});
    assert.deepEqual(requests.map(r=>[r.kind,r.items.map(i=>i.english)]),[['translate',['New description']],['review',['New description']]]);
    assert.equal((await run('assemble')).current.sections.s0001,'Geänderte Beschreibung');
  });
}
test('only standard text for the same actor, account, language, glossary and kind can cross projects',async()=>{
  const {run,store,user,source,approve,requests}=init();
  await approve();
  const analysis=await run('estimate');
  assert.equal(analysis.repeat.estimated_pence,0);
  assert.ok(analysis.similar.standard>0);
  assert.ok(analysis.similar.passages>0);
  assert.equal(requests.length,0);
  source.projectId='other';source.id='another';
  let state=await run('open');
  assert.equal(state.cost.reused,state.cost.standard);
  assert.ok(state.cost.reused>0);
  await run('translate',{batch:0});
  assert.ok(requests[0].items.some(i=>i.english.includes('Fictional')));
  assert.ok(!requests[0].items.some(i=>i.english==='Technical Report'));
  source.id='next';user.id='different';
  assert.equal((await run('open')).cost.reused,0);
  user.id='owner';source.accountId='other';
  assert.equal((await run('open')).cost.reused,0);
  source.accountId='account';source.type='proposal';
  assert.equal((await run('open')).cost.reused,0);
  source.type='technical';
  assert.equal((await run('open',{locale:'de-AT'})).cost.reused,0);
  store.AdiTerminologyRevision.rows[0].revision='new';
  assert.equal((await run('open')).cost.reused,0);
});
test('draft wording, altered numbers and stale plans cannot slip into the export',async()=>{
  const {store,source,run,approve,requests,passages}=init();
  await approve();source.revision='next';
  const key=Object.keys(passages).find(k=>passages[k].includes('6.25'));
  store.AdiTranslationRevision.rows[0].sections[key]='12 m';
  const state=await run('open');assert.equal(state.cost.passages,1);
  passages.s0002='Edited';
  await assert.rejects(run('translate',{plan:state.plan,batch:0}),/changed/);
  await assert.rejects(run('assemble',{plan:state.plan}),/changed/);
  assert.equal(requests.length,0);
  store.AdiTranslationRevision.rows[0].status='draft';
  assert.equal((await run('open')).cost.reused,0);
});
test('cold long translation stops before the first paid call',async()=>{
  const {passages,requests,run}=init();
  for(let i=100;i<140;i++) passages['s'+String(i-87).padStart(4,'0')]='Descriptive paragraph '.repeat(50)+i;
  assert.ok((await run('open')).cost.estimated_pence>50);
  await assert.rejects(run('translate',{batch:0}),/50p/);assert.equal(requests.length,0);
});

const meta={identity:['snapshot','saved','time'],projectId:'project',documentType:'technical_report',runtimeEnvironment:'preview',stage:'narrative'};
function fixture(){
  const spend=memoryTable(),hold=memoryTable();
  hold.updateMany=async(q,patch)=>{
    const r=hold.rows.find(x=>x.id===q.id&&x.active===true);
    if(r)Object.assign(r,patch.$set);
    return {updated:r?1:0};
  };
  const base={asServiceRole:{entities:{DocumentApiSpend:spend,DocumentCostHold:hold}}};
  const paid=[],counts=[];
  const fetchImpl=async(url,opts)=>{
    const body=JSON.parse(opts.body);
    if(url.endsWith('input_tokens')){
      counts.push(body);return {ok:true,json:async()=>({input_tokens:12000})};
    }
    paid.push(body);
    return {ok:true,status:200,json:async()=>({id:'resp_'+paid.length,model:body.model,status:'completed',output_text:'{"text":"OK"}',
      usage:{input_tokens:12000,output_tokens:Math.min(body.max_output_tokens,2000),input_tokens_details:{cached_tokens:0}}})};
  };
  const run=(work,info=meta,options={})=>{
    const writer=premiumWriter('sk-test-only',{fetchImpl,...options});
    return observeDocumentSpend(base,writer,info,()=>work(writer));
  };
  return {run,spend,hold,paid,counts};
}
const ask=w=>w({prompt:'English evidence '.repeat(1600)});
test('narrative and commentary share a ceiling including in-process retries and maximum output tokens',async()=>{
  const {run,spend,paid,counts}=fixture();
  await run(ask);await run(ask,{...meta,stage:'product_commentary'});
  await assert.rejects(run(async w=>{await ask(w);await ask(w);await ask(w)}),/50p/);
  assert.ok(paid.length>=3);
  assert.equal(paid[0].model,'gpt-6.3-astra');
  assert.equal(paid[0].reasoning.effort,'high');
  assert.ok(counts.length>=paid.length);
  assert.ok(paid.at(-1).max_output_tokens<paid[0].max_output_tokens);
  assert.ok(estimateDocumentSpend(spend.rows).estimated_pence<=50);
  assert.ok(!JSON.stringify(spend.rows).includes('English evidence'));
});
test('missing count, usage, hold or storage acknowledgement stops further work',async()=>{
  const {run,paid,spend,hold}=fixture();
  await assert.rejects(run(ask,meta,{fetchImpl:async()=>({ok:false})}),/verified/);
  assert.equal(paid.length,0);await run(ask);
  spend.rows[0].calls[0].usage=null;
  await assert.rejects(run(ask),/incomplete/);assert.equal(paid.length,1);
  spend.rows.length=0;spend.create=async()=>null;
  await run(ask);
  assert.ok(hold.rows.some(r=>r.active));
  await assert.rejects(run(ask),/already open/);assert.equal(paid.length,2);
});
test('two simultaneous requests for the same document cannot each spend the allowance',async()=>{
  const {run,hold,paid}=fixture();
  const result=await Promise.allSettled([run(ask),run(ask)]);
  assert.ok(result.some(r=>r.status==='rejected'));
  assert.ok(paid.length<=1);assert.ok(hold.rows.every(r=>!r.active));
});
test('an earlier operation close to 50p blocks even a small new generation and another document remains independent',async()=>{
  const {run,spend,paid}=fixture();await run(ask);
  spend.rows[0].calls[0].usage.output_tokens=13500;
  await assert.rejects(run(ask),/50p/);
  assert.equal(paid.length,1);await run(ask,{...meta,identity:['snapshot','different','time']});assert.equal(paid.length,2);
});
test('holds carry no dealer data and have no client read or write access',()=>{
 const schema=JSON.parse(readFileSync('base44/entities/DocumentCostHold.jsonc'));
 assert.deepEqual(Object.keys(schema.properties),['document_key','active']);
 for(const key of ['create','read','update','delete']) assert.equal(schema.rls[key].user_condition.role,'__service_role_only__');
});

test('parallel parts of the same writer share the full cost of preceding calls',async()=>{
  const {run,spend,paid,hold}=fixture();
  const results=await run(w=>Promise.allSettled(Array.from({length:7},()=>ask(w))));
  assert.ok(results.some(r=>r.status==='rejected'));
  assert.ok(paid.length>1&&paid.length<7);
  assert.equal(hold.rows.length,1);
  assert.equal(hold.rows[0].active,false);
  assert.equal(spend.rows[0].calls.length,paid.length);
  assert.ok(estimateDocumentSpend(spend.rows).estimated_pence<=50);
});

test('only exact approved print labels can transfer, never similar figures or free text', async()=>{
  const {approvedPassages}=await import('../base44/shared/international/documentTranslation/reuse.js');
  const row={id:'record',document_id:'report',account_id:'account',master_locale:'en-GB',document_type:'technical',
    project_id:'original',actor_id:'owner',locale:'da',glossary_revision:'one',status:'approved',approved_at:'today',
    master_revision:'accepted',source_revision:'1',master_sections:{a:'Row 1 - Seat 2',b:'Row 1 - Seat 2 for client',c:'RP22 Parameter 3',d:'Seat 3'},
    sections:{a:'Række 1 - Plads 2',b:'Række 1 - Plads 2 til kunde',c:'RP22-parameter 3',d:'Plads 4'}};
  const items=['Row 1 - Seat 2','Row 2 - Seat 2','Row 1 - Seat 2 for client','RP22 Parameter 3','Seat 3'].map((english,id)=>({id,english}));
  const matches=await approvedPassages({store:{AdiTranslationRevision:{filter:async()=>[row]}},master:{accountId:'account',type:'technical',projectId:'new'},
    locale:'da',revision:'one',terms:{},identities:[],user:{id:'owner'},items,referenceOnly:true});
  assert.deepEqual(matches,{0:'Række 1 - Plads 2',3:'RP22-parameter 3'});
});

test('a short final pair can be included without losing wording or changing narrative order',async()=>{
  const {compactBatches}=await import('../base44/shared/international/documentTranslation/reuse.js');
  const {planBatches}=await import('../base44/shared/international/documentTranslation/service.js');
  const pack=items=>planBatches(Object.fromEntries(items.map(({id,english})=>[id,english])),[]);
  const items=Array.from({length:75},(_,i)=>({id:'s'+i,english:i<34?'A paragraph '+String(i).padStart(2,'0')+'a'.repeat(105)+'.':'Table caption '+i}));
  const before=pack(items);
  assert.deepEqual(before.map(b=>b.length),[33,40,2]);
  const after=compactBatches(before,pack);
  assert.equal(after.length,2);
  assert.ok(after.every(batch=>batch.length<=40 && batch.reduce((n,i)=>n+i.english.length,0)<=4000));
  assert.deepEqual(after.flat().filter(i=>i.english.endsWith('.')),items.slice(0,34));
  assert.deepEqual(new Map(after.flat().map(i=>[i.id,i.english])),new Map(items.map(i=>[i.id,i.english])));
});
