import test from 'node:test';
import assert from 'node:assert/strict';
import {base44} from '@/api/base44Client';
import {reserveBassPublication, withBassCacheWriteLock} from '@/components/room/bass/bassCacheWriteLock';
import {readProjectAnalysisCacheRecord} from '@/components/state/projectReadCache';
import {publishRecommendation} from '@/components/recommendationEngine/recommendationPersistence';
import {stampCompletion, verifiedElectronicChanges} from '@/components/room/bass/optimiserPlan/adiCompletion';

const tick = () => new Promise(r=>setImmediate(r));
test('waiting bank and separate recommendation yield until the last publication exits, without blocking another version',async()=>{
  const seen=[], key='p::v';
  let unlock;
  const current=withBassCacheWriteLock(key,()=>new Promise(r=>{unlock=r}));
  await tick();
  const bank=withBassCacheWriteLock(key,()=>seen.push('bank'),{background:true});
  const done1=reserveBassPublication(key),done2=reserveBassPublication(key);
  const rec=withBassCacheWriteLock(key,()=>seen.push('rec'),{background:true});
  await withBassCacheWriteLock('p::other',()=>seen.push('other'),{background:true});
  unlock();await current;
  await withBassCacheWriteLock(key,()=>seen.push('authority'));
  done1();done1();
  await withBassCacheWriteLock(key,()=>seen.push('publish'));
  assert.deepEqual(seen,['other','authority','publish']);
  done2();await Promise.all([bank,rec]);
  assert.deepEqual(seen.slice(3).sort(),['bank','rec']);
});

test('a force verification reads only authority and cannot replace the full restore row',async t=>{
  const entity=base44.entities.ProjectAnalysisCache;
  const full={id:'r',project_id:'scope',version_id:'ver',completed_by_fingerprint:{f:{}},current_fingerprint:'f',target_cache:{all:8},engineering_publications:{current:{}}};
  const calls=[];
  t.mock.method(entity,'filter',async(q,s,l,skip,fields)=>{
    calls.push(fields);
    return [fields?Object.fromEntries(fields.map(k=>[k,full[k]])):full];
  });
  const read=options=>readProjectAnalysisCacheRecord('scope','ver',options);
  assert.deepEqual(await read(),full);
  const row=await read({force:true,authorityOnly:true});
  assert.equal(row.current_fingerprint,'f');
  assert.ok(row.completed_by_fingerprint.f);
  assert.equal(row.target_cache,undefined);
  assert.equal(row.engineering_publications,undefined);
  assert.deepEqual(await read(),full);
  assert.equal(calls.length,2);
});

for (const landed of [false,true]) test('limited recommendation reconciles once without replay, committed='+landed,async t=>{
  const entity=base44.entities.ProjectAnalysisCache;
  const id='limit'+landed;
  let row={id:'r',project_id:id,version_id:'v',completed_by_fingerprint:{fp:{job:{resultFingerprint:'fp'}}}};
  let writes=0, reads=0;
  t.mock.method(entity,'filter',async()=>{reads++;return [row]});
  t.mock.method(entity,'update',async(_,patch)=>{
    writes++; if(landed)row={...row,...patch};
    throw Object.assign(new Error('App entity write traffic volume limit exceeded'),{status:429});
  });
  assert.equal(await publishRecommendation(id,'v',{kind:'test'},'fp'),landed);
  assert.equal(writes,1);assert.equal(reads,3);
});
test('a saved terminal gain receipt is shown only for the exact verified result',()=>{
  const ids={projectId:'p',versionId:'v',currentDesignFingerprint:'fp'};
  const receipt={projectId:'p',versionId:'v',status:'verified',runId:'r',candidateId:'gain',resultFingerprint:'fp',changes:[{label:'Sub 1 · Gain',from:'0 dB',to:'-4.5 dB'}]};
  const plan=stampCompletion({projectId:'p',versionId:'v',recordKind:'run_evidence',terminalOutcome:'evaluation_incomplete',decisionApplied:true,
    run:{runId:'r'},designFingerprint:'fp',resultFingerprint:'fp',electronicApplyDecision:{verified:true,candidateId:'gain',runId:'r',receipt}},
    {outcome:'no_useful_improvement',electronicChangesApplied:true});
  assert.deepEqual(verifiedElectronicChanges(plan,receipt,ids),{gain:receipt.changes});
  const phase={...receipt,candidateId:'phase',changes:[3,4].map(n=>({label:'Sub '+n+' · Phase',from:'0°',to:'120°'}))};
  const withPlan={...plan,recordKind:null,terminalOutcome:null,completion:{...plan.completion,outcome:'actionable_plan'},
    electronicApplyDecision:{...plan.electronicApplyDecision,receipt:phase,candidateId:'phase'}};
  assert.deepEqual(verifiedElectronicChanges(withPlan,phase,ids),{phase:phase.changes});
  assert.equal(verifiedElectronicChanges(withPlan,receipt,ids),null);
  for(const invalid of [{status:'verifying'},{candidateId:'other'},{resultFingerprint:'old'},{runId:'old'},{operation:'restore'},{changes:[]},{projectId:'other'},{versionId:'other'}])
    assert.equal(verifiedElectronicChanges(plan,{...receipt,...invalid},ids),null);
  assert.equal(verifiedElectronicChanges(plan,receipt,{...ids,currentDesignFingerprint:'changed'}),null);
});
