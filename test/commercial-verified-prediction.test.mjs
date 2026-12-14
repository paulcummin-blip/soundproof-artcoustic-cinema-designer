import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ownerPublicationReadback } from '../src/components/engineering/currentEngineeringPublication.js';
import { loadCacheRecord } from '../base44/shared/publishedEngineeringRead.js';
import { loadReportCalculationFingerprints } from '../base44/shared/cacheRetentionAuthority.js';

const scope={projectId:'p',versionId:'v',engineeringFingerprint:'e',bassFingerprint:'b',inputsFingerprint:'i'};
function stored(){
  return {
    version:{id:'v',published_fingerprint:'e',published_at:'now',revision:'rev'},
    cache:{project_id:'p',version_id:'v',current_fingerprint:'b'},
    publication:{engineering_fingerprint:'e',published_at:'now',
      provenance:{bass_fingerprint:'b',engineering_inputs_fingerprint:'i'},
      report_snapshot:{report_project:{project_id:'p',version_id:'v'}},
      bass_evidence:{fingerprint:'b',jobResultFingerprint:'b',authorityContract:{job:{resultFingerprint:'b'}},graphPayload:{postEqRspCurve:[1]}}},
    editing_settled:null,acknowledgement:{durably_published:true,complete:true,fingerprint_matches:true}
  };
}
test('only exact verified owner readback can replace the redundant current publication read',()=>{
  assert.equal(ownerPublicationReadback(stored(),scope).status,'published');
  for(const field of Object.keys(scope)) assert.equal(ownerPublicationReadback(stored(),{...scope,[field]:'other'}),null);
  for(const field of ['editing_settled','version.id','version.published_at','version.published_fingerprint','version.revision',
    'cache.current_fingerprint','cache.project_id','cache.version_id','acknowledgement.complete','acknowledgement.fingerprint_matches',
    'acknowledgement.durably_published','publication.published_at','publication.engineering_fingerprint',
    'publication.report_snapshot.report_project.project_id','publication.report_snapshot.report_project.version_id',
    'publication.bass_evidence.jobResultFingerprint','publication.bass_evidence.authorityContract.job.resultFingerprint',
    'publication.bass_evidence.graphPayload.postEqRspCurve','publication.provenance.bass_fingerprint']){
    const row=stored(), parts=field.split('.'), key=parts.pop();
    parts.reduce((v,k)=>v[k],row)[key]=false;
    assert.equal(ownerPublicationReadback(row,scope),null,field);
  }
});
test('readback stays scoped to this navigation and owner, explicit and forced reads still hit storage',async()=>{
  let context={identity:'a'}, shared=false,calls=0;
  const source=fs.readFileSync(new URL('../src/components/engineering/versionedEngineeringAuthority.js',import.meta.url),'utf8')
    .replace(/^import[\s\S]*?;\n/gm,'').replace(/export /g,'');
  const api=new Function('base44','invalidateProjectVersionRead','invalidateProjectAnalysisCacheRead','getSharedReadContext','isSharedProject',
    source+';return {fetchDurablePublication,refreshEngineeringPublicationReaders};')(
    {functions:{invoke:async()=>{calls++;return {data:{status:'not_calculated'}};}}},()=>{},()=>{},()=>context,()=>shared);
  const read=(args)=>api.fetchDurablePublication('p','v',args);
  await read();
  const handoff={context,result:ownerPublicationReadback(stored(),scope)};
  api.refreshEngineeringPublicationReaders('p','v',handoff);
  assert.equal((await read()).publication.engineering_fingerprint,'e');
  assert.equal(calls,1);
  await read({engineeringFingerprint:'e'});await read({force:true});assert.equal(calls,3);
  shared=true;api.refreshEngineeringPublicationReaders('p','v',handoff);await read();assert.equal(calls,4);
  shared=false;context={identity:'b'};api.refreshEngineeringPublicationReaders('p','v',handoff);
  assert.equal((await read()).publication,null);assert.equal(calls,5);
});
test('publication reads use real SDK offsets and preserve the report retention set',async()=>{
  const fields=['id','completed_by_fingerprint','engineering_publications'];
  const service={entities:{ProjectAnalysisCache:{filter:async(...args)=>{
    assert.deepEqual(args,[{project_id:'p',version_id:'v'},'-updated_date',1,0,fields]);return [{id:'ok'}];}},
    ReportSnapshot:{filter:async(...args)=>{assert.deepEqual(args.slice(1),['-generated_at',50,0,['source_fingerprints']]);
      return [{source_fingerprints:{calculationFingerprint:'f'}}];}}}};
  assert.equal((await loadCacheRecord(service,'p','v',fields)).id,'ok');
  assert.deepEqual(await loadReportCalculationFingerprints(service,'p','v'),['f']);
});

