import test from 'node:test';
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {guideListeners,listeningHeights,heightFieldKey,heightFieldRequests,heightRegions,heightSelection} from '@/components/room/bass/seatingGuide/heightAwareGuide';
import {paintHeightAwareGuide,guidePixelSignificant} from '@/components/room/bass/seatingGuide/heightAwareGuidePaint';
import {paintGuide} from '@/components/room/bass/seatingGuide/guidePaint';
import {prepareGuide,guideGrid} from '@/components/room/bass/seatingGuide/guideField';
import {buildPlacementGuideCatalog,resolvePlacementGuide} from '@/components/room/bass/seatingGuide/placementGuideCatalog';
import {DEFAULT_BEST_SUB_LAYOUT_PHYSICS as physicsOptions} from '@/components/room/bass/best-layout/bestSubLayoutPhysicsSnapshot';
import {prepareStage1Context,evaluateCandidate} from '@/components/room/bass/stage1/stage1CandidateEvaluation';
import {cancellationInBand,CANCELLATION_BANDS} from '@/components/room/bass/bda/stage1PrimaryNullMarkers';

const row=(xs,y,z,r)=>xs.map((x,i)=>({id:'R'+r+'S'+(i+1),x,y,z,rowNumber:r,platformHeightM:z-1.2,priority:i===1?'primary':'secondary'}));
const setup=(roomDims,front=.25,rear=1/3)=>{
  const context=prepareStage1Context({roomDims,physicsOptions,seatingPositions:[],rspPosition:{x:roomDims.widthM/2,y:roomDims.lengthM/2,z:1.2}});
  const pair=(x,y)=>[x,1-x].map(xNorm=>({xNorm,yNorm:y}));
  const sources=[...pair(front,0),...(rear==null?[]:pair(rear,1))];
  return {roomDims,z:1.2,physicsOptions,subsForSimulation:sources.map((s,i)=>({id:String(i),...context.installation.centre(s),tuning:{gainDb:0,delayMs:0,polarity:1,phaseControlDeg:0}})),sources};
};
const render=(fn,f,w,h)=>{let data;fn(f,{createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),putImageData:image=>{data=image.data;}},w,h);return data;};
const display=(pixels,p,w,h,room)=>guidePixelSignificant(pixels,(Math.round(p.y/room.lengthM*(h-1))*w+Math.round(p.x/room.widthM*(w-1)))*4);
const counts=(actual,expected)=>({missed:expected.filter((v,i)=>v&&!actual[i]).length,extra:expected.filter((v,i)=>!v&&actual[i]).length});

