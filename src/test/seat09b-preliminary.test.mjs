// Offline regression, synthetic SEAT-08E rooms. No project data or live UI.
import test from 'node:test';
import assert from 'node:assert/strict';
import { canPlanBass, guideInputs } from '@/components/room/bass/seatingGuide/guideInputs';
import { serializeProject } from '@/components/utils/serializeProject';
import { computeCommercialPriceBreakdown } from '@/components/pricing/commercialPriceBreakdown';
import { subwooferEntries } from '@/components/report/reportProductsSelected';
import snapshot from '@/components/roomdesigner/utils/buildEngineeringPublicationDesignState';
import { preliminaryPlacement, planningHeightM } from '@/components/room/bass/seatingGuide/preliminaryPlacement';
import { prepareGuide } from '@/components/room/bass/seatingGuide/guideField';
import { DEFAULT_BEST_SUB_LAYOUT_PHYSICS as physicsOptions } from '@/components/room/bass/best-layout/bestSubLayoutPhysicsSnapshot';
import { computeNormalizedRoomTransfer } from '@/components/room/bass/normalizedRoomTransferEngine';
import { assessCurve, driveReference } from '@/components/room/bass/seatingGuide/guideAssessment';

const empty = Object.freeze({isProjectHydrationReady:true,subwooferInstancesStatus:'valid',subwooferInstances:Object.freeze([])});
const authority = {normalizedPhysicsOptions:physicsOptions};
const rooms = [[5,6,2.4,[3.5]], [5.5,7.2,2.7,[3.31,5.04]], [6.5,8,2.7,[3,4.6,6.2]]];
function cinema([widthM,lengthM,heightM,rows],quantity) {
  const main = rows.length===3 ? 1 : 0;
  const n = rows.length===1 ? 5 : 4;
  const seatingPositions = rows.flatMap((y,r)=>Array.from({length:n},(_,i)=>({
    id:`row${r+1}_${i+1}`,rowNumber:r+1,x:widthM/2+(i-(n-1)/2)*0.8,y,z:1.2+0.15*r,
    priority:(n===5 ? i>0 && i<4 : r===main) ? 'primary' : 'secondary',
  })));
  const rspPosition = {id:'rsp',__isSyntheticRsp:true,x:widthM/2,y:rows[main],z:1.2+0.15*main};
  return {roomDims:{widthM,lengthM,heightM},screenWidthM:2.54,seatingPositions,rspPosition,quantity,physicsOptions};
}

test('preliminary sources are read-only and cannot override installed or incomplete designs',()=>{
  const {roomDims,seatingPositions}=cinema(rooms[0],2);
  assert.equal(planningHeightM,0.6);
  assert.ok(canPlanBass(empty));
  assert.ok(!canPlanBass({...empty,isProjectHydrationReady:false}));
  assert.ok(!canPlanBass({...empty,subwooferInstancesStatus:'error'}));
  const sources=[{id:'guide-1',x:1,y:0.1375,z:1.1,tuning:{gainDb:0,delayMs:0,polarity:1}}];
  const installed={id:'actual',legacyGroup:'front',model:'SUB2-12',enabled:true,position:{x:2,y:0.15},bottomHeightM:0.45,gainDb:-3,delayMs:5,polarity:-1,tuningSource:'v2-optimised'};
  const state={...empty,subwooferInstances:[installed]};
  const before=structuredClone(state);
  assert.ok(!canPlanBass(state));
  const read=s=>guideInputs(s,{...authority,autoAlignDelays:{actual:2}},roomDims,seatingPositions,sources);
  assert.equal(read(empty).subsForSimulation,sources);
  assert.deepEqual(read(state).subsForSimulation,[{id:'actual',x:2,y:0.15,z:0.7,tuning:{gainDb:-3,delayMs:5,phaseControlDeg:0,polarity:-1}}]);
  assert.equal(read({...state,subwooferInstances:[installed,{...installed,id:'missing',model:null}]}),null);
  assert.deepEqual(state,before);
});

