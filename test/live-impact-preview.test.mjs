import test from 'node:test';
import assert from 'node:assert/strict';
import { impactChanges } from '../src/components/room/impactChanges.js';
import { useLiveImpactBaseline } from '../src/components/room/rv/hooks/useLiveImpactBaseline.js';
import React from 'react';
import { create, act } from 'react-test-renderer';
globalThis.window ??= new EventTarget();
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
globalThis.__app={roomDims:{widthM:4.5,lengthM:6,heightM:2.4},speakerSystem:{dolbyLayout:'7.1.4'},getSpeakerVisibility:()=>true,getEffectiveSplInputs:()=>({powerW:100}),splConfig:{p13Mode:'minimum'}};
const {LiveImpactPreview}=await import('@/components/room/LiveImpactPreview');
const {default: Card}=await import('@/components/room/SeatingDragImpactCard');
const seats=[{id:'seat-r1-c1',x:2.25,y:3.4,z:1.2,row:1,column:1,priority:'primary'}];
const inputs={dimensions:{width:4.5,length:6,height:2.4,...__app.roomDims},mlpBasis:'front',mlpPointOverride:{x:2.25,y:3.4,z:1.2}, dolbyLayout:'7.1.4', aimState:__app, overheadState:{},screen:{visibleWidthInches:100},screenFrontPlaneM:0.2};
function draw(y=3.4,sy=3.4,kind='speaker',marker=null,baseline=null) {
  const speakers=[['FL',.4,.2],['FR',4.1,.2],['FC',2.25,.2],['SL',.1,y],['SR',4.4,y],['SBL',1.5,5.9],['SBR',3,5.9],['TFL',1,2,2.35],['TFR',3.5,2,2.35],['TRL',1,4.8,2.35],['TRR',3.5,4.8,2.35]].map(([role,x,y,z=1.2])=>({id:role,role,model:'evolve-3-1',position:{x,y,z}}));
  const draft={inputs,app:__app,speakers,seats:[{...seats[0],y:sy}],kind,marker,tick:[kind,y,sy,marker?.y].join('/')};
  return React.createElement(LiveImpactPreview,{draft,baseline,seatingPositions:seats,isActive:true});
}
const pause=()=>act(async()=>{await new Promise(resolve=>setTimeout(resolve,80))});
const value=tree=>tree.root.findByType(Card).props.live;

