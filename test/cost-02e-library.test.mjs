import test from 'node:test';
import assert from 'node:assert/strict';
import {world,memoryTable,scriptedWriter} from './fixtures/translationFixtures.mjs';
import {documentTranslation} from '../base44/shared/international/documentTranslation/service.js';
import {libraryPlan} from '../base44/shared/international/documentTranslation/languageLibrary.js';

function scenario({usage=true,wrong=false,issues}={}){
  const {store,admin}=world();
  store.AdiLanguageBatch=memoryTable();
  const hold=store.DocumentCostHold=memoryTable();
  hold.updateMany=async(q,patch)=>{
    const r=hold.rows.find(x=>x.id===q.id&&x.active===true);
    if(r)Object.assign(r,patch.$set);
    return {updated:r?1:0};
  };
  const shared=scriptedWriter({issues,translations:i=>({'Technical Report':'Teknisk rapport','About Sound Proof':'Om Sound Proof','Client Proposal':'Kundeforslag'})[i.english]});
  const priv=scriptedWriter({translations:i=>i.english.replace('Prepared for','Til').replace('Output 114',wrong?'Niveau 119':'Niveau 114')});
  function languageWriter(){
    const inner=shared.make();
    const w=async req=>{try{return await inner(req)}finally{w.calls.push({requested_model:'gpt-6.3-astra',returned_model:'gpt-6.3-astra',
      explicit_no_breakpoints:true,usage:usage?{input_tokens:200,output_tokens:120,cached_input_tokens:0}:null})}};
    w.calls=[];w.identity={model:'gpt-6.3-astra'};return w;
  }
  function dealer(id,type='technical'){
    const source={id:'doc-'+id,type,revision:'v1',accountId:'account-'+id,projectId:'project-'+id,identities:['Alpha '+id],narrative:[]};
    const passages={s0001:type==='technical'?'Technical Report':'Client Proposal',s0002:'About Sound Proof',s0003:'Prepared for Alpha '+id,s0004:'Output 114 dBC'};
    const run=(action,extra={},management=false)=>documentTranslation({source,user:{id:'user-'+id},store,access:management?admin:{account:{id:source.accountId},allowed:true},writer:priv.make,languageWriter,body:{locale:'da',passages,action,...extra}});
    const prepare=async()=>{const {plan}=await run('open');return run('prepare_language',{plan})};
    const finish=async()=>{
      const {pending,plan}=await run('open');
      for(const batch of pending)await run('translate',{batch,plan});
      return (await run('assemble',{plan})).current;
    };
    return {run,prepare,finish,passages};
  }
  return {store,shared,priv,dealer,a:dealer('A'),b:dealer('B')};
}

