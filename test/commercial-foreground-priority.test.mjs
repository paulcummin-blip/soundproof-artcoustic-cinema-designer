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


import { presentCombinedPhase } from '@/components/room/bass/stage2/stage2PhasePresentation';
import { simulateAuthoritativeBassResponse } from '@/components/room/bass/authoritativeBassResponseEngine';
import { BASS_NORMALIZED_PHYSICS_DEFAULTS } from '@/components/room/bass/bassPhysicsDefaults';

test('extra confirmation jobs are included in the denominator and finish without a phantom next job', () => {
  for (const flag of ['isRepresentative','isB']) {
    const c=new Stage2PlacementController();
    c.params={roomDims:{widthM:4.5,lengthM:6.34}};
    c.publishProgress=()=>{};
    c.dispatchNext=()=>{};
    c.activeJobs.set(0,{[flag]:true,phase:'placement',quantity:4,requestId:'job',startedAt:0});
    c.settleJob(0,{type:'complete',requestId:'job',result:{finalistId:'extra',sources:[]}});
    assert.equal(c.queue.length,1);
    assert.equal(c.confirmationJobsPlanned,1);
  }
  const label=phase=>presentCombinedPhase({hasSelectedP14:true,stage2State:{status:'updating',phase}});
  assert.match(label('confirmation_15_of_16'),/16 of 16/);
  assert.doesNotMatch(label('confirmation_16_of_16'),/17 of/);
  assert.doesNotMatch(label('confirmation_16_of_13'),/17 of/);
});

test('mixed four-source complex pressure and seat sums match the accepted production reference',()=>{
  // Numerical samples taken from eac282f87. No mirrored seats or rounded dB comparisons.
  const seatingPositions=Array.from({length:6},(_,i)=>({
    id:'seat'+i, x:1.65+.6*(i%3), y:2.97788518576028+(i<3?0:1.1),
    z:i<3?1.2:1.45, priority:i<3?'primary':'secondary',
  }));
  const sources=[0,1,2,3].map(i=>({
    id:'sub'+i, x:i%2?2.97:1.53, y:i>1?6.2025:.14500000000000002, z:i>1?.25:.85,
    modelKey:i>1?'SUB2-12':'SUB4-12',
    tuning:{gainDb:0,delayMs:i>1?0:.6777799589633506,polarity:0,phaseControlDeg:i>1?135:0},
  }));
  const result=simulateAuthoritativeBassResponse({
    roomDims:{widthM:4.5,lengthM:6.34,heightM:2.4},rspPosition:{...seatingPositions[1],id:'rsp'},
    seatingPositions,sources,physics:{...BASS_NORMALIZED_PHYSICS_DEFAULTS,rewSourceCurveMode:'product'},
    qStrategyOverride:'ab_corrected',capturePerSourcePerSeat:true,
  });
  const reference=[
    [-3081433.9225028576,725696.730206951,130.00948797998893],
    [-2621275.031973771,812448.7776215861,128.76861632664355],
    [-1884941.4037237726,838701.7863654746,126.29044963093446],
    [-834068.5723203565,345655.5074326495,119.11236527611031],
    [1185964.0634176077,4890647.484444718,134.0354848643897],
    [459678.877203873,2655979.730808693,128.6126747971245],
    [62078.810399198235,2186421.448710375,126.79817726230367],
  ];
  reference.forEach(([re,im,spl],i)=>{
    const r=result.seatResponses[i===0?'rsp':'seat'+(i-1)],n=i*21+12;
    assert.equal(r.freqsHz.length,360);
    assert(Math.abs(r._sumRe[n]-re)<1e-6 && Math.abs(r._sumIm[n]-im)<1e-6);
    assert(Math.abs(r.splDb[n]-spl)<1e-10);
  });
});
