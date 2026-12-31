import test from 'node:test';
import assert from 'node:assert/strict';
import {assessCancellation,GUIDE_SEVERE_SCORE} from '@/components/room/bass/seatingGuide/guideCancellation';
import {assessCurve,driveReference} from '@/components/room/bass/seatingGuide/guideAssessment';
import {buildPlacementGuideCatalog} from '@/components/room/bass/seatingGuide/placementGuideCatalog';
import {DEFAULT_BEST_SUB_LAYOUT_PHYSICS as physicsOptions} from '@/components/room/bass/best-layout/bestSubLayoutPhysicsSnapshot';
import {computeNormalizedRoomTransfer} from '@/components/room/bass/normalizedRoomTransferEngine';
import {prepareGuide} from '@/components/room/bass/seatingGuide/guideField';
const raw=fn=>Array.from({length:Math.ceil(Math.log2(200/15)*96)+1},(_,i)=>{
 const frequency=15*2**(i/96);return {frequency,spl:fn(frequency)};
});
const dip=(lo,hi,depth,level=100)=>raw(f=>f>=lo&&f<=hi?level-depth:level);
const trial=curve=>assessCancellation(curve,100,true);
test('no red for uniform level differences, peaks, 2–3 dB or even a very deep narrow notch',()=>{
 for(const c of [raw(()=>100),raw(()=>85),raw(f=>f>=30&&f<=50?125:100),
  raw(f=>100-10*Math.log2(f/15)),dip(30,50,3),dip(39,41,25)]){
  assert.deepEqual(trial(c),{standard:0,focus:0,evidence:{}});
 }
});
test('UAT-08D: only a depression at least 6 dB deep for 10 continuous Hz is significant',()=>{
 for(const db of [6,7,8]) {
  const v=trial(dip(30,50,db));assert.ok(v.focus>=GUIDE_SEVERE_SCORE);assert.ok(v.standard>=v.focus);
 }
 assert.equal(trial(dip(38,44,25)).focus,0);
 assert.equal(trial(dip(30,50,5)).focus,0);
});
test('a boundary-crossing cancellation stays whole; out-of-band cancellations do not punish focus',()=>{
 const crossing=trial(dip(55,69,12));
 assert.ok(crossing.focus>=9 && crossing.standard>=9);
 assert.deepEqual(crossing.evidence.focus,crossing.evidence.standard);
 assert.ok(crossing.evidence.focus.widthHz>=10);
 const high=trial(dip(80,100,12));assert.equal(high.focus,0);assert.ok(high.standard>=9);
});
test('common gain shift leaves severity unchanged; curve and graphs are untouched',()=>{
 const a=dip(30,50,8), before=structuredClone(a),b=a.map(p=>({...p,spl:p.spl-4}));
 assert.equal(assessCancellation(a,100).focus,assessCancellation(b,96).focus);
 assert.deepEqual(a,before);
 const result=assessCurve(a,100,true);assert.equal(result.focus,assessCancellation(a,100).focus);assert.ok(result.focusSamples.length);
});
test('actual room transfer and advisory field agree for all three cinemas, both four-sub variants',()=>{
 for(const [widthM,lengthM,heightM] of [[5,6,2.4],[5.5,7.2,2.7],[6.5,8,2.7]]){
  const roomDims={widthM,lengthM,heightM};
  const state={roomDims,isProjectHydrationReady:true,subwooferInstancesStatus:'valid',subwooferInstances:[]};
  const cat=buildPlacementGuideCatalog(state,physicsOptions);
  for(const e of cat.entries.filter(e=>e.quantity===4&&e.layout.front===e.layout.rear&&['quarter','third'].includes(e.layout.front))){
   const setup=JSON.parse(e.key), seats=[{x:widthM/2,y:lengthM/2,z:1.2},{x:widthM*.3,y:lengthM*.35,z:1.2}];
   const result=computeNormalizedRoomTransfer({...setup,seatingPositions:seats,pointsPerOctave:96,useExactPreviewBatch:false});
   const expected=result.seatCurves.map(c=>assessCurve(c.responseData,driveReference(e.sources,result.normalizationReference.sourceCurveDb),false,3));
   const actual = prepareGuide(setup)(seats);
   actual.forEach((point, i) => ['standard', 'focus'].forEach(band => {
     assert.ok(Math.abs(point[band] - expected[i][band]) < 1e-9);
   }));
   assert.ok(expected.every(a=>a.focus<=a.standard));
  }
 }
});

test('asymmetric and adjacent real-room troughs remain significant',()=>{
 for(const [widthM,lengthM,heightM,layout,point,band] of [
 [6.5,8,2.7,'third',{x:3.25,y:2,z:1.2},'focus'],
 [5,6,2.4,'quarter',{x:2.875,y:2.325,z:1.2},'standard'],
 [5.5,7.2,2.7,'quarter',{x:2.75,y:4.275,z:1.2},'standard']]){
 const cat=buildPlacementGuideCatalog({roomDims:{widthM,lengthM,heightM},isProjectHydrationReady:true,subwooferInstancesStatus:'valid',subwooferInstances:[]},physicsOptions);
 const e=cat.entries.find(e=>e.quantity===4&&e.layout.front===layout&&e.layout.rear===layout);
 const result=computeNormalizedRoomTransfer({...JSON.parse(e.key),seatingPositions:[point],pointsPerOctave:96,useExactPreviewBatch:false});
 const score=assessCancellation(result.seatCurves[0].responseData,driveReference(e.sources,result.normalizationReference.sourceCurveDb),true);
 assert.ok(score[band]>=9,JSON.stringify(score));
 }
});