test('Two installers, one Danish setup, automatic PDF readiness and separate project content',async()=>{
  const {a,b,store,shared,priv}=scenario();
  const first=(await a.run('open')).cost;
  assert.equal(first.library.passages,2);
  assert.equal(first.limit_pence,50);
  assert.equal(first.passages,2);
  assert.equal(shared.requests.length,0);
  await a.prepare();
  assert.equal(shared.requests.length,2);
  assert.ok(store.AdiLanguageBatch.rows[0].pence>0);
  const current=await a.finish();
  assert.equal(current.automatic,true);
  const second=(await b.run('open')).cost;
  assert.equal(second.library.passages,0);
  assert.equal(second.library.reused,2);
  assert.equal(second.estimated_pence,first.estimated_pence);
  await b.prepare();await b.finish();
  assert.equal(shared.requests.length,2);
  assert.equal(priv.requests.length,4);
  assert.doesNotMatch(JSON.stringify([store.AdiLanguageBatch.rows,shared.requests]),/Alpha |114 dBC|project-A|account-A|user-A/);
  assert.equal((await b.run('export')).sections.s0003,'Til Alpha B');
  assert.equal((await a.run('export')).sections.s0003,'Til Alpha A');
  await assert.rejects(b.run('library'));
  assert.equal(store.DocumentCostHold.rows.some(h=>h.active),false);
});
test('A shared correction blocks a stale export, retains previous revisions and can be withdrawn',async()=>{
  const {a,b}=scenario();
  await a.prepare();const old=await b.finish();
  const read=()=>a.run('library',{},true);
  const {entries,revision}=await read();
  const entry=entries.find(e=>e.english==='Technical Report');
  const edit={glossary:revision,key:entry.key,version:entry.version,text:'Teknisk dokument'};
  await assert.rejects(a.run('amend_library',edit));
  await assert.rejects(a.run('amend_library',{...edit,text:'test@example.org'},true));
  await assert.rejects(a.run('amend_library',{...edit,text:'Teknisk rapport fra Alpha A'},true));
  await a.run('amend_library',edit,true);
  await assert.rejects(a.run('amend_library',edit,true));
  await assert.rejects(b.run('export'));
  assert.equal((await b.run('open')).library_changed,true);
  await b.run('refresh_library',{revision_id:old.id});
  assert.equal((await b.run('export')).sections.s0001,edit.text);
  assert.equal((await b.run('revision',{revision_id:old.id})).sections.s0001,'Teknisk rapport');
  const version=(await read()).entries.find(e=>e.key===entry.key).version;
  await a.run('amend_library',{...edit,version,withdraw:true},true);
  await assert.rejects(b.run('export'));
});
test('Two overlapping requests pay for a passage at most once',async()=>{
  const {a,b,shared,store}=scenario();
  await Promise.allSettled([a.prepare(),b.prepare()]);
  if(!shared.requests.length)await a.prepare();
  assert.equal(shared.requests.length,2);
  assert.equal(store.AdiLanguageBatch.rows.length,1);
  assert.equal((await b.run('open')).cost.library.passages,0);
});
test('Missing provider usage never produces shared wording or a blind retry',async()=>{
  const {a,shared,store}=scenario({usage:false});
  await assert.rejects(a.prepare());
  await assert.rejects(a.prepare());
  assert.equal(shared.requests.length,2);
  assert.deepEqual(store.AdiLanguageBatch.rows[0].entries,{});
});
test('Changed engineering values prevent automatic approval and export',async()=>{
  const {a}=scenario({wrong:true});
  await a.prepare();assert.equal((await a.finish()).automatic,false);
  await assert.rejects(a.run('export'));
});
test('Only identical, safe common captions cross document types and no private layout or performance facts do',async()=>{
  const {a,dealer,store}=scenario();
  await a.prepare();
  const p=dealer('B','proposal');
  const estimate=(await p.run('open')).cost;
  assert.equal(estimate.library.passages,1);assert.equal(estimate.library.reused,1);
  assert.equal((await a.run('open',{locale:'fr'})).cost.library.reused,0);
  const items=['Row 2 - customer','ASDR · Weight 10 · Contribution 4 points','Output 114 dBC','£12,000','Technical Report for Jane','[[1]]Alpha A[[/1]]','About Sound Proof'].map((english,id)=>({id,english}));
  const check=await libraryPlan({store,type:'technical',locale:'da',revision:'different',terms:{},items});
  assert.equal(check.missing.length,1);assert.equal(check.missing[0].english,'About Sound Proof');
});
test('Editorial faults stay out of circulation',async()=>{
  const {a,store}=scenario({issues:items=>items.map(i=>({id:i.id,problem:'Incorrect meaning'}))});
  await assert.rejects(a.prepare());
  assert.deepEqual(store.AdiLanguageBatch.rows[0].entries,{});
});

test('Setup above 50p is separate, private work above 50p stops before any charge',async()=>{
  const {STANDARD_ENGLISH}=await import('../base44/shared/international/documentTranslation/standardEnglish.js');
  const {a,shared,priv}=scenario();
  const pack=arr=>Object.fromEntries(arr.map((s,i)=>['s'+String(i+1).padStart(4,'0'),s]));
  const large=pack([...STANDARD_ENGLISH]);
  const quote=await a.run('open',{passages:large},true);
  assert.ok(quote.cost.library.estimated_pence>50);
  assert.ok(quote.cost.estimated_pence<50);
  assert.equal(quote.cost.limit_pence,50);
  const privateOnly=pack(['Technical Report',...Array.from({length:15},(_,n)=>('Private brief for this project '+n+'. ').repeat(70))]);
  const blocked=await a.run('open',{passages:privateOnly});
  assert.ok(blocked.cost.estimated_pence>50);
  const payload={passages:privateOnly,plan:blocked.plan};
  await assert.rejects(a.run('prepare_language',payload),/50p/);
  await assert.rejects(a.run('translate',{...payload,batch:0}));
  assert.equal(shared.requests.length+priv.requests.length,0);
});
test('Only the requested wording is prepared, and a dealer edit cannot replace a shared label',async()=>{
  const {a,b,shared}=scenario();
  await a.prepare();
  assert.deepEqual(shared.requests[0].items.map(i=>i.english),['Technical Report','About Sound Proof']);
  const original=await a.finish();
  await a.run('edit',{revision_id:original.id,changes:{s0001:'Teknisk dokument'}});
  assert.equal((await a.run('export')).sections.s0001,'Teknisk dokument');
  assert.equal((await b.finish()).sections.s0001,'Teknisk rapport');
  assert.equal(shared.requests.length,2);
});
