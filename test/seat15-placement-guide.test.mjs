import test from 'node:test';
import assert from 'node:assert/strict';
import {buildPlacementGuideCatalog,resolvePlacementGuide,GUIDE_PLANE_HEIGHT_M} from '../src/components/room/bass/seatingGuide/placementGuideCatalog.js';
import {DEFAULT_BEST_SUB_LAYOUT_PHYSICS as physics} from '../src/components/room/bass/best-layout/bestSubLayoutPhysicsSnapshot.js';
import {guideGrid,prepareGuide} from '../src/components/room/bass/seatingGuide/guideField.js';
import {computeNormalizedRoomTransfer} from '../src/components/room/bass/normalizedRoomTransferEngine.js';
import {detectBroadCancellations,cancellationInBand,CANCELLATION_BANDS,PRIMARY_NULL_DEEP_DB} from '../src/components/room/bass/bda/stage1PrimaryNullMarkers.js';
import {STAGE1_REFINEMENT_POINTS_PER_OCTAVE} from '../src/components/room/bass/stage1/stage1Constants.js';
import {bassInputAdapter} from '../src/components/utils/subwooferInstanceMigration.js';
import {applyPlacementPreset} from '../src/components/utils/subwooferInstanceCompatibility.js';

const roomDims={widthM:10.1,lengthM:9.3,heightM:2.78};
const empty={isProjectHydrationReady:true,subwooferInstancesStatus:'valid',roomDims,subwooferInstances:[]};
const create=(id,legacyGroup,x,y,bottomHeightM,model='SUB3-12')=>({id,legacyGroup,model,enabled:true,position:{x,y},bottomHeightM,orientation:'vertical',rotationDeg:legacyGroup==='front'?0:180,gainDb:0,delayMs:0,polarity:1});
const installed={...empty,subwooferInstances:[create('f1','front',roomDims.widthM/3,.1375,.8),create('f2','front',roomDims.widthM*2/3,.1375,.6),create('r1','rear',roomDims.widthM/4,9.1625,.1),create('r2','rear',roomDims.widthM*3/4,9.1625,.2)]};

test('all 39 offered preliminary layouts available without a single seat, RSP or optimiser result',()=>{
  const c=buildPlacementGuideCatalog(empty,physics);
  assert.deepEqual([1,2,4].map(q=>c.entries.filter(e=>e.quantity===q).length),[8,22,9]);
  for(const q of [1,2,4]) {
    const r=resolvePlacementGuide(c,q,{});assert.equal(r.keys.length,39);
    assert.deepEqual(new Set(r.keys.slice(0,3).map(k=>c.entries.find(e=>e.key===k).quantity)),new Set([1,2,4]));
    assert.equal(r.current.quantity,q);assert.ok(r.current.sources.every(s=>s.tuning.delayMs===0&&s.tuning.gainDb===0&&s.tuning.polarity===0));
    for(const choice of r.layouts.options) assert.deepEqual(resolvePlacementGuide(c,q,{[q]:choice}).current.layout,choice);
  }
  assert.deepEqual(resolvePlacementGuide(c,2,{}).current.layout,{location:'front',front:'quarter',rear:null});
  assert.equal(c.entries.filter(e=>e.quantity===4).every(e=>e.sources.filter(s=>s.y<roomDims.lengthM/2).length===2),true);
  assert.deepEqual(empty.subwooferInstances,[]);
});
test('map identity independent of seats, height, RSP, tuning; installed geometry and individual dimensions retained',()=>{
  const before=structuredClone(installed);const c=buildPlacementGuideCatalog(installed,physics);const r=resolvePlacementGuide(c,4,{});
  assert.deepEqual(installed,before);assert.equal(JSON.parse(r.current.key).z,GUIDE_PLANE_HEIGHT_M);
  const geometry=s=>s.map(({x,y,z})=>[x,y,z]).sort();
  assert.deepEqual(geometry(r.current.sources),geometry(bassInputAdapter(installed.subwooferInstances)));
  const changed={...installed,mlpY_m:2,seatingPositions:[{x:9,y:1,z:1.5,priority:'secondary'}],subwooferInstances:installed.subwooferInstances.map(i=>({...i,delayMs:4,gainDb:-4,tuningSource:'v2-optimised',polarity:-1}))};
  assert.equal(resolvePlacementGuide(buildPlacementGuideCatalog(changed,physics),4,{}).current.key,r.current.key);
  assert.deepEqual(resolvePlacementGuide(buildPlacementGuideCatalog(changed,physics),4,{}).keys,r.keys);
  for(const mode of ['corners','quarter','third']){
    const rear=applyPlacementPreset(installed.subwooferInstances,'rear',{placementMode:mode},roomDims);
    const moved=resolvePlacementGuide(buildPlacementGuideCatalog({...installed,subwooferInstances:rear},physics),4,{});
    assert.ok(r.keys.includes(moved.current.key)); // preprepared exact physical variant
    assert.deepEqual(geometry(moved.current.sources),geometry(bassInputAdapter(rear)));
  }
  const newHeight={...installed,subwooferInstances:installed.subwooferInstances.map((i,n)=>n?i:{...i,bottomHeightM:.9})};
  assert.notEqual(resolvePlacementGuide(buildPlacementGuideCatalog(newHeight,physics),4,{}).current.key,r.current.key);
  assert.equal(buildPlacementGuideCatalog({...installed,subwooferInstances:[{...installed.subwooferInstances[0],model:'UNKNOWN'}]},physics),null);
});
test('UAT-01 floor plan: each rear preset produces a distinct completed 20–120 Hz field',()=>{
  const roomDims={widthM:5,lengthM:6,heightM:2.4};
  const catalog=buildPlacementGuideCatalog({...empty,roomDims},physics);
  const fields=['quarter','third','corners'].map(rear=>{
    const pick={location:'both',front:'quarter',rear};
    const {current}=resolvePlacementGuide(catalog,4,{4:pick});
    assert.deepEqual(current.layout,pick);
    const setup=JSON.parse(current.key);
    let final;
    for(const pass of guideGrid(setup,prepareGuide(setup))) if(pass?.complete) final=pass;
    assert.ok(final.standard.values.some(value=>value>=4));
    return final.standard.values;
  });
  for(let i=0;i<fields.length;i++) for(let j=0;j<i;j++) assert.notDeepEqual(fields[i],fields[j]);
});

test('faster prepared guide agrees with the independent canonical Layout assessment',()=>{
  const c=buildPlacementGuideCatalog(installed,physics);const setup=JSON.parse(c.current.key);
  const listeners=[{x:1.04,y:.8,z:1.2},{x:5.05,y:4.31,z:1.2},{x:4.45,y:3.9,z:1.34},{x:7.6,y:6.25,z:1.2}];
  const reference=computeNormalizedRoomTransfer({...setup,seatingPositions:listeners,pointsPerOctave:STAGE1_REFINEMENT_POINTS_PER_OCTAVE,useExactPreviewBatch:false});
  assert.equal(reference.status,'complete');assert.equal(reference.seatCurves.length,listeners.length);
  const actual=prepareGuide(setup)(listeners);
  reference.seatCurves.forEach(({responseData},i)=>{
    const events=detectBroadCancellations(responseData);
    for(const band of ['standard','focus']){
      const matches=events.filter(e=>cancellationInBand(e,CANCELLATION_BANDS[band]));
      const expected=Math.max(0,...matches.map(e=>Math.min(30,9+e.depthDb-PRIMARY_NULL_DEEP_DB)));
      assert.equal(actual[i][band]>0,expected>0);
      assert.ok(Math.abs(actual[i][band]-expected)<1e-8);
    }
  });
});