test('authoritative absolute seat heights, custom values, coincident heights and platform edits',()=>{
  const seats=[...row([1,2],3,1.2,1),...row([1,2],5,1.6,2),...row([1,2],7,2,3)];
  const p=guideListeners(seats,[1.2,1.6,2]);
  assert.deepEqual(listeningHeights(p,[],2.7),[1.2,1.6,2]);
  assert.deepEqual(guideListeners(seats.map(s=>({...s,platformHeightM:.9})),[]),p);
  assert.deepEqual(listeningHeights(guideListeners(seats.map(s=>({...s,z:1.42}))),[],2.7),[1.42]);
  assert.deepEqual(guideListeners([{x:1,y:2,rowNumber:2}], [1.2,1.63]),[{x:1,y:2,z:1.63}]);
  assert.deepEqual(listeningHeights([{x:1,y:2,z:3}],[],2.7),[]);
  assert.deepEqual(listeningHeights([], [1.37],2.7),[1.37]);
  assert.deepEqual(listeningHeights([], [],2.7),[1.2]);
});
test('actual height is a physical cache key; no XY/priority/band dependence or 39×height explosion',()=>{
  const roomDims={widthM:5,lengthM:6.2,heightM:2.5};
  const state={roomDims,isProjectHydrationReady:true,subwooferInstancesStatus:'valid',subwooferInstances:[]};
  const c=buildPlacementGuideCatalog(state,physicsOptions),r=resolvePlacementGuide(c,4,{});
  const heights=[1.2,1.6,2],plan=heightFieldRequests(r.current.key,r.standard?.key,r.keys,heights);
  assert.equal(heightFieldKey(r.current.key,1.2),r.current.key);
  assert.equal(JSON.parse(heightFieldKey(r.current.key,1.6)).z,1.6);
  assert.ok(plan.active.length+plan.background.length<=49);
  const before=heightFieldRequests(r.current.key,r.standard?.key,r.keys,[1.2,1.6]);
  const after=heightFieldRequests(r.current.key,r.standard?.key,r.keys,[1.2,1.7]);
  assert.ok(before.active.filter(k=>JSON.parse(k).z===1.2).every(k=>after.active.includes(k)));
  const a=guideListeners(row([1,2],3,1.6,1));
  const b=guideListeners(a.map(p=>({...p,x:p.x+.3,y:p.y+.4})));
  assert.deepEqual(listeningHeights(a,[],2.5),listeningHeights(b,[],2.5));
  const changed=JSON.stringify({...JSON.parse(r.current.key),roomDims:{...roomDims,widthM:5.1}});
  assert.notEqual(heightFieldKey(changed,1.6),heightFieldKey(r.current.key,1.6));
});
test('regions select exact row or irregular seat height, not worst or mean; boundaries local',()=>{
  const seats=[...row([1,2],3,1.2,1),...row([1,2],5,1.6,2),...row([1,2],7,2,3)];
  for(const p of seats){const v=heightSelection(heightRegions(seats,[1.2,1.6,2]),p.x,p.y);assert.equal(v.z,p.z);assert.equal(v.blend,0);}
  const mixed=[{x:1,y:3,z:1.2},{x:2,y:3,z:1.6}];
  for(const p of mixed)assert.equal(heightSelection(heightRegions(mixed,[1.2,1.6]),p.x,p.y).z,p.z);
  const staggered=seats.map((p,i)=>({...p,y:i===0?p.y+.25:p.y}));
  const staggeredRegions=heightRegions(staggered,[1.2,1.6,2],staggered.map(p=>p.rowNumber));
  assert.equal(staggeredRegions.straight,false);
  for(const p of staggered)assert.equal(heightSelection(staggeredRegions,p.x,p.y).z,p.z);
  const moved=seats.map(p=>({...p,y:p.y-.4}));
  for(const p of moved)assert.equal(heightSelection(heightRegions(moved,[1.2,1.6,2]),p.x,p.y).z,p.z);
});
test('single-height rendering preserves the original raster when exact evidence agrees',()=>{
  const field={width:5,length:6,nx:2,ny:2,values:Float64Array.from([0,4,10,0,5,20,9,15,30])};
  const f={width:5,length:6,planes:[{z:1.2,field}],regions:heightRegions([],[1.2]),seats:[]};
  assert.deepEqual(render(paintHeightAwareGuide,f,101,121),render(paintGuide,field,101,121));
});
test('rendered field preserves significant and clear exact positions, including between grid nodes',()=>{
  const seats=[{x:1,y:2,z:1.2,score:0},{x:2,y:4,z:1.6,score:17},{x:3,y:4,z:1.6,score:0}];
  const f=(score)=>({width:5,length:6,nx:2,ny:2,values:new Float64Array(9).fill(score)});
  const field={width:5,length:6,planes:[{z:1.2,field:f(12)},{z:1.6,field:f(0)}],regions:heightRegions(seats,[1.2,1.6]),seats};
  for(const [w,h] of [[101,121],[501,601]]){
    const data=render(paintHeightAwareGuide,field,w,h);
    assert.deepEqual(seats.map(p=>display(data,p,w,h,{widthM:5,lengthM:6})),[false,true,false]);
  }
});

