import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {computeP10RspNormalisedSpread as score} from '../src/components/utils/rp22/p10RspNormalisation.js';

async function handler(name) {
  const out=await build({entryPoints:['base44/functions/'+name+'/entry.ts'],bundle:true,write:false,platform:'node',format:'esm',
    plugins:[{name:'disposable',setup(b){
      b.onResolve({filter:/^(npm:|base44:runtime)/},a=>({path:a.path,namespace:'mock'}));
      b.onLoad({filter:/.*/,namespace:'mock'},()=>({contents:'export const secrets={}; export const createClientFromRequest=req=>req.client;'}));
    }}]});
  return (await import('data:text/javascript;base64,'+Buffer.from(out.outputFiles[0].contents).toString('base64'))).default;
}
const create=await handler('createProfessionalProject'), migrate=await handler('migrateProjectVersions');
function fixture(account=[],role='admin'){
  const user={id:'u',role,account_id:'qa',dealer_account_id:'dealer'};
  const db={User:[user],Account:account,Project:[],ProjectVersion:[],AccountUserAudit:[]};
  let i=0;
  const entities=Object.fromEntries(Object.entries(db).map(([key,rows])=>{
    const matches=q=>r=>Object.entries(q).every(([k,v])=>v===null?r[k]==null:r[k]===v);
    return [key,{
      async filter(q){return structuredClone(rows.filter(matches(q)))},
      async create(data){const row={...structuredClone(data),id:String(++i)};rows.push(row);return structuredClone(row)},
      async update(id,patch){return Object.assign(rows.find(r=>r.id===id),patch)},
      async updateMany(q,op){const found=rows.filter(matches(q));found.forEach(r=>Object.assign(r,op.$set));return {updated:found.length}}
    }];
  }));
  const client={auth:{me:async()=>user},entities,asServiceRole:{entities}};
  const invoke=(fn,data,env='dev')=>fn({client,headers:new Headers({'X-Data-Env':env}),json:async()=>data});
  return {db,client,invoke};
}
test('admin test data without an account row stays internal and scoped',async()=>{
  const {db,invoke}=fixture();
  const r=await invoke(create,{name:'QA',account_id:'foreign'});
  assert.equal(r.status,201,JSON.stringify(await r.json()));
  assert.equal(db.Project[0].account_id,'qa');assert.equal(db.Project[0].dealer_account_id,null);
  assert.equal(db.Project[0].commercial_tier,'INTERNAL');assert.equal(db.AccountUserAudit.length,0);
});
for(const [env,account,code] of [['prod',[],403],['dev',[{id:'qa',dealer_group:'RICHER_SOUNDS'}],423]]){
  test('preserve refusal '+code,async()=>{
    const {db,invoke}=fixture(account);assert.equal((await invoke(create,{},env)).status,code);assert.equal(db.Project.length,0);
  });
}
test('a dealer cannot claim test administrator access',async()=>{
  const {db,invoke}=fixture([],'user');assert.equal((await invoke(create,{role:'admin'})).status,403);assert.equal(db.Project.length,0);
});
test('concurrent first opens, ambiguous insert and duplicate protection',async()=>{
  for(const mode of ['normal','delayed','lost']){
    const {db,client,invoke}=fixture();db.Project.push({id:'p',account_id:'qa'});
    const table=client.entities.ProjectVersion, insert=table.create;
    table.create=async data=>{const row=await insert(data);if(mode==='lost')throw Error('response lost');
      if(mode==='delayed')await new Promise(r=>setTimeout(r,40));return row};
    const open=()=>invoke(migrate,{project_id:'p'});
    const replies=await Promise.all([open(),open(),open()]);
    const again=await open();assert.equal(again.status,200);assert.equal(db.ProjectVersion.length,1);
    const id=db.ProjectVersion[0].id;assert.equal(db.Project[0].active_version_id,id);
    assert.equal(replies.filter(r=>r.status===200).length,mode==='lost'?2:3);
    for(const r of replies)if(r.ok)assert.equal((await r.json()).version_id,id);
    assert.ok(!('initial_version_claim' in db.ProjectVersion[0].design_state));
  }
});
test('never select arbitrarily between two legacy originals',async()=>{
  const {db,invoke}=fixture();db.Project.push({id:'p'});
  for(const id of ['a','b'])db.ProjectVersion.push({id,project_id:'p',version_number:1});
  assert.equal((await invoke(migrate,{project_id:'p'})).status,500);
  assert.equal(db.ProjectVersion.length,2);assert.ok(!db.Project[0].active_version_id);
});
test('middle channels count once even with both spellings',()=>{
  const v={value:1}, a={TFL:v,TFR:v,TL:v,TR:v,TRL:v,TRR:v};
  assert.equal(score(a,{...a,TML:v,TMR:v}).rolesUsed.length,6);
  assert.equal(score({...a,TL:{value:10}},a).level,1);
});

