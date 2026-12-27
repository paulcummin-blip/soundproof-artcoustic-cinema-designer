// Offline regression, no project reads or writes. Existing SEAT-03 inputs
// and Stage 1 selection including its neutral fallback. Not live V2 or REW.
import assert from 'node:assert/strict';
import {fixture,placement} from './compare.mjs';
import {prepareGuide,guideGrid} from '@/components/room/bass/seatingGuide/guideField';
import {driveReference,assessCurve} from '@/components/room/bass/seatingGuide/guideAssessment';
import {computeNormalizedRoomTransfer} from '@/components/room/bass/normalizedRoomTransferEngine';
import {DEFAULT_BEST_SUB_LAYOUT_PHYSICS as physicsOptions} from '@/components/room/bass/best-layout/bestSubLayoutPhysicsSnapshot';

const plan=process.env.SEAT_PLAN==='three'?'three':'eight';
const rooms=process.argv.slice(2).map(Number);
for (const n of rooms.length ? rooms : [1,2,3,4,5,6]) {
  for (const count of [1,2,4]) {
    const c=await placement(fixture(n,plan),count);
    const setup={roomDims:c.room,subsForSimulation:c.sources,physicsOptions,z:1.2};
    const before=JSON.stringify(setup),t=Date.now(),evaluate=prepareGuide(setup);
    let map;
    for (const field of guideGrid(setup,evaluate)) if(field) map=field;
    const elapsed=Date.now()-t;
    assert.ok(map.complete);
    const seats=c.seats.slice(1), size=seats.length;
    const probes=[0,-0.5,0.5].flatMap(dy=>seats.map(({x,y,z})=>({x,y:y+dy,z})));
    const {nx,ny,width,length}=map.standard;
    const indices=[0,1,2,3,4].map(i=>Math.floor((i+1)*nx/6)+(nx+1)*Math.floor((5-i)*ny/6));
    for(const i of indices) probes.push({x:i%(nx+1)*width/nx,y:Math.floor(i/(nx+1))*length/ny,z:setup.z});
    const actual=evaluate(probes);
    const raw=computeNormalizedRoomTransfer({...setup,seatingPositions:probes,pointsPerOctave:96,useExactPreviewBatch:false});
    const ref=driveReference(c.sources,raw.normalizationReference.sourceCurveDb);
    const expected=raw.seatCurves.map(s=>assessCurve(s.responseData,ref));
    assert.deepEqual(actual,expected);
    assert.equal(JSON.stringify(setup),before);
    const summary={};
    for(const range of ['standard','focus']){
      const a=map[range].values;
      indices.forEach((index,i)=>assert.equal(a[index],expected[i+size*3][range]));
      const moves=actual.slice(size,size*3).map((p,i)=>p[range]-actual[i%size][range]);
      summary[range]={range:[Math.min(...a),Math.max(...a)],red:a.filter(x=>x>=6).length,deep:a.filter(x=>x>=10).length,
        seats:actual.slice(0,size).map(p=>p[range]),improve:moves.filter(x=>x<0).length,worse:moves.filter(x=>x>0).length};
    }
    console.log(JSON.stringify({n,plan,count,tuned:c.electronic,reason:c.reason,status:c.status,elapsed,nodes:map.standard.values.length,...summary}));
  }
}