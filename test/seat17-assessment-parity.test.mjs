import test from 'node:test';
import assert from 'node:assert/strict';
import {buildFrequencyAxis} from '@/bass/core/rewCorePrimitives';
import {buildPlacementGuideCatalog} from '@/components/room/bass/seatingGuide/placementGuideCatalog';
import {DEFAULT_BEST_SUB_LAYOUT_PHYSICS as physicsOptions} from '@/components/room/bass/best-layout/bestSubLayoutPhysicsSnapshot';
import {prepareGuide} from '@/components/room/bass/seatingGuide/guideField';
import {cancellationAssessmentCurve,assessCurve,driveReference} from '@/components/room/bass/seatingGuide/guideAssessment';
import {computeNormalizedRoomTransfer} from '@/components/room/bass/normalizedRoomTransferEngine';
import {detectBroadCancellations,cancellationInBand,CANCELLATION_BANDS,PRIMARY_NULL_DEEP_DB} from '@/components/room/bass/bda/stage1PrimaryNullMarkers';
import {STAGE1_REFINEMENT_POINTS_PER_OCTAVE as canonicalPpo} from '@/components/room/bass/stage1/stage1Constants';

const stride=96/canonicalPpo;
const rooms=[[5,6,2.4],[5.5,7.2,2.7],[6.5,8,2.7],[10.1,9.3,2.78]];
const layouts=[[1,'front','centre',null],[2,'front','quarter',null],[2,'both','centre','centre'],[4,'both','third','quarter']];
function setupFor(roomIndex,layoutIndex){
  const [widthM,lengthM,heightM]=rooms[roomIndex],roomDims={widthM,lengthM,heightM};
  const [quantity,location,front,rear]=layouts[layoutIndex];
  const catalog=buildPlacementGuideCatalog({roomDims,isProjectHydrationReady:true,subwooferInstancesStatus:'valid',subwooferInstances:[]},physicsOptions);
  const entry=catalog.entries.find(e=>e.quantity===quantity&&e.layout.location===location&&(e.layout.front??null)===front&&(e.layout.rear??null)===rear);
  assert.ok(entry);
  const setup=JSON.parse(entry.key);
  if(layoutIndex>=2)setup.subsForSimulation=setup.subsForSimulation.map((s,i)=>({...s,z:s.z+.12*(i+1),tuning:{gainDb:-1.25*i,delayMs:2.3*i,polarity:0,phaseControlDeg:0}}));
  return setup;
}
function layoutScore(curve){
  const events=detectBroadCancellations(curve);
  return Object.fromEntries(['focus','standard'].map(band=>[band,Math.max(0,...events.filter(e=>cancellationInBand(e,CANCELLATION_BANDS[band])).map(e=>Math.min(30,9+e.depthDb-PRIMARY_NULL_DEEP_DB)))]));
}
function assertScores(actual,expected,context){
  for(const band of ['focus','standard']){
    assert.equal(actual[band]>0,expected[band]>0,context+' '+band+' cancellation');
    assert.ok(Math.abs(actual[band]-expected[band])<1e-8,context+' '+band+' severity');
  }
}
function transfer(setup,seatingPositions,pointsPerOctave,useExactPreviewBatch){
  const r=computeNormalizedRoomTransfer({...setup,seatingPositions,listenerSelection:{mode:'all'},pointsPerOctave,useExactPreviewBatch});
  assert.equal(r.status,'complete');assert.equal(r.seatCurves.length,seatingPositions.length);
  return r;
}

test('SEAT-17: full 32-point canonical axis retains exact 200 Hz; an on-stride endpoint is not duplicated',()=>{
  assert.equal(canonicalPpo,32);
  for(const maxHz of [200,120]){
    const dense=buildFrequencyAxis(15,maxHz,96).map(frequency=>({frequency,spl:Math.sin(frequency)}));
    const expected=buildFrequencyAxis(15,maxHz,canonicalPpo);
    const selected=cancellationAssessmentCurve(dense,stride);
    assert.deepEqual(selected.map(p=>p.frequency),expected);
    assert.equal(selected.at(-1),dense.at(-1));assert.equal(selected.filter(p=>p.frequency===maxHz).length,1);
    assert.equal(cancellationAssessmentCurve(dense,1),dense);
    const focusBefore=assessCurve(dense,0,true,1).focusSamples;
    assert.deepEqual(assessCurve(dense,0,true,stride).focusSamples,focusBefore);
  }
});

test('SEAT-17: reproducible 480-listener matrix across 16 room/layout configurations agrees with independent Layout response and scores',()=>{
  let checked=0,maxRawDelta=0,maxScoreDelta=0;
  for(const [r,[widthM,lengthM]] of rooms.entries())for(const [l] of layouts.entries()){
    const setup=setupFor(r,l),seats=[];
    for(const z of [1.2,1.6])for(const y of [.28,.48,.68])for(const x of [.18,.34,.5,.66,.82])seats.push({x:x*widthM,y:y*lengthM,z});
    const canonical=transfer(setup,seats,canonicalPpo,false),raw=transfer(setup,seats,96,true),actual=prepareGuide(setup)(seats);
    canonical.seatCurves.forEach(({responseData},i)=>{
      const chosen=cancellationAssessmentCurve(raw.seatCurves[i].responseData,stride);
      assert.deepEqual(chosen.map(p=>p.frequency),responseData.map(p=>p.frequency));
      chosen.forEach((p,k)=>{maxRawDelta=Math.max(maxRawDelta,Math.abs(p.spl-responseData[k].spl));});
      const expected=layoutScore(responseData);assertScores(actual[i],expected,`room ${r}, layout ${l}, listener ${i}`);
      for(const band of ['focus','standard'])maxScoreDelta=Math.max(maxScoreDelta,Math.abs(actual[i][band]-expected[band]));
      checked++;
    });
  }
  assert.equal(checked,480);assert.ok(maxRawDelta<1e-8);
  console.log('SEAT17 matrix',JSON.stringify({checked,maxRawDelta,maxScoreDelta}));
});

test('SEAT-17: reproduced natural endpoint regressions cover false warnings and missed warnings',()=>{
  // These are reproducible cases from the new baseline search; the prior
  // investigation did not retain its exact listener coordinates.
  const cases=[
    [0,2,{x:.75,y:1.2,z:1.2},true,false],
    [0,2,{x:4.25,y:1.2,z:1.2},true,false],
    [2,2,{x:.975,y:4.4,z:1.6},false,true],
    [2,2,{x:5.525,y:4.4,z:1.6},false,true],
    [1,2,{x:.99,y:4.896,z:1.6},false,true],
    [1,2,{x:4.51,y:4.896,z:1.6},false,true],
  ];
  for(const [r,l,seat,before,after] of cases){
    const setup=setupFor(r,l),raw=transfer(setup,[seat],96,true),canonical=transfer(setup,[seat],canonicalPpo,false);
    const curve=raw.seatCurves[0].responseData;
    const old=layoutScore(curve.filter((_,i)=>i%stride===0));
    const independent=layoutScore(canonical.seatCurves[0].responseData);
    const actual=prepareGuide(setup)([seat])[0];
    assert.equal(old.standard>0,before);assert.equal(independent.standard>0,after);
    assert.equal(old.focus>0,independent.focus>0);
    assertScores(actual,independent,`room ${r}, layout ${l}, ${JSON.stringify(seat)}`);
    const reference=driveReference(setup.subsForSimulation,raw.normalizationReference.sourceCurveDb);
    assert.deepEqual(assessCurve(curve,reference,true,stride).focusSamples,assessCurve(curve,reference,true,1).focusSamples);
  }
});
