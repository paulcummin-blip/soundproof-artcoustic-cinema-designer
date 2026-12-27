// Offline SEAT-08E comparison. No project access. Run with --import ./test/_alias-register.mjs and an output JSON path.
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {fixture,placement} from './compare.mjs';
import {prepareGuide,guideGrid} from '@/components/room/bass/seatingGuide/guideField';
import {assessCurve,driveReference} from '@/components/room/bass/seatingGuide/guideAssessment';
import {computeNormalizedRoomTransfer} from '@/components/room/bass/normalizedRoomTransferEngine';
import {DEFAULT_BEST_SUB_LAYOUT_PHYSICS as physicsOptions} from '@/components/room/bass/best-layout/bestSubLayoutPhysicsSnapshot';
import {qualifyStage1Response,bestAvailableScore,compareBestAvailable} from '@/components/room/bass/stage1/stage1AcousticQualification';
import {applyBassSmoothing} from '@/components/room/bass/bassGraphSmoothing';

// Lock the same moves for all quantities after inspecting the initial Guide transects.
const cinemas = [[3,[3.5],[3.1]], [5,[3.31,5.04],[3.31,5.44]], [6,[3,4.6,6.2],[3,4.3,6]]];
const bands=['standard','focus'];
function layout(n,ys) {
  const {room}=fixture(n,'eight'), m=n===3?5:4, main=n===6?1:0;
  const rsp={id:'rsp',__isSyntheticRsp:true,x:room.widthM/2,y:ys[main],z:1.2+main*.15};
  const seats=ys.flatMap((y,r)=>Array.from({length:m},(_,i)=>({id:`row${r+1}_${i+1}`,x:rsp.x+(i-(m-1)/2)*.8,y,z:1.2+r*.15,earHeightM:1.2+r*.15,rowNumber:r+1,priority:(m===5?i>0&&i<4:r===main)?'primary':'secondary'})));
  return {room,seats:[rsp,...seats]};
}
const cache=new Map();
async function assess(input,quantity,after){
  const {room,seats,sources,status,id,electronic,reason,evidence,arrangements}=await placement(input,quantity);
  const [rspPosition,...seatingPositions]=seats;
  const setup={roomDims:room,subsForSimulation:sources,physicsOptions,z:seatingPositions[0].z};
  const raw=pointsPerOctave=>computeNormalizedRoomTransfer({...setup,rspPosition,seatingPositions,pointsPerOctave,useExactPreviewBatch:false});
  const refined=raw(evidence.ppo);
  const qual=qualifyStage1Response({rspCurve:refined.rspCurve,seatCurves:refined.seatCurves,seatingPositions,key:evidence.key});
  assert.equal(qual.status,status==='recommended'?'qualifies':'does_not_qualify');
  const full=raw(96),ref=driveReference(sources,full.normalizationReference.sourceCurveDb);
  const evaluate=prepareGuide(setup),depths=evaluate(seatingPositions);
  assert.equal(full.seatCurves.length,seatingPositions.length);
  const frequencies=full.seatCurves.map(({responseData,originalSeatId},i)=>{
    assert.equal(originalSeatId,seatingPositions[i].id);
    assert.deepEqual(assessCurve(responseData,ref),depths[i]);
    const expected=evidence.seatCurves[i]; assert.equal(expected.originalSeatId,originalSeatId);
    for(const point of expected.responseData){
      const sample=responseData.find(p=>Math.abs(p.frequency-point.frequency)<1e-5);
      assert.ok(sample && Math.abs(sample.spl-point.spl)<1e-6,'Stage 1 retained response mismatch');
    }
    return applyBassSmoothing(responseData,'third').filter(p=>p.frequency>=20&&p.frequency<=120).reduce((a,b)=>a.spl<b.spl?a:b).frequency;
  });
  const key=JSON.stringify(setup);
  if(!cache.has(key)){
    let map; for(const field of guideGrid(setup,evaluate)) if(field) map=field;
    assert.ok(map.complete);
    cache.set(key,Object.fromEntries(bands.map(b=>[b,{...map[b],values:Array.from(map[b].values)}])));
  }
  const moved=after?evaluate(after.seats.slice(1)):null;
  const ys=[...new Set(seatingPositions.map(s=>s.y))];
  const freedom=ys.map((y,r)=>{
    const row=seatingPositions.filter(s=>s.rowNumber===r+1);
    const positions=Array.from({length:13},(_,i)=>+(y+(i-6)*.1).toFixed(3)).filter(v=>v>=1 && v<=room.lengthM-1 && ys.every((other,i)=>i===r||Math.abs(v-other)>=1.3-1e-8));
    const values=evaluate(positions.flatMap(v=>row.map(s=>({...s,y:v,id:`${s.id}_${v}`}))));
    const clear=Object.fromEntries(bands.map(b=>[b,positions.filter((v,i)=>values.slice(i*row.length,(i+1)*row.length).every(p=>p[b]<4))]));
    return {positions,clear};
  });
  const out={room,quantity,id,arrangements,status,electronic,reason,sources,rspPosition,seatingPositions,depths,frequencies,moved,freedom,map:cache.get(key),score:bestAvailableScore(qual),p19:qual.p19,p20:qual.p20,failures:qual.failures.map(f=>f.group),ppo:evidence.ppo};
  console.log(room.id,quantity,id,status,reason,qual.failures.map(f=>f.group).join(','),[qual.p19.deviationDb,out.score.primary,out.score.secondary].map(v=>Math.round(v)).join('/'),bands.map(b=>depths.map(d=>d[b]).join(',')).join(' | '));
  return out;
}
const data=[];
for(const [n,before,after] of cinemas){
  const initial=layout(n,before), revised=layout(n,after);
  const result={n,before,after};
  for(const [label,input] of [['initial',initial],['revised',revised]]){
    const entries=[];
    for(const q of [1,2,4])entries.push(await assess(input,q,label==='initial'?revised:null));
    const passed=entries.filter(e=>e.status==='recommended');
    result[label]={entries,leading:[...(passed.length?passed:entries)].sort((a,b)=>compareBestAvailable(a.score,b.score))[0].quantity};
  }
  data.push(result);
}
const alternative=[];
for(const q of [1,2,4]) alternative.push(await assess(layout(5,[3.11,4.64]),q,null));
data[1].alternative={entries:alternative,leading:[...alternative].sort((a,b)=>compareBestAvailable(a.score,b.score))[0].quantity};
writeFileSync(process.argv[2],JSON.stringify(data));