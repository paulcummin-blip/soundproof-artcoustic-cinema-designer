import test from 'node:test';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import React from 'react';
import TestRenderer,{act} from 'react-test-renderer';
import { screenViewingRows,screenViewingMetrics,suggestScreenSizes } from '@/components/room/screenRecommendations';
import ScreenSizeRecommendations from '@/components/room/ScreenSizeRecommendations';
import { rp23LevelForAngleDeg, rp23DisplayAngleDeg } from '@/components/utils/viewingAngleUtils';
import { resolveScreenFrameGeometry,screenFrameRoomFit } from '@/components/models/screen/screenFrameGeometry';
import { resolveDefaultRsp } from '@/components/room/seating/defaultSeatingAuthority';
import { useScreenSizeReposition } from '@/components/hooks/useScreenSizeReposition';
import { useSeatingRebuild } from '@/components/hooks/useSeatingRebuild';
globalThis.window={location:{pathname:'/',search:''},addEventListener(){},removeEventListener(){}};
const planeM=.2, room={width:7,height:4,length:9};
const base={visibleWidthInches:140,aspectRatio:'2.35:1',heightFromFloorM:.5,borderThicknessM:.08};
const seatsAt=(ds,pri=[],source='user')=>ds.flatMap((d,i)=>[2.9,3.5,4.1].map((x,j)=>({id:'r'+(i+1)+'s'+(j+1),rowNumber:i+1,x,y:d+planeM,z:1.2+i*.3,priority:pri.includes(i+1)?'primary':'secondary',positionSource:source})));
const calc=(distances,{screen=base,dimensions=room,primary=[]}={})=>suggestScreenSizes({screen,rows:screenViewingRows(seatsAt(distances,primary)),planeM,room:dimensions});
function check(label,distances,expect,overrides={}) {
 const r=calc(distances,overrides); assert.ok(r); assert.ok(r.options.length<=3);
 for(const o of r.options) {
  assert.ok(o.fits);
  assert.ok(screenFrameRoomFit(o.frame,(overrides.dimensions||room).height).fits);
  assert.ok(o.frame.overallWidthM<=(overrides.dimensions||room).width+1e-9);
  for(let i=0;i<distances.length;i++) {
   const raw=2*Math.atan(o.frame.viewableWidthM/2/distances[i])*180/Math.PI;
   assert.equal(o.rows[i].level,rp23LevelForAngleDeg(raw));
   assert.equal(o.rows[i].displayHorizontal,rp23DisplayAngleDeg(raw));
  }
  assert.equal(new Set(r.options.map(v=>v.levels.join(','))).size,r.options.length);
 }
 assert.deepEqual(r.options[0]?.levels,expect);
 console.log(label+': '+r.current.label+' '+r.current.levels.join('/')+' -> '+r.options.map(o=>o.label+' '+o.levels.join('/')+' ('+o.rows.map(x=>x.displayHorizontal+'°').join('/')+')').join('; '));
 return r;
}
test('477 cm reference and one row, pure same RP23 authority',()=>{
 const r=check('477 cm',[4.77],[4],{screen:{...base,visibleWidthInches:160}});
 assert.equal(r.current.levels[0],3); assert.equal(r.options[0].widthInches,210);
 assert.ok(Math.abs(r.options[0].rows[0].rawHorizontalAngle-58.4208)<.001);
 assert.ok(Math.abs(2*4.77*Math.tan(57.5*Math.PI/360)/.0254-206.056)<.001);
});
test('two / three / four row, exact geometric midpoint; all L4 achievable',()=>{
 const two=check('2 rows',[3.6,4.5],[4,4]); assert.equal(two.options[0].widthInches,170);
 const three=check('3 rows',[3.8,4.2,4.6],[4,4,4]); assert.equal(three.options[0].widthInches,180);
 const four=check('4 rows',[3.8,4.5,5.2,5.9],[4,4,4,3]); assert.equal(four.options[0].widthInches,190);
 assert.ok(Math.abs(four.options[0].referenceAngle-2*Math.atan(four.options[0].frame.viewableWidthM/2/4.85)*180/Math.PI)<1e-9);
});
test('avoid L2 even when another profile has additional L4; mixed and unavoidable grades',()=>{
 check('L3 floor',[3.2,4.2,5.2],[3,4,3]);
 const low=check('unavoidable L2',[2,3.5],[2,4]); assert.deepEqual(low.options.map(o=>o.levels),[[2,4],[4,2]]);
 check('primary front',[2,3.5],[4,2],{primary:[1]});
 check('primary back',[2,3.5],[2,4],{primary:[2]});
});
test('current optimum, height ceiling, width wall and no feasible dimensions',()=>{
 const opt=check('already optimal',[4.77],[4],{screen:{...base,visibleWidthInches:210}});
 assert.equal(opt.optimal,true); assert.ok(opt.options[0].current);
 check('height fit',[4.77],[3],{dimensions:{...room,height:2.35}});
 check('width fit',[4.77],[3],{dimensions:{...room,width:4.5}});
 const impossible=calc([4.77],{dimensions:{...room,width:1}}); assert.equal(impossible.options.length,0);
});
test('preserve aspect ratios, border, installation and valid manual override',()=>{
 const ar=check('16:9',[4.77],[4],{screen:{...base,aspectRatio:'16:9'},dimensions:{...room,height:4.5}});
 assert.equal(ar.options[0].screen.aspectRatio,'16:9');
 for(const o of ar.options) {assert.equal(o.screen.borderThicknessM,base.borderThicknessM);assert.equal(o.screen.heightFromFloorM,base.heightFromFloorM);}
 const manual={...base,manualSize:{enabled:true,mode:'wh',widthM:3.556,heightM:1.5,displayType:'projector_screen'}};
 const r=check('manual WH',[4.77],[4],{screen:manual});
 for(const o of r.options) {assert.equal(o.screen.manualSize.enabled,true);assert.equal(o.screen.manualSize.mode,'wh');assert.ok(Math.abs(o.frame.viewableWidthM/o.frame.viewableHeightM-3.556/1.5)<1e-9);}
 const diag={...base,manualSize:{enabled:true,mode:'diagonal',diagonalInches:140,aspect:'Custom',customAspectW:2.35,customAspectH:1,displayType:'projector_screen'}};
 const d=check('manual diagonal',[4.77],[4],{screen:diag});
 assert.equal(d.options[0].screen.manualSize.aspect,'Custom');
 assert.equal(d.options[0].screen.manualSize.customAspectW,2.35);
});
test('TV catalogue and hand-entered manual TV stays TV',()=>{
 const screen={...base,aspectRatio:'16:9',tvPresetKey:'tv65',tvWidthMm:1411,borderThicknessM:.005};
 const r=check('TV preset',[1.8],[4],{screen});
 assert.match(r.options[0].label,/TV/); assert.ok(r.options.every(o=>o.screen.tvPresetKey));
 assert.equal(r.options[0].screen.aspectRatio,'16:9');
});
test('local calculation speed and no mutation of input',()=>{
 const screen=structuredClone(base),seats=seatsAt([3.8,4.5,5.2,5.9]),rows=screenViewingRows(seats),previous=JSON.stringify([screen,rows,room]);
 const args={screen,rows,planeM,room}; const expected=suggestScreenSizes(args);
 const t0=performance.now();for(let i=0;i<500;i++)assert.deepEqual(suggestScreenSizes(args),expected);
 const per=(performance.now()-t0)/500;
 console.log('500 four-row candidate evaluations: '+per.toFixed(3)+' ms/each (includes deep equality)');
 assert.equal(JSON.stringify([screen,rows,room]),previous);assert.ok(per<25);
});
const geo=s=>s.map(({id,x,y,z,rowNumber,priority})=>({id,x,y,z,rowNumber,priority}));
function open(saved,{epoch=0}={}) {
 const state={isHydrated:true,isProjectHydrationReady:true,activeVersionId:'v',screenFrontPlaneM:planeM,roomElements:[],...structuredClone(saved)};
 const writes={};
 for(const k of ['screen','seatingPositions','rowCentersM','mlpY_m','rspMode','manualRspX_m','manualRspY_m','designatedRspSeatId','seatingBlockOffset']) {
  state['set'+k[0].toUpperCase()+k.slice(1)]=next=>{writes[k]=(writes[k]||0)+1;state[k]=typeof next==='function'?next(state[k]):next};
 }
 const fixed={current:null},loaded={current:0},reset={current:false};let api;
 function Harness(){
  api=useScreenSizeReposition({appState:state,roomLengthM:room.length,roomWidthM:room.width,reference:'front',fixedScreenSeatsRef:fixed,seatingConfigEpoch:epoch});
  useSeatingRebuild({appState:state,resolvedProjectId:'p',loadState:{phase:'loaded'},seatingConfigEpoch:epoch,seatingLoadedEpochRef:loaded,didUserRequestResetRef:reset,screenRepositionRef:api.screenRepositionRef,fixedScreenSeatsRef:fixed,seatingArrangementBasis:'front',_seatsPerRowByRow:state.rows,_seatingRows:state.rows.length,_seatSpacing:.6,_rowSpacingM:1.8,stableDimensions:{width:room.width,length:room.length}});
  return null;
 }
 let renderer; act(()=>{renderer=TestRenderer.create(React.createElement(Harness))});
 const render=()=>act(()=>renderer.update(React.createElement(Harness)));
 const apply=(screen,preserveSeating=true)=>{act(()=>api.setScreenGuarded(screen,preserveSeating?{preserveSeating:true}:{}));render();render()};
 const snapshot=()=>Object.fromEntries(Object.entries(state).filter(([k])=>!k.startsWith('set')));
 const dispose=()=>act(()=>renderer.unmount());
 return {state,writes,render,apply,snapshot,dispose};
}
function saved(distances,{source='user',mode='auto_from_screen',primary=[1],screen=base}={}){
 const s=seatsAt(distances,primary,source);
 return {screen,seatingPositions:s,rowCentersM:distances.map(d=>d+planeM),rows:distances.map(()=>3),rspMode:mode,mlpY_m:3.1,manualRspX_m:mode==='manual_position'?3.2:null,manualRspY_m:mode==='manual_position'?3.1:null,designatedRspSeatId:mode==='seat_bound'?s[0].id:null,seatingBlockOffset:distances[0]+planeM,subwoofers:[{x:1,y:.2,z:.6}],bassOptimisation:{completed:true,filters:[1,2,3]}};
}
test('apply each unavoidable L2 alternative, keep seats, row centres, settings; auto RSP exactly 57.5',()=>{
 const d=[2,3.5];const options=calc(d).options;
 for(const option of options) {
  const h=open(saved(d));const before=h.snapshot();h.apply(option.screen);
  assert.deepEqual(geo(h.state.seatingPositions),geo(before.seatingPositions));
  assert.deepEqual(h.state.rowCentersM,before.rowCentersM);assert.equal(h.state.seatingBlockOffset,before.seatingBlockOffset);
  assert.deepEqual(h.state.subwoofers,before.subwoofers);assert.deepEqual(h.state.bassOptimisation,before.bassOptimisation);
  assert.equal(h.state.screen.visibleWidthInches,option.screen.visibleWidthInches);
  const rsp=resolveDefaultRsp({screen:h.state.screen,screenFrontPlaneM:planeM,roomWidthM:room.width});
  assert.ok(Math.abs(rsp.y-h.state.mlpY_m)<=.001);
  console.log('Apply '+option.label+': seats '+JSON.stringify(geo(h.state.seatingPositions))+' unchanged; auto RSP '+before.mlpY_m+' -> '+h.state.mlpY_m);
  const cold=open(h.snapshot());cold.render();assert.deepEqual(geo(cold.state.seatingPositions),geo(before.seatingPositions));assert.deepEqual(cold.state.rowCentersM,before.rowCentersM);assert.equal(cold.state.mlpY_m,h.state.mlpY_m);cold.dispose();
  h.apply({...h.state.screen,visibleWidthInches:140},false);
  assert.notDeepEqual(geo(h.state.seatingPositions),geo(before.seatingPositions),'menu must still move seats');
  h.dispose();
 }
});
test('initial automatic layout stays fixed on explicit ADI Apply and restores on cold mount',()=>{
 const h=open(saved([3.6,4.5],{source:'auto'}));const before=geo(h.state.seatingPositions);
 h.apply({...base,visibleWidthInches:170});assert.deepEqual(geo(h.state.seatingPositions),before);
 assert.ok(h.state.seatingPositions.every(s=>s.positionSource==='user'));
 const cold=open(h.snapshot());assert.deepEqual(geo(cold.state.seatingPositions),before);
 cold.dispose();h.dispose();
});
test('manual and seat-bound RSP authority remains unchanged',()=>{
 for(const mode of ['manual_position','seat_bound']){
  const h=open(saved([3.6,4.5],{mode})),before=h.snapshot();
  h.apply({...base,visibleWidthInches:170});
  for(const key of ['rspMode','manualRspX_m','manualRspY_m','designatedRspSeatId','mlpY_m','rowCentersM'])assert.deepEqual(h.state[key],before[key]);
  assert.deepEqual(geo(h.state.seatingPositions),geo(before.seatingPositions));h.dispose();
 }
});
