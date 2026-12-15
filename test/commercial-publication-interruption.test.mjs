import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { buildFrozenReportProject, buildAtomicParameterIndex } from '../base44/shared/engineeringPublicationContract.js';

// Run the branch handler with in-memory entity and identity adapters only.
// Contract, retention, compatibility, evidence and acknowledgement are real.
async function handler(name){
const {outputFiles} = await build({
  entryPoints: ['base44/functions/'+name+'/entry.ts'], bundle: true, write: false,
  platform:'node', format:'esm', logLevel:'silent', plugins:[{
    name:'local-adapters',
    setup(b) {
      b.onResolve({filter:/^npm:@base44\/sdk@/}, () => ({path:'sdk',namespace:'mock'}));
      b.onResolve({filter:/accountAccessAuthority\.js$/}, () => ({path:'account',namespace:'mock'}));
      b.onLoad({filter:/.*/,namespace:'mock'}, ({path})=>({contents:path==='sdk'
        ? 'export function createClientFromRequest(req){return req.adapter}'
        : 'export const resolveAccountAccess=async()=>({user:{account_id:"owner"}}); export const assertCapability=()=>{};'}));
    }
  }]
});
const {default:operation} = await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'));
return operation;
}
const publish=await handler('publishEngineering'),read=await handler('readPublishedEngineering');
import { deliverPublication } from '../src/components/engineering/deliverPublication.js';
const copy = x => JSON.parse(JSON.stringify(x));
function state() {
  return { name:'Contract fixture', versionName:'Original Design', roomDims:{widthM:3.88,lengthM:4.64,heightM:2.8},
    screen:{visibleWidthInches:67.36,aspectRatio:'16:9',manualMode:false,heightFromFloorM:0.5,mountMode:'baffle'},
    screenFrontPlaneM:0.1, dolbyLayout:'5.1', seatingRows:1,seatsPerRowByRow:[],
    seatingPositions:[1,2,3].map(i=>({id:'seat-r1-c'+i,rowNumber:1,x:i,y:3.6,z:1.2,priority:'primary'})),
    placedSpeakers:[['FC','multi-lcr'],['SL','sl-evolve-1-1'],['SR','sl-evolve-1-1']].map(([role,model],i)=>({id:role,role,model,position:{x:i,y:1,z:1.2}})),
    subwooferInstances:[{id:'sub',model:'sub2-12',enabled:true,position:{x:3.7,y:1.58},bottomHeightM:0.05}],
    acousticTreatmentEnabled:true,selectedAbfuserQty:6 };
}
function publication() {
  const d=state(), report=buildFrozenReportProject(d,{projectId:'project',versionId:'version'});
  const seatRows=d.seatingPositions.map((s,i)=>({seatId:s.id,row:1,column:i+1,priority:'primary',status:'scored',value:5,level:'L3',valueFormatted:'5 dB'}));
  const p={publication_contract_version:2,engineering_fingerprint:'eng:fixture',published_at:'2026-10-08T12:00:00Z',
    engine_version:'fixture',rp22_version:'fixture',algorithm_version:'fixture',provenance:{bass_fingerprint:'bass:fixture'},
    report_snapshot:{report_project:report.reportProject,seatingPositions:d.seatingPositions,placedSpeakers:d.placedSpeakers,priceData:{},analysisResult:{assessed:true}},
    engineering_summary:{parameterAuthority:{},roomResultsByParameter:{},viewing:{available:true},project:{seatIds:d.seatingPositions.map(s=>s.id),reportCounts:{seatResultsByParameter:{p10:copy(seatRows),p20:copy(seatRows)}}}}};
  for(let id=1;id<=21;id++) { p.engineering_summary.parameterAuthority['p'+id]={state:'scored',scope:'room',level:'L3'};
    p.engineering_summary.roomResultsByParameter[id]={state:'scored',status:'scored',value:5,formatted:'5 dB',level:'L3'}; }
  p.parameter_index=buildAtomicParameterIndex(p); return p;
}

