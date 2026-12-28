import test from 'node:test';
import assert from 'node:assert/strict';
import {listeningArea,compareAreas} from '@/components/room/bass/seatingGuide/discoveryArea';
import {makeScreen,feasible} from '@/components/room/bass/seatingGuide/discoverySearch';
import {computeNormalizedRoomTransfer} from '@/components/room/bass/normalizedRoomTransferEngine';
import {applyBassSmoothing} from '@/components/room/bass/bassGraphSmoothing';
import {driveReference,guideDepth,CONSISTENCY_SAMPLE_STEP} from '@/components/room/bass/seatingGuide/guideAssessment';
import {watchDiscovery,getDiscovery} from '@/components/room/bass/seatingGuide/discoveryService';
import {wantFields} from '@/components/room/bass/seatingGuide/fieldService';
import {buildPlacementGuideCatalog} from '@/components/room/bass/seatingGuide/placementGuideCatalog';
import {DEFAULT_BEST_SUB_LAYOUT_PHYSICS as physics} from '@/components/room/bass/best-layout/bestSubLayoutPhysicsSnapshot';
const roomDims={widthM:5,lengthM:6,heightM:2.4};
const {entries}=buildPlacementGuideCatalog({roomDims,isProjectHydrationReady:true,subwooferInstancesStatus:'valid',subwooferInstances:[]},physics);
test('consistent rectangles exclude narrow pockets, deep losses, walls and cabinets',()=>{
  const field={width:5,length:6,nx:25,ny:30,values:new Float64Array(26*31).fill(3),sampleCount:1,spectra:new Float32Array(26*31).fill(95)};
  const z=listeningArea(field);
  assert.ok(Math.abs(z.width-3.8)<1e-6 && Math.abs(z.depth-4.2)<1e-6);
  assert.equal(listeningArea(field,[{x:2.35,y:0,width:.3,height:6}]).area,0);
  const split={...field,values:field.values.slice()};
  for(let i=12;i<split.values.length;i+=26)split.values[i]=9;
  assert.equal(listeningArea(split).area,0);
});
test('ties, negligible gains and zero baselines yield honest results',()=>{
  const area=area=>({zone:{area}});
  for(const gain of [-2,0,.25,.8])assert.equal(compareAreas(area(20),area(20+gain)).alternative,null);
  assert.equal(compareAreas(area(6),area(9)).percent,50);
  assert.equal(compareAreas(area(0),area(5)).percent,null);
});
test('four on the same wall and overlapping reference cabinets are excluded',()=>{
  const cabinet=(x,wall='rear')=>({rect:{x,y:0,width:.6,height:.255},wall});
  assert.equal(feasible([cabinet(0),cabinet(1),cabinet(2),cabinet(3)]),false);
  assert.equal(feasible([cabinet(0),cabinet(.35)]),false);
  assert.equal(feasible([cabinet(0),cabinet(1)]),true);
});
test('retired Discovery screen retains the frozen legacy drive-deficit assessment for 1, 2 and 4 neutral sources',()=>{
  const sources=entries.find(e=>e.quantity===4).sources;
  const screen=makeScreen(roomDims,physics,sources,1.2,()=>{});
  for(const ids of [[0],[0,3],[0,1,2,3]]) {
    const {values,nx,ny,width,length,spectra,sampleCount}=screen(ids);
    // Discovery is not mounted or scheduled since SEAT-16F. Leave its prior
    // specialised screen unchanged; SEAT-16G has a separate active Guide parity test.
    const subsForSimulation=ids.map(i=>sources[i]);
    const evaluate=positions=>{
      const result=computeNormalizedRoomTransfer({roomDims,physicsOptions:physics,subsForSimulation,seatingPositions:positions,listenerSelection:{mode:'all'},pointsPerOctave:96,useExactPreviewBatch:true});
      const reference=driveReference(subsForSimulation,result.normalizationReference.sourceCurveDb);
      return result.seatCurves.map(c=>{
        const bins=applyBassSmoothing(c.responseData,'third').filter(p=>p.frequency>=30&&p.frequency<=60);
        return {focus:guideDepth(reference-Math.min(...bins.map(p=>p.spl))),focusSamples:bins.filter((_,i)=>i%CONSISTENCY_SAMPLE_STEP===0).map(p=>p.spl)};
      });
    };
    const points=Array.from(values,(_,i)=>({x:i%(nx+1)*width/nx,y:Math.floor(i/(nx+1))*length/ny,z:1.2}));
    const expected=[];
    for(let i=0;i<points.length;i+=64)expected.push(...evaluate(points.slice(i,i+64),true));
    assert.deepEqual([...values],expected.map(v=>v.focus));
    assert.ok(expected.every((v,i)=>v.focusSamples.length===sampleCount&&v.focusSamples.every((s,f)=>Math.abs(s-spectra[i*sampleCount+f])<.0001)));
  }
});
test('wait for all standard maps, discard cancelled results and reuse only completed comparisons',()=>{
  const queue=[],discovery=[];
  globalThis.Worker=class {
    postMessage(msg) {
      if(msg.standards)discovery.push(this);
      else queue.push(()=>this.onmessage({data:{id:msg.id,values:msg.points.map(()=>({standard:1,focus:2}))}}));
    }
    terminate(){this.cancelled=true;}
  };
  Object.defineProperty(globalThis,'navigator',{value:{hardwareConcurrency:2},configurable:true});
  const keys=entries.map(e=>e.key);
  const cancel=watchDiscovery(keys);
  wantFields([],[...keys]);
  while(getDiscovery().ready<38)queue.shift()();
  assert.equal(discovery.length,0);
  while(queue.length)queue.shift()();
  assert.equal(discovery.length,1);
  cancel();
  discovery[0].onmessage({data:{phase:'complete'}});
  assert.equal(getDiscovery().phase,'idle');
  const stop=watchDiscovery(keys);
  assert.equal(discovery.length,2);
  discovery[1].onmessage({data:{phase:'complete',count:670}});
  stop();
  const end=watchDiscovery([...keys].reverse());
  assert.equal(discovery.length,2);
  assert.equal(getDiscovery().count,670);
  end();
});