import { canDisplayVerifiedTuning } from '../src/components/room/bass/bda/hasCurrentBassResult.js';
test('early values require the verified current run and exact matching design',()=>{
  const a={authoritative:true,currentFingerprint:'b',contract:{job:{resultFingerprint:'b'}}};
  const receipt={projectId:'p',versionId:'v',runId:'r',status:'verified',resultFingerprint:'b'};
  const display=(patch={},authority=a)=>canDisplayVerifiedTuning(authority,'b',{...receipt,...patch},'p','v','r');
  assert.ok(display());
  for(const field of Object.keys(receipt)) assert.equal(display({[field]:'other'}),false,field);
  for(const patch of [{authoritative:false},{currentFingerprint:'old'},{contract:null}])assert.equal(display({},{...a,...patch}),false);
  assert.equal(display({operation:'restore'}),false);
});

import buildState from '../src/components/roomdesigner/utils/buildEngineeringPublicationDesignState.js';
import {matchesSelectionInputs} from '../base44/shared/publicationSelectionIdentity.js';
import {automaticSearchSuperseded} from '../src/components/room/bass/optimiseWorkflow/automaticElectronicOptimisation.js';
test('display model and saved product ID freeze identical speakers with strict positions',()=>{
  const source=['FL','FC','FR'].map((role,i)=>({role,id:role+'-1',model:'EVOLVE 3-1',position:{x:i,y:0.051,z:1.4215}}));
  const speakers=buildState({appState:{},placedSpeakers:source}).placedSpeakers;
  const project={id:'p'},version={id:'v',project_id:'p',version_name:'Original Design',
    design_state:{selected_speakers:source.map(s=>({...s,model:'evolve-3-1'}))}};
  const matches=selected_speakers=>matchesSelectionInputs(project, version, {report_snapshot:{
    report_project:{project_id:'p',version_id:'v',version_name:version.version_name,selected_speakers}}});
  assert.equal(matches(source),false);
  assert.equal(matches(speakers),true);
  for(const patch of [{model:'evolve-4-2'},{role:'SL'},{position:{x:1,y:0.051,z:1.4215}}]) {
    assert.equal(matches([{...speakers[0],...patch},...speakers.slice(1)]),false);
  }
});
test('only an identified replacement supersedes a pending automatic search',()=>{
  const search={projectId:'p',versionId:'v',key:'a',base:'d',target:'L2'};
  const changed=diff=>automaticSearchSuperseded(search,{scopeId:'p',versionId:'v',baseDesignFingerprint:'d',cacheKey:'a',targetKey:'L2',...diff});
  assert.ok(changed({cacheKey:'b',baseDesignFingerprint:'d2'}));
  assert.ok(changed({cacheKey:'b',targetKey:'L3'}));
  for(const diff of [{},{openPanel:'speakers'},{cacheKey:'b',baseDesignFingerprint:null},
    {cacheKey:'b',targetKey:'L3',versionId:'other'},{cacheKey:'b',scopeId:'other',baseDesignFingerprint:'new'},
    {cacheKey:null,targetKey:'L3'},{cacheKey:'b'}]) assert.equal(changed(diff),false);
});
import {recentComparisons} from '../src/components/room/bass/adiPredictive/alternativeResultCache.js';
test('return to a model reuses only an exact, scoped, bounded foreground choice',()=>{
  const pool=recentComparisons();
  const remember=k=>pool.remember(k,'L2','fp'+k,{job:{resultFingerprint:'fp'+k},fingerprints:{baseDesign:k}});
  remember('a');remember('b');
  assert.ok(pool.find('a','L2','fpa'));
  assert.equal(pool.find('a','L3','fpa'),null);
  assert.equal(pool.find('a','L2','fpb'),null);
  assert.equal(recentComparisons().find('a','L2','fpa'),null);
  remember('c');
  assert.equal(pool.find('a','L2','fpa'),null);
  assert.ok(pool.find('b','L2','fpb'));
  const entry=pool.find('c','L2','fpc');
  entry.job.resultFingerprint='newer';
  assert.equal(pool.find('c','L2','fpc'),null);
});

import {selectedPreparedProduct} from '../src/components/room/bass/adiPredictive/alternativeResultCache.js';
import {retainedForegroundAttempt} from '../src/components/room/bass/automaticBassInitiation.js';
test('persist only an explicitly selected prepared product in this editable version',()=>{
  const valid=[{project:'p',version:'v',key:'a'},'p','v','a','a',true];
  assert.ok(selectedPreparedProduct(...valid));
  [null,'other','other','b','b',false].forEach((x,i)=>{
    const args=[...valid];args[i]=x;
    assert.equal(selectedPreparedProduct(...args),false);
  });
});
test('B interrupted by cached A can dispatch on return, never loop on B',()=>{
  const b='L2|b';
  const retain=(target,base,ready,changed)=>retainedForegroundAttempt(b,target,base,ready,changed);
  assert.equal(retain('L2','a',true,true),null);
  assert.equal(retain('L3','b',true,false),null);
  for (const args of [['L2','b',true,true],['L2',null,true,true],['L2','a',false,true],['L2','a',true,false]]) {
    assert.equal(retain(...args),b);
  }
});