function setup() {
  const body={...publication(),project_id:'project',version_id:'version'};
  body.engineering_summary.designRating={rating:{level:'L3'}};
  body.engineering_summary.seatPriorityFingerprint='seats';
  const key=body.engineering_fingerprint;
  const db={
    version:{id:'version',project_id:'project',version_name:'Original Design',account_id:'owner',updated_date:'v0',design_state:{seating_positions:copy(body.report_snapshot.seatingPositions),subwooferInstances:copy(body.report_snapshot.report_project.subwooferInstances)},published_fingerprint:'prior'},
    cache:{id:'cache',project_id:'project',version_id:'version',account_id:'owner',updated_date:'c0',current_fingerprint:'bass:fixture',
      engineering_publications:{prior:{engineering_fingerprint:'prior',published_at:'2026-01-01'}},completed_by_fingerprint:{
        'bass:fixture':{job:{resultFingerprint:'bass:fixture'},graphPayload:{postEqRspCurve:[{frequency:50,spl:95}],correctionCurve:[]}},
      }},
    writes:[],reads:[],fault:null
  };
  const serviceError=()=>Object.assign(new Error('Injected failure'),{status:500});
  function entity(kind) {
    const write=async patch=>{
      db.writes.push(kind);
      if(db.fault===kind+'-before')throw serviceError();
      Object.assign(db[kind],copy(patch),{updated_date:kind+db.writes.length});
      if(db.fault===kind+'-after')throw serviceError();
      if(kind==='version' && db.fault==='cache-replaced') {
        delete db.cache.engineering_publications[key];
        db.cache.updated_date='new-cache';
      }
      const recorded=db.cache.engineering_publications[key];
      if(kind==='cache'&&recorded){
        if(db.fault==='lost-key')delete db.cache.engineering_publications[key];
        if(db.fault==='wrong-summary')recorded.engineering_summary.designRating.rating.level='L1';
        if(db.fault==='wrong-snapshot')recorded.report_snapshot.priceData={error:true};
        if(db.fault==='version-race')Object.assign(db.version,{updated_date:'v-other',published_fingerprint:'other'});
        if(db.fault==='bass-race')db.cache.current_fingerprint='other';
      }
      return copy(db[kind]);
    };
    return {
      filter:async(query,sort,limit,skip,fields)=>{
        if(skip!==undefined) {
          assert.equal(skip,0);
          if(fields?.includes('engineering_publications')){
            assert.deepEqual(fields,['id','project_id','version_id','account_id','updated_date','status',
              'current_fingerprint','engineering_publications','completed_by_fingerprint']);
            return [copy(Object.fromEntries(fields.map(k=>[k,db[kind][k]])))];
          }
          assert.deepEqual(fields,['id','updated_date','current_fingerprint']);
          if(db.fault==='last-read')throw serviceError();
          return [Object.fromEntries(fields.map(k=>[k,db[kind][k]]))];
        }
        return [copy(db[kind])];
      },
      get:async()=>{db.reads.push(kind);if(db.fault===kind+'-read')throw serviceError();return copy(db[kind]);},
      update:async(id,patch)=>{assert.equal(id,db[kind].id);return write(patch);},
      updateMany:async(query,op)=>{
        if(db.fault===kind+'-race-before')db[kind].updated_date='newer';
        if(!Object.entries(query).every(([k,v])=>db[kind][k]===v))return {updated:0};
        await write(op.$set);return {updated:1};
      }
    };
  }
  const entities={Project:{filter:async()=>[{id:'project',account_id:'owner'}]},ReportSnapshot:{filter:async()=>[]},
    ProjectVersion:entity('version'), ProjectAnalysisCache:entity('cache')};
  const run=async()=>{
    const response=await publish({adapter:{auth:{me:async()=>({id:'actor'})},asServiceRole:{entities}},json:async()=>copy(body)});
    return {status:response.status,data:await response.json()};
  };
  const lookup=async(explicit=false)=>{
    const response=await read({adapter:{auth:{me:async()=>({id:'actor'})},asServiceRole:{entities}},
      json:async()=>({project_id:'project',version_id:'version',...(explicit?{engineering_fingerprint:key}:{})})});
    return {readState:'success',...await response.json()};
  };
  return {db,key,body,run,lookup};
}
test('ordinary write is acknowledged only after evidence and version agree',async()=>{
  const {db,key,run}=setup();const r=await run();
  assert.equal(r.status,200,JSON.stringify([r.data.message,r.data.error,r.data.missing]));
  assert.equal(r.data.acknowledgement.durably_published,true,JSON.stringify(r.data.acknowledgement));
  assert.equal(db.version.published_fingerprint,key);
  assert.ok(db.cache.engineering_publications[key]);
});
test('a cache rejection cannot advance the selected version',async()=>{
  const {db,run}=setup();db.fault='cache-before';const r=await run();
  assert.equal(r.status,500);assert.equal(db.version.published_fingerprint,'prior');
  assert.deepEqual(db.writes,['cache']);assert.equal(r.data.acknowledgement.durably_published,false);
});

