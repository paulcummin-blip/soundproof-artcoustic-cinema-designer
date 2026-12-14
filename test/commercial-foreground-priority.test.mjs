import test from 'node:test';
import assert from 'node:assert/strict';
import { isProductSubstitution, decideAutomaticBassCalculation as decide } from '@/components/room/bass/automaticBassInitiation';
import { Stage2PlacementController } from '@/components/room/bass/stage2/stage2PlacementStore';
import { getStage1State, subscribeStage1, Stage1PlacementController } from '@/components/room/bass/stage1/stage1PlacementStore';
import { P14TargetBackgroundScheduler } from '@/components/room/bass/p14TargetBackgroundScheduler';
import { prepareSystemSourceCapability, getSystemSourceCapability } from '@/components/utils/subwooferCapability';

const ready = { canCalculate: true, targetCacheHydrated: true, userQuiet: false,
  stage2Updating: true, stage2Owner: 'bda-rec:active', hasPublishedContract: true, productChanged: true };
test('settled installed product can run while automatic placement is waiting or searching', () => {
  assert.equal(decide(ready).reason, 'selected_product');
  assert.equal(decide({...ready,stage2Updating:false}).run,true);
  for (const guard of ['manualAnalysisRequest','calculationInProgress','cachedContract',
      'completedContractMatches','alreadyAttempted','pointerBusy','isDragging','heavyActionRunning'])
    assert.equal(decide({...ready,[guard]:true}).run,false,guard);
  for (const blocked of [{stage2Owner:'manual-1'},{stage2Owner:null},{productChanged:false},
      {canCalculate:false},{targetCacheHydrated:false},{targetCacheHydrated:undefined}])
    assert.equal(decide({...ready,...blocked}).run,false);
});
test('only changing an existing model qualifies', () => {
  const keys = (...rows) => JSON.stringify(rows.sort());
  const before = keys(['f','SUB3-12'],['r','SUB2-12']);
  assert(isProductSubstitution(before, keys(['f','SUB4-12'],['r','SUB2-12'])));
  for(const next of [before,null,keys(['other','SUB3-12'],['r','SUB2-12']),keys(['f','SUB4-12']),keys(['f',null],['r','SUB2-12'])])
    assert(!isProductSubstitution(before,next));
});
test('ongoing work is retained, the next speculative slot yields and resumes on release', () => {
  const c = new Stage2PlacementController();
  Object.assign(c,{projectId:'p',versionId:'v',ownerRequestId:'bda-rec:model',currentFingerprint:'a',
    queue:['a','b','c'],workers:[{},{}]});
  c.dispatchToWorker=(i,job)=>c.activeJobs.set(i,job);
  const release = c.reserveForegroundSlot('p','v');
  c.dispatchNext();
  assert.deepEqual([...c.activeJobs.values()],['a']);
  release();
  assert.deepEqual([...c.activeJobs.values()],['a','b']);
  const releaseAgain = c.reserveForegroundSlot('p','v');
  c.activeJobs.delete(0);
  c.dispatchNext();
  assert.deepEqual([...c.activeJobs.values()],['b']);
  c.cancelAll('superseded');
  releaseAgain();
  assert.equal(c.activeJobs.size,0);
});
test('diagnostic bursts retain every counter, live search progress flushes immediately', () => {
  const c=new Stage1PlacementController();
  const request={requestId:'r',fingerprint:'fp',projectId:'progress',versionId:'v'};
  c.activeRequest=request;
  let notifications=0;
  const stop=subscribeStage1(()=>notifications++);
  try {
    for(let i=0;i<60;i++) c.handleMessage({...request,type:'progress',detail:{event:'job_complete'}});
    assert.equal(notifications,0);
    const read=()=>getStage1State('progress','v');
    assert.equal(read().runtimeDiagnostics.jobsCompleted,60);
    assert(read().runtimeDiagnostics.lastCompletedJobAtMs);
    c.handleMessage({...request,type:'search_progress',detail:{evaluatedCount:60,phase:'refining'}});
    assert.equal(notifications,1);
    assert.equal(read().searchProgress.evaluatedCount,60);
    c.handleMessage({...request,fingerprint:'stale',type:'search_progress',detail:{evaluatedCount:80}});
    assert.equal(read().searchProgress.evaluatedCount,60);
  } finally { stop(); }
});
test('a warmed RP22 worker ignores an earlier target and is released on cancel', () => {
  const previous=globalThis.Worker;
  const scheduler=new P14TargetBackgroundScheduler();
  let launched=0,terminated=0,received=0;
  globalThis.Worker=class {constructor(){launched++} postMessage(d){this.last=d} terminate(){terminated++}};
  Object.assign(scheduler,{cancelled:false,designContext:{payload:{},fingerprintInputs:{}},
    currentBaseDesignFingerprint:'physical',handleWorkerMessage:()=>received++});
  try {
    const run=level=>{const t={key:'minimum-'+level,basis:'minimum',level,db:106+3*level};
      scheduler.currentTarget=t; scheduler.runTarget(t);return scheduler.worker.last;};
    const one=run(2),two=run(3);
    assert.equal(launched,1);
    assert.notEqual(one.requestId,two.requestId);
    const listener=scheduler.worker.onmessage;
    listener({data:one});
    assert.equal(received,0);
    listener({data:two});
    assert.equal(received,1);
    scheduler.cancel();
    listener({data:two});
    assert.equal(received,1);
    assert.equal(terminated,1);
  } finally {scheduler.cancel(); scheduler._interactionUnsub?.(); globalThis.Worker=previous;}
});
test('a prepared capability sweep is local to its exact cabinet and amplifier snapshot',()=>{
  const subs=[{modelKey:'SUB2-12'},{modelKey:'SUB4-12'}];
  const at=prepareSystemSourceCapability(subs,1000);
  for(const f of [15,17.5,20,31.5,63,87,120,200])assert.equal(at(f),getSystemSourceCapability(subs,f,1000));
  const earlier=at(40);
  subs[1].modelKey='SUB3-12';
  assert.equal(at(40),earlier);
  assert.notEqual(prepareSystemSourceCapability(subs,100)(40),earlier);
});