test('narrow screen never puts a front cabinet outside it, or fabricates a layout',async()=>{
  const behind=(plan,width)=>plan.sources.filter(s=>s.z===1.1).every(s=>Math.abs(s.x-2.5)+0.3<=width/2+1e-9);
  const pair=await preliminaryPlacement({...cinema(rooms[0],2),screenWidthM:1.6});
  assert.ok(pair?.sources.length===2 && behind(pair,1.6));
  const rear=await preliminaryPlacement({...cinema(rooms[0],2),screenWidthM:1});
  assert.ok(behind(rear,1));
  assert.equal(await preliminaryPlacement({...cinema(rooms[0],4),screenWidthM:1}),null);
});

for(const room of rooms) test(`wall mounting, tuning and Guide parity in ${room[0]} m room`, async()=>{
  for(const q of [2,1,4]) {
    const input=cinema(room,q), before=structuredClone(input);
    const {roomDims,seatingPositions:seats}=input;
    const plan=await preliminaryPlacement(input);
    assert.deepEqual(input,before);
    assert.equal(plan.sources.length,q);
    if(q===4) assert.equal(plan.sources.filter(s=>s.z===1.1).length,2);
    for(const s of plan.sources) {
      assert.ok(!s.model && !s.modelKey);
      if(s.z===1.1) {assert.equal(s.y,0.1375); assert.ok(Math.abs(s.x-roomDims.widthM/2)+0.3<=1.27+1e-9);}
      else {assert.equal(s.z,0.4);assert.ok(Math.abs(s.y-roomDims.lengthM+0.1375)<1e-9);}
    }
    const design={...empty,roomDims,seatingPositions:seats,frontSubsCfg:{count:0},rearSubsCfg:{count:0},subwoofers:[]};
    const downstream=()=>({saved:serializeProject(design),engineering:snapshot({appState:design}),
      report:subwooferEntries(design),quote:computeCommercialPriceBreakdown({...design,priceListAvailable:true}).breakdown});
    const baseline=structuredClone(downstream());
    const setup=guideInputs(design,authority,roomDims,seats,plan.sources);
    const evaluate=prepareGuide(setup);
    const depths=evaluate(seats);
    const full=computeNormalizedRoomTransfer({...setup,seatingPositions:seats,rspPosition:input.rspPosition,pointsPerOctave:96,useExactPreviewBatch:false});
    const reference=driveReference(plan.sources,full.normalizationReference.sourceCurveDb);
    assert.deepEqual(depths,full.seatCurves.map(c=>assessCurve(c.responseData,reference)));
    const draft=seats.map((s,i)=>i? s : {...s,y:s.y+0.1});
    assert.deepEqual(guideInputs(empty,authority,roomDims,draft,plan.sources),setup);
    assert.deepEqual(evaluate(draft).slice(1),depths.slice(1));
    const after=downstream();
    assert.deepEqual(after,baseline);
    for(const list of [after.saved.subwooferInstances,after.engineering.subwooferInstances,after.report,after.quote]) assert.deepEqual(list,[]);
    const physical=plan.sources.map(({x,y},i)=>({id:`real-${i}`,position:{x,y},legacyGroup:y<1?'front':'rear',
      model:'SUB2-12',bottomHeightM:0.15,enabled:true,tuningSource:'v2-optimised',gainDb:-1,delayMs:3,polarity:1}));
    const specified={...design,subwooferInstances:physical};
    assert.equal(canPlanBass(specified),false);
    const installed=guideInputs(specified,authority,roomDims,seats,plan.sources);
    assert.ok(installed.subsForSimulation.every((s,i)=>s.id===physical[i].id && s.z===0.4 && s.tuning.delayMs===3));
    assert.deepEqual(serializeProject(specified).subwooferInstances,physical);
    console.log(seats.length,q,plan.status,plan.elapsedMs,depths.map(d=>d.standard).join(','),depths.map(d=>d.focus).join(','));
  }
});