for (const fault of ['cache-after','version-after']) test('verify a lost reply exactly once: '+fault,async()=>{
  const {db,key,run}=setup();db.fault=fault;
  const {status,data}=await run();
  assert.equal(status,200);assert.equal(data.acknowledgement.durably_published,true);
  assert.deepEqual(db.writes,['cache','version']);assert.deepEqual(db.reads,['cache','version']);
  assert.equal(data.recovered_writes.length,1);
  assert.equal(db.version.published_fingerprint,key);
});
for(const fault of ['lost-key','wrong-summary','wrong-snapshot','bass-race','cache-read','cache-race-before']) test('refuse unverified selection: '+fault,async()=>{
  const {db,run}=setup();db.fault=fault;
  const {status,data}=await run();
  assert.equal(status,fault==='cache-read'?500:409);
  assert.equal(data.acknowledgement.durably_published,false);
  assert.ok(!db.writes.includes('version'));assert.equal(db.version.published_fingerprint,'prior');
  if(fault==='cache-race-before')assert.equal(db.writes.length,0);
});
test('a newer saved design wins while evidence is being written',async()=>{
  const {db,run}=setup();db.fault='version-race';
  const {status,data}=await run();assert.equal(status,409);
  assert.equal(data.stage,'selection_revision');assert.equal(db.version.published_fingerprint,'other');
  assert.deepEqual(db.writes,['cache']);
});
test('interrupted selection retains the oldest selected result and resumes without rewriting evidence',async()=>{
  const {db,key,run}=setup();
  for(const n of [2,3,4])db.cache.engineering_publications['extra'+n]={published_at:'2026-0'+n+'-02'};
  db.fault='version-before';
  const {status,data}=await run();assert.equal(status,500);assert.equal(data.stage,'selection_write');
  assert.equal(db.version.published_fingerprint,'prior');assert.ok(db.cache.engineering_publications.prior);
  assert.equal(Object.keys(db.cache.engineering_publications).length,4);
  const staged=copy(db.cache.engineering_publications[key]);
  db.fault=null;
  const retry=await run();assert.equal(retry.status,200,JSON.stringify(retry.data.missing));
  assert.equal(retry.data.acknowledgement.durably_published,true);assert.equal(retry.data.created,false);
  assert.equal(db.version.published_fingerprint,key);
  assert.deepEqual(db.cache.engineering_publications[key],staged);
  assert.deepEqual(db.writes,['cache','version','version']);
});
test('legacy interrupted pointer recovers on the existing same-key path',async()=>{
  const {db,key,run}=setup();db.version.published_fingerprint=key;
  const r=await run();assert.equal(r.status,200);assert.equal(r.data.acknowledgement.durably_published,true);
  assert.ok(db.cache.engineering_publications[key]);
});
test('incomplete candidate is refused without touching either record',async()=>{
  const {db,body,run}=setup();delete body.engineering_summary.parameterAuthority.p14;
  assert.equal((await run()).status,422);assert.deepEqual(db.writes,[]);
});
test('do not move another account’s pointer',async()=>{
  const {db,run}=setup();db.cache.account_id='different';const r=await run();
  assert.equal(r.status,409);assert.deepEqual(db.writes,[]);
});

test('the cold acknowledgement stays withheld on an unreadable version',async()=>{
  const {db,key,run}=setup();db.fault='version-read';const {status,data}=await run();
  assert.equal(status,500);assert.equal(data.stage,'selection_read');assert.equal(data.acknowledgement.durably_published,false);
  assert.equal(db.version.published_fingerprint,key);assert.ok(db.cache.engineering_publications[key]);
  assert.deepEqual(db.writes,['cache','version']);
});
test('the initial publication can select its first key',async()=>{
  const {db,key,run}=setup();delete db.version.published_fingerprint;db.cache.engineering_publications={};
  const r=await run();assert.equal(r.status,200);assert.equal(db.version.published_fingerprint,key);
  assert.deepEqual(db.writes,['cache','version']);
});
test('unverified report presentation is never selected',async()=>{
  const {db,body,run}=setup();delete body.engineering_summary.designRating;
  const r=await run();assert.ok([409,422].includes(r.status));assert.deepEqual(db.writes,[]);
});
test('a refreshed evidence row cannot bypass the exact version revision',async()=>{
  const {db,run}=setup();db.fault='version-race-before';
  const r=await run();assert.equal(r.status,409);assert.equal(db.version.published_fingerprint,'prior');
  assert.deepEqual(db.writes,['cache']);
});