const at=(t,n)=>value(t).perSeatRp22[seats[0].id].rp22[n];
const text=t=>t.root.findAllByType('section').map(s=>s.findAllByType('strong').map(h=>h.children.join('')).join(' ')).join(' ');
test('several surround moves before release, latest sample wins and no saved geometry changes',async()=>{
  let t;
  await act(async()=>{t=create(draw())});
  const before=value(t);
  assert.equal(at(t,5).valueDeg,73);
  for (const [y,gap,grade] of [[2,106,1],[3,83,1],[4.25,51,3],[5,36,4]]) {
    await act(async()=>{t.update(draw(y,3.4,'speaker',null,before))});await pause();
    assert.equal(at(t,5).valueDeg,gap);
    assert.equal(at(t,5).level,grade);
    assert.match(text(t),/P5 Surround Gap/);
  }
  await act(async()=>{t.update(draw(3.5))});
  await act(async()=>{t.update(draw(4.25))});
  await pause();assert.equal(at(t,5).valueDeg,51);
  let fresh;await act(async()=>{fresh=create(draw(4.25))});
  assert.deepEqual(at(t,5),at(fresh,5));
  assert.equal(before.perSeatRp22[seats[0].id].rp22[5].valueDeg,73);
  await act(async()=>{t.update(draw(5))});await act(async()=>{t.unmount();fresh.unmount()});
});
test('seat moves change both surround gap and viewing angle before release',async()=>{
  let t;await act(async()=>{t=create(draw())});
  for (const [y,gap,angle] of [[2.8,60,52],[3.6,77,41],[4.4,88,34]]) {
    await act(async()=>{t.update(draw(3.4,y,'seat'))});await pause();
    assert.equal(at(t,5).valueDeg,gap);assert.equal(value(t).perSeatRp23[seats[0].id].displayDeg,angle);
  }
  await act(async()=>t.unmount());
});
test('the moving RSP updates the level reference',async()=>{
  let t;await act(async()=>{t=create(draw())});
  for (const [y,level] of [[2.5,4],[5,1]]) {
    await act(async()=>{t.update(draw(3.4,3.4,'mlpMarker',{x:2.25,y}))});await pause();
    assert.equal(at(t,6).level,level);
  }
  await act(async()=>t.unmount());
});
const places=[...seats,{id:'seat-r1-c2',priority:'secondary'}];
const metrics=(a,b,order=false)=>({perSeatRp22:Object.fromEntries((order?[1,0]:[0,1]).map(i=>[places[i].id,{rp22:{5:[a,b][i]}}]))});
const base=metrics({level:2,formatted:'73°'},{level:3,formatted:'55°'});
test('same grade still shows movement and ignores non-results',()=>{
  const same=metrics({level:2,formatted:'72°'},{level:null},true);
  const groups=impactChanges(base,same,places,String,true);
  assert.equal(groups[0].changes[0].value,'72°');assert.equal(groups[0].changes[0].delta,0);
  assert.deepEqual(impactChanges(base,same,places,String,false),[]);
});
for (const mode of ['summary','detailed']) test(mode+' keeps the moving item and live measurements without XYZ coordinates',async()=>{
  const position={x:10.049,y:3.562,z:1.207};
  const live=metrics({level:3,formatted:'60°'},{level:3,formatted:'55°'});
  let t;
  for (const [kind,item,label] of [['speaker',{role:'RW',position},'RW'],['seat',{...seats[0],...position},'R1S1'],['mlpMarker',position,'RSP']]) {
    const card=React.createElement(Card,{mode,motion:{kind,item},isActive:true,baseline:base,live,seatingPositions:places});
    await act(async()=>{if(t)t.update(card);else t=create(card)});
    const content=JSON.stringify(t.toJSON());
    assert.ok(content.includes('"'+label+'"'));
    assert.doesNotMatch(content,/10\.049|3\.562|1\.207|[XYZ] \d/);
    assert.match(content,/P5 Surround Gap/);
    assert.match(content,/60°/);
  }
  await act(async()=>t.unmount());
});
test('mixed grades match by seat ID even with reordered results',async()=>{
  const live=metrics({level:3,formatted:'60°'},{level:2,formatted:'70°'},true);
  const [g]=impactChanges(base,live,places,String,true);
  assert.equal(g.upper,1);assert.equal(g.lower,1);assert.equal(g.changes[0].label,'R1S1');
  let t;const render=mode=>React.createElement(Card,{baseline:base,live,seatingPositions:places,mode,isPostDrag:true});
  await act(async()=>{t=create(render('summary'))});assert.match(JSON.stringify(t.toJSON()),/improved/);
  await act(async()=>t.update(render('detailed')));assert.match(JSON.stringify(t.toJSON()),/R1S2/);
  assert.equal(t.root.findAllByType('button').length,2);await act(async()=>t.unmount());
});
test('subwoofer preview never publishes a grade for the advisory curve',async()=>{
  const motion={kind:'sub',item:{position:{x:.4,y:5}},bass:{rspCurve:[{frequency:25,spl:4},{frequency:60,spl:10}]}};
  let t;await act(async()=>{t=create(React.createElement(Card,{motion,isActive:true}))});
  assert.equal(t.root.findAllByType('polyline').length,1);
  assert.doesNotMatch(JSON.stringify(t.toJSON()),/P20/);
  assert.equal(t.root.findAllByType('button').length,0);await act(async()=>t.unmount());
});
test('baseline fixed until accepted, scoped to version and disabled when off',async()=>{
  let state,t;
  function Hook(props){state=useLiveImpactBaseline(props);return null}
  const render=(dragging,liveRp22,scope='a',enabled=true)=>React.createElement(Hook,{dragging,liveRp22,scope,enabled});
  await act(async()=>{t=create(render(true,base))});
  await act(async()=>t.update(render(false,inputs)));
  assert.equal(state.baselineRp22,base);assert.ok(state.showLiveImpactCard);
  await act(async()=>state.acceptBaseline());assert.equal(state.baselineRp22,inputs);
  await act(async()=>t.update(render(true,base)));
  assert.equal(state.baselineRp22,inputs);
  await act(async()=>t.update(render(false,base,'b')));assert.equal(state.baselineRp22,null);
  await act(async()=>t.update(render(true,base,'b',false)));assert.equal(state.showLiveImpactCard,false);
  await act(async()=>t.unmount());
});