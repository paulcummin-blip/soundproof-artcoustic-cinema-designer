import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {locale,clean,resolve,preferences} from '../base44/shared/international/policy.js';
import {saveTranslationDraft,readTranslation,recordTerminology} from '../base44/shared/international/archive.js';
import {buildProposalEvidence} from '../base44/shared/proposalEvidence/proposalEvidenceBuilder.js';
import {EVIDENCE_AT,option} from './fixtures/proposalEvidenceFixtures.mjs';
import {buildDesignIntentWriterInput} from '../base44/shared/reportDesignIntent/buildDesignIntentWriterInput.js';
import {buildWriterInput} from '../base44/shared/proposalWriter/writerInputBuilder.js';
import {buildWriterPrompt} from '../base44/shared/proposalWriter/writerPromptBuilder.js';
function table(...rows){
 return {rows,create:async row=>{rows.unshift(structuredClone(row));return row;},
 filter:async (q,sort,n)=>rows.filter(r=>Object.keys(q).every(k=>q[k]===r[k])).slice(0,n)};
}
function setup(){
 const entities={Account:table({id:'d',account_type:'distributor'},{id:'a',parent_account_id:'d'}),Project:table({id:'p',account_id:'a',name:'Cinema'}),
  AdiLocalePreference:table(),AdiTerminologyRevision:table(),AdiTranslationRevision:table()};
 const access={allowed:true,capabilities:{soundProof:true},account:{id:'a'}};
 const call=opts=>preferences({entities,access,userId:'u',projectId:'p',action:'read',...opts});
 return {entities,access,call};
}
test('British English and metric fallback',()=>assert.deepEqual(Object.values(resolve({}).effective),[...Array(5).fill('en-GB'),'metric']));
test('language, script and region codes are runtime data',()=>{
 for(const id of ['de-DE','fr-CA','es-419','zh-Hant-TW','ar-AE','ja-JP','yue-HK','sr-Latn-RS','pt-BR'])assert.equal(locale(id),id);
 assert.equal(locale('fr-ch'),'fr-CH');
 for(const id of ['zz','de-','en-US<script>','und',null])assert.throws(()=>locale(id));
});
test('project overrides cannot change workspace, measurement, pricing or master',()=>{
 for(const k of ['workspace','units','territory','master','account_id'])assert.throws(()=>clean({[k]:'fr'},'project'));
});
test('distributor > account > user > project with independent document preferences and reset',async()=>{
 const {call,access,entities}=setup();
 const save=(scope,settings,extra)=>call({action:'save',scope,settings,...extra});
 await save('account',{workspace:'de-DE',technical:'de-DE',proposal:'de-DE',speaker:'de-DE'},{access:{...access,account:{id:'d'},isAccountAdmin:true}});
 await save('account',{technical:'fr-CH'},{access:{...access,isAccountAdmin:true}});
 await save('user',{proposal:'es-ES',workspace:'ar-AE'});
 await save('project',{proposal:'ja-JP'});
 const r=await call();
 assert.deepEqual(r.effective,{workspace:'ar-AE',technical:'fr-CH',proposal:'ja-JP',speaker:'de-DE',region:'en-GB',units:'metric'});
 assert.equal((await call({userId:'someone',projectId:null})).effective.proposal,'de-DE');
 assert.equal((await save('project',{})).effective.proposal,'es-ES');
 assert.equal(entities.Project.rows[0].name,'Cinema');
});
test('no cross-account or unauthorised preference writes',async()=>{
 const {call,access,entities}=setup();
 for(const opts of [{scope:'account'},{scope:'distributor'},{projectId:'other',scope:'project'},{scope:'project',access:{...access,account:{id:'d'}}},{scope:'user',access:{allowed:false}}])
  await assert.rejects(call({action:'save',settings:{proposal:'fr'},...opts}));
 assert.equal(entities.AdiLocalePreference.rows.length,0);
});
test('master administrator without a dealer account can save personal preferences',async()=>{
 const {call,access}=setup();
 const r=await call({action:'save',scope:'user',access:{...access,isMasterAdmin:true,account:null},settings:{proposal:'fr'}});
 assert.equal(r.effective.proposal,'fr');
});
for(const name of ['AdiLocalePreference','AdiTranslationRevision','AdiTerminologyRevision'])test(name+' direct access restricted',()=>{
 const schema=JSON.parse(readFileSync('base44/entities/'+name+'.jsonc'));
 for(const op of ['read','create','update','delete'])assert.equal(schema.rls[op].user_condition.role,'__service_role_only__');
});
const master={id:'doc',projectId:'p',accountId:'a',type:'technical',locale:'en-GB',revision:'1',accepted:true,sections:{a:'Hello',b:''}};
test('draft and glossary history preserve English, isolate revisions, and flag terminology changes',async()=>{
 const {entities:e,access}=setup();
 const admin={...access,isMasterAdmin:true,user:{id:'admin'}};
 await assert.rejects(recordTerminology(e,access,'fr',{seats:'places'}));
 await recordTerminology(e,admin,'fr',{seats:'places'});
 await saveTranslationDraft(e,master,'fr',{a:'Bonjour',b:''},'u');
 await saveTranslationDraft(e,master,'fr',{a:'Bienvenue',b:''},'u');
 assert.equal(e.AdiTranslationRevision.rows.length,2);
 assert.equal((await readTranslation(e,master,'fr')).terminologyChanged,false);
 await recordTerminology(e,admin,'fr',{seats:'sièges'});
 assert.equal((await readTranslation(e,master,'fr')).terminologyChanged,true);
 for(const diff of [{revision:'2'},{projectId:'other'},{accountId:'b'},{type:'proposal'}])assert.equal(await readTranslation(e,{...master,...diff},'fr'),null);
 assert.equal(master.sections.a,'Hello');
});
test('never translate an unaccepted master, replace English or omit sections',async()=>{
 const {entities:e}=setup();
 for(const [m,l,s] of [[master,'en-GB',master.sections],[{...master,accepted:false},'it',master.sections],[master,'it',{a:'ciao'}]])
  await assert.rejects(saveTranslationDraft(e,m,l,s,'u'));
});
for(const build of [buildWriterInput,buildDesignIntentWriterInput]) test(build.name+' requires en-GB',()=>{
 const pack=buildProposalEvidence({versions:[option('a')],generatedAt:EVIDENCE_AT});
 assert.match(JSON.stringify(buildWriterPrompt({input:build({pack})})),/original in British English \(en-GB\)/);
});
test('only a master admin can register a shared regional option without a build',async()=>{
 const {call,access}=setup();
 const action={action:'register',settings:{tag:'fr-LU'}};
 await assert.rejects(call(action));
 await call({...action,access:{...access,isMasterAdmin:true}});
 const next=await call({userId:'other'});
 assert.deepEqual(next.catalogue,['fr-LU']);
 assert.equal(next.effective.proposal,'en-GB');
});