test('a stale incoming revision is refused before any staging',async()=>{
  const f=setup();f.body.expected_version_revision='older';
  assert.equal((await f.run()).status,409);assert.deepEqual(f.db.writes,[]);
});
test('same-key repair and controlled owner cannot move past a refused cache write',async()=>{
  for(const same of [true,false]){
    const f=setup();f.db.version.controlled_save=!same;
    if(same) f.db.version.published_fingerprint=f.key;
    f.db.fault='cache-before';
    assert.equal((await f.run()).status,500);
    assert.deepEqual(f.db.writes,['cache']);assert.equal((await f.lookup()).publication,null);
  }
});
test('a change in the gap between records cannot be acknowledged',async()=>{
  const f=setup(); f.db.fault='cache-replaced';const r=await f.run();
  assert.equal(r.status,409);assert.equal(r.data.acknowledgement.durably_published,false);
  assert.equal((await f.lookup()).publication,null);
});
for (const delta of ['phase','seat','bass','wrong-project','missing','incomplete','timestamp']) {
  test('withhold live evidence for reporting and status on '+delta,async()=>{
    const {db,key,run,lookup}=setup();
    assert.equal((await run()).status,200);
    assert.equal((await lookup()).acknowledgement.durably_published,true);
    const entry=db.cache.engineering_publications[key];
    if(delta==='phase') db.version.design_state.subwooferInstances[0].phaseControlDeg=120;
    if(delta==='seat') db.version.design_state.seating_positions[0].x+=0.9;
    if(delta==='bass') db.cache.current_fingerprint='superseded';
    if(delta==='wrong-project') entry.report_snapshot.report_project.project_id='someone-else';
    if(delta==='missing') delete db.cache.engineering_publications[key];
    if(delta==='incomplete') delete entry.engineering_summary.parameterAuthority.p14;
    if(delta==='timestamp') db.version.published_at='other';
    const result=await lookup();assert.equal(result.publication,null);
    assert.equal(result.acknowledgement.durably_published,false);
    if(delta==='phase') assert.equal((await lookup(true)).publication.engineering_fingerprint,key);
  });
}
test('no version or cache rewrite on a repeated exact request',async()=>{
  const f=setup();await f.run();const result=await f.run();
  assert.equal(result.status,200);assert.deepEqual(f.db.writes,['cache','version']);
});
for(const fault of ['cache-before','version-before','http-reply','permanent','read-failed','cancelled','newer','rate-limit','shared','different-result']) {
  test('delivery recovery budget and reconciliation: '+fault,async()=>{
    const f=setup();let requests=0,reads=0,active=true;
    f.body.expected_version_revision=f.db.version.updated_date;
    const attempt=deliverPublication({
      request:f.body,standalone:fault!=='shared',canContinue:()=>active,
      readCurrent:async()=>{
        reads++;
        if(fault==='read-failed')return {readState:'failed'};
        if(fault==='cancelled')active=false;
        if(fault==='newer')f.db.version.updated_date='changed';
        const result=await f.lookup();
        if(fault==='different-result')result.publication.engineering_summary.seatPriorityFingerprint='other';
        return result;
      },
      invoke:async(request)=>{
        assert.equal(request,f.body);
        requests++;
        f.db.fault=requests===1 || fault==='permanent' ? (['version-before','cache-before'].includes(fault)?fault:'cache-before') : null;
        if(['http-reply','different-result'].includes(fault))f.db.fault=null;
        const r=await f.run();
        if(r.status>=400 || fault==='http-reply'||fault==='different-result')throw Object.assign(new Error('interruption'),{
          response:{status:fault==='rate-limit'?429:500,data:r.data}});
        return r;
      }
    });
    if(['cache-before','version-before','http-reply'].includes(fault)){
      const r=await attempt;assert.equal(r.data.acknowledgement.durably_published,true);
      assert.equal(r.recovery.firstStatus,500);assert.equal(reads,1);
      assert.equal(requests,fault==='http-reply'?1:2);assert.equal(f.db.version.published_fingerprint,f.key);
      assert.equal(f.db.writes.filter(x=>x==='cache').length,fault==='cache-before'?2:1);
      assert.deepEqual(f.db.version.design_state.subwooferInstances,f.body.report_snapshot.report_project.subwooferInstances);
    } else {
      await assert.rejects(attempt);assert.equal(requests,fault==='permanent'?2:1);
      assert.equal(reads,['shared','rate-limit'].includes(fault)?0:1);
    }
  });
}

test('a failed final projection never blames the original write or moves the pointer again', async()=>{
  const f=setup();f.db.fault='last-read';
  const r=await f.run();assert.equal(r.status,500);assert.equal(r.data.stage,'selected_evidence_read');
  const check=await f.lookup();assert.equal(check.acknowledgement.durably_published,true);
  assert.deepEqual(f.db.writes,['cache','version']);
});