function audit(label,roomDims,seats,front,rear) {
  const input=setup(roomDims,front,rear),evaluate=prepareGuide(input);
  const p=guideListeners(seats),heights=listeningHeights(p,[],roomDims.heightM);
  const actual=evaluate(p),fixed=evaluate(p.map(s=>({...s,z:1.2})));
  const fields=new Map(),timings=[];
  for(const z of new Set([1.2,...heights])){
    const start=performance.now();let first=null,f;
    for(const pass of guideGrid({...input,z},evaluate))if(pass){if(first===null)first=performance.now()-start;f=pass;}
    fields.set(z,f);timings.push({z,firstMs:Math.round(first),totalMs:Math.round(performance.now()-start)});
  }
  const w=Math.round(roomDims.widthM*100),h=Math.round(roomDims.lengthM*100),results={};
  for(const band of ['focus','standard']){
    const expected=actual.map(s=>s[band]>=9),oldExact=fixed.map(s=>s[band]>=9);
    const start=performance.now(),old=render(paintGuide,fields.get(1.2)[band],w,h),beforeMs=performance.now()-start;
    const desc={width:roomDims.widthM,length:roomDims.lengthM,planes:heights.map(z=>({z,field:fields.get(z)[band]})),regions:heightRegions(p,heights),seats:p.map((s,i)=>({...s,score:actual[i][band]}))};
    const t=performance.now(),rendered=render(paintHeightAwareGuide,desc,w,h),renderMs=performance.now()-t;
    const moved=p.map(s=>({...s,y:s.y-.15})),moveExact=evaluate(moved),t2=performance.now();
    const movedRendered=render(paintHeightAwareGuide,{...desc,regions:heightRegions(moved,heights),seats:moved.map((s,i)=>({...s,score:moveExact[i][band]}))},w,h);
    const cachedMs=performance.now()-t2;
    const movedResult=counts(moved.map(s=>display(movedRendered,s,w,h,roomDims)),moveExact.map(s=>s[band]>=9));
    const after=counts(p.map(s=>display(rendered,s,w,h,roomDims)),expected);
    assert.deepEqual(after,{missed:0,extra:0});assert.deepEqual(movedResult,{missed:0,extra:0});
    results[band]={actual:expected.filter(Boolean).length,fixedExact:counts(oldExact,expected),oldRendered:counts(p.map(s=>display(old,s,w,h,roomDims)),expected),newRendered:after,oldPaintMs:+beforeMs.toFixed(1),newPaintMs:+renderMs.toFixed(1),cachedMoveMs:+cachedMs.toFixed(1)};
  }
  console.log('UAT09B',JSON.stringify({label,seats:p.length,heights,timings,results}));
  return {actual,input};
}
const seven=[...row([1.9,2.5,3.1],3.23,1.2,1),...row([1.6,2.2,2.8,3.4],5.03,1.6,2)];
test('actual acoustic fields and rendered pixels: raised seven-seat cinema, both arrangements and bands',()=>{
  const roomDims={widthM:5,lengthM:6.2,heightM:2.5};
  for(const [label,front,rear] of [['two front quarters',.25,null],['four front thirds/rear quarters',1/3,.25]]){
    const {actual,input}=audit(label,roomDims,seven,front,rear);
    const context=prepareStage1Context({roomDims,physicsOptions,seatingPositions:seven,rspPosition:{x:2.5,y:3.23,z:1.2}});
    const candidate=evaluateCandidate({id:label,familyId:rear==null?'C_FRONT_PAIR':'RP22_C',sources:input.sources},context,{pointsPerOctave:32,returnResponseEvidence:true});
    for(const [band,selected] of [['focus',CANCELLATION_BANDS.focus],['standard',CANCELLATION_BANDS.standard]])
      assert.deepEqual(actual.map(s=>s[band]>=9),seven.map(s=>candidate.preliminaryAcoustics.occupied.some(e=>e.seatId===s.id&&cancellationInBand(e,selected))));
  }
});
test('actual acoustic fields and rendered pixels: single custom, identical rows and multiple tiers',()=>{
  const fixtures=[
    ['flat 120',{widthM:5,lengthM:6,heightM:2.4},[1.2]],
    ['custom 110',{widthM:5,lengthM:6,heightM:2.4},[1.1]],
    ['identical two rows',{widthM:5.5,lengthM:7.2,heightM:2.7},[1.2,1.2]],
    ['two tiers',{widthM:5.5,lengthM:7.2,heightM:2.7},[1.2,1.6]],
    ['three tiers',{widthM:6.5,lengthM:8,heightM:2.7},[1.2,1.6,2]]
  ];
  for(const [label,room,heights] of fixtures){
    const seats=heights.flatMap((z,i)=>row([-1,-.5,0,.5,1].map(x=>x+room.widthM/2),room.lengthM*(.46+.18*i),z,i+1));
    audit(label,room,seats,.25,1/3);
  }
});