test('a complete summary alone cannot select engineering without a matching graph',async()=>{
  const f=setup();
  f.db.cache.completed_by_fingerprint={'other':{job:{resultFingerprint:'other'}}};
  const r=await f.run();assert.equal(r.status,409);assert.equal(r.data.stage,'bass_evidence');
  assert.deepEqual(f.db.writes,[]);assert.equal(f.db.version.published_fingerprint,'prior');
});
test('a retained graph survives contract eviction, but a malformed or mismatched one cannot be current',async()=>{
  const f=setup();assert.equal((await f.run()).status,200);
  const evidence=f.db.cache.engineering_publications[f.key].bass_evidence;
  f.db.cache.completed_by_fingerprint={};
  assert.equal((await f.lookup()).acknowledgement.durably_published,true);
  evidence.authorityContract.job.resultFingerprint='foreign';
  assert.equal((await f.lookup()).publication,null);
  evidence.authorityContract.job.resultFingerprint='bass:fixture';
  evidence.graphPayload.postEqRspCurve=[];
  assert.equal((await f.lookup()).publication,null);
});
test('a legacy entry needs its own matching contract when no graph was frozen',async()=>{
  const f=setup();await f.run();
  delete f.db.cache.engineering_publications[f.key].bass_evidence;
  assert.equal((await f.lookup()).acknowledgement.durably_published,true);
  f.db.cache.completed_by_fingerprint['bass:fixture'].job.resultFingerprint='other';
  assert.equal((await f.lookup()).publication,null);
});

for(const scenario of ['selected','newer','other-summary','cancelled','shared','other-conflict']){
  test('selection conflict is read-only and exact: '+scenario,async()=>{
    const f=setup();let reads=0,writes=0,live=true;
    f.body.expected_version_revision=f.db.version.updated_date;
    const outcome=deliverPublication({request:f.body,standalone:scenario!=='shared',canContinue:()=>live,
      invoke:async()=>{
        writes++;
        if(scenario!=='newer')assert.equal((await f.run()).status,200);
        throw Object.assign(new Error('conflict'),{response:{status:409,data:{error:'PUBLICATION_UNVERIFIED',
          stage:scenario==='other-conflict'?'evidence_revision':'selection_revision'}}});
      },
      readCurrent:async()=>{
        reads++;const result=await f.lookup();
        if(scenario==='cancelled')live=false;
        if(scenario==='other-summary')result.publication.engineering_summary.seatPriorityFingerprint='other';
        return result;
      }});
    if(scenario==='selected'){
      assert.deepEqual((await outcome).recovery,{firstStatus:409,stage:'selection_revision',action:'verified_by_read'});
    }else await assert.rejects(outcome);
    assert.equal(writes,1);
    assert.equal(reads,['shared','other-conflict'].includes(scenario)?0:1);
  });
}

for(const mode of ['resume','superseded','revision','shared','selection','repeat','no-hint']) {
  test('bounded evidence rate-limit recovery: '+mode, async()=>{
    const f=setup();
    f.body.expected_version_revision=f.db.version.updated_date;
    let active=true, calls=0;
    const run=deliverPublication({request:f.body, standalone:mode!=='shared',deferEvidenceRetry:true,
      canContinue:()=>active, readCurrent:()=>f.lookup(),invoke:async request=>{
        assert.equal(request,f.body);
        if(++calls===1 || mode==='repeat')throw Object.assign(new Error('volume'),{response:{status:500,data:{
          upstream_status:429,error:'PUBLISH_ENGINEERING_FAILED',stage:mode==='selection'?'selection_write':'evidence_write',
          retry_after_seconds:mode==='no-hint'?null:9}}});
        return f.run();
      }});
    if(['shared','selection'].includes(mode)){await assert.rejects(run);assert.equal(calls,1);return}
    const deferred=await run;
    assert.equal(calls,1);
    assert.equal(deferred.delayMs,mode==='no-hint'?60250:9250);
    if(mode==='superseded')active=false;
    if(mode==='revision')f.db.version.updated_date='changed';
    if(['superseded','revision','repeat'].includes(mode)){
      await assert.rejects(deferred.retryEvidence());assert.equal(calls,mode==='repeat'?2:1);return;
    }
    const result=await deferred.retryEvidence();
    assert.equal(result.data.acknowledgement.durably_published,true);
    assert.equal(calls,2);
  });
}
