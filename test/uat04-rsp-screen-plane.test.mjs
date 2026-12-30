import test from 'node:test';
import assert from 'node:assert/strict';
import React, { useState } from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import useRspScreenPlane from '@/components/room/rsp/useRspScreenPlane';
import useFrontStageWallAlignment from '@/components/roomdesigner/useFrontStageWallAlignment';
import { useScreenPlane } from '@/components/room/rv/hooks/useScreenPlane';
import { fitFrontCabinetToScreen } from '@/components/room/rsp/frontStageScreenFit';
import { getSpeakerModelMeta } from '@/components/models/speakers/registry';
import { safeYawToMLP } from '@/components/room/rv/RenderPrimitives';
import { getCanonicalRole } from '@/components/utils/surroundRoleMap';
import { yHalfExtentM } from '@/components/room/rv/utils/rvGeometry';
import { screenViewingRows, suggestScreenSizes } from '@/components/room/screenRecommendations';

// Read-only geometry fixtures. A uses the reported UAT width and rows on the QA A front stage;
// B and C retain the saved QA room and row spacing. No runtime connection or autosave.
const fixtures = [
  { name:'A / UAT', room:{width:5,length:6,height:2.4}, width:150, ratio:'16:9', rows:[3.02,4.82], heights:[1.2,1.6], primary:1, left:1.4634802144659, leftY:.11134815248554204, rightY:.12450558511548633, manualLR:true },
  { name:'B', room:{width:5.5,length:7.2,height:2.7}, width:130, ratio:'16:9', rows:[2.98,4.78], heights:[1.2,1.6], primary:1, left:1.3727178379593807, leftY:.11630205183219948, rightY:.11630711705548613 },
  { name:'C', room:{width:6.5,length:8,height:2.7}, width:180, ratio:'2.35:1', rows:[2.6418277786404216,4.4418277786404206,6.241827778640421], heights:[1.2,1.5,1.9], primary:2, left:.8479366180393095, leftY:.1260872654676109, rightY:.1260893755472674 },
];
const sizes = key => getSpeakerModelMeta(key);
const noDrag = {current:false};

function mount(f, { preserve = true } = {}) {
  const centre = f.room.width / 2;
  const ys = [f.rows[0], (f.rows[0] + f.rows.at(-1)) / 2, f.rows.at(-1)];
  const seats = f.rows.flatMap((y,i) => [centre-.62, centre, centre+.62].map((x,j) => ({
    id:`${i}-${j}`, x,y,z:f.heights[i],rowNumber:i+1,priority:i+1===f.primary?'primary':'secondary',positionSource:'user',
  })));
  const seed = ['FL','FC','FR'].map((role,i) => ({ id:role, role, model:'q4-3',
    position:{x:[f.left,centre,2*centre-f.left][i],y:[f.leftY,.065,f.rightY][i],z:1.4215},
    ...(i!==1&&f.manualLR?{positionSource:'user'}:{}),
  }));
  const initialScreen = {visibleWidthInches:f.width,aspectRatio:f.ratio,heightFromFloorM:.5,borderThicknessM:.08,mountMode:'baffle',floatDepthM:.2,speakerClearanceM:.02};
  let actions, settled;
  function Harness() {
    const [screen,setScreen]=useState(initialScreen), [speakers,setSpeakers]=useState(seed);
    const [plane,setPlane]=useState(.275), [aim,setAim]=useState('angled'), [manualY,move]=useState(null);
    const rsp={x:centre,y:manualY??ys[1],z:1.2};
    const app={screen,screenFrontPlaneM:plane,setScreenFrontPlaneM:setPlane,lcrAimMode:aim,
      rspMode:manualY===null?'auto_from_screen':'manual_position',manualRspY_m:manualY,roomDims:{widthM:f.room.width}};
    const fixed = useRspScreenPlane({app,speakers,room:f.room,ready:true,scope:f.name});
    const angles=aim==='angled'?{L:safeYawToMLP(speakers[0].position,rsp),R:safeYawToMLP(speakers[2].position,rsp)}:{L:0,R:0};
    const plan = useScreenPlane({ placedSpeakers:speakers, frontSubs:[], screen, lcrAngleInfo:angles, appState:app,
      getCanonicalRole,getModelDimsM:sizes,fixedRspScreenPlaneM:preserve?fixed:null });
    const conflicts=useFrontStageWallAlignment({ ready:true, isDraggingRef:noDrag, speakers,rsp,aimMode:aim,screen,setScreen,
      setSpeakers,dolbyPreset:'5.1',lcrHeight:1.4215,fixedPlane:preserve?fixed:null });
    const result=suggestScreenSizes({screen,rows:screenViewingRows(seats),planeM:plane,room:f.room});
    const walls = speakers.map((s,i)=>{const meta=sizes(s.model), yaw=[angles.L,0,angles.R][i];const half=yHalfExtentM(meta.depthM,meta.widthM,yaw);return {role:s.role,yaw,depthM:2*half,wallGapM:s.position.y-half,screenGapM:plane-(s.position.y+half)};});
    settled={fixed,plane,renderPlane:plan.screenPlaneY,required:plan.minScreenDepth,screen,seats,conflicts,walls,
      rows:result.current.rows.map(r=>[r.viewingDistance,r.rawHorizontalAngle,r.level]),
      candidates:result.options.map(o=>[o.label,o.levels,o.targetDelta]),recommendation:result.options[0]?.label};
    actions={move,setAim,newModel:model=>setSpeakers(prev=>prev.map(s=>({...s,model}))), changeWidth:width=>setScreen(prev=>({...prev,visibleWidthInches:width}))};
    return null;
  }
  let renderer;
  act(()=>{renderer=TestRenderer.create(React.createElement(Harness));});
  return { ys,get:()=>settled,move:y=>act(()=>actions.move(y)),aim:m=>act(()=>actions.setAim(m)),model:m=>act(()=>actions.newModel(m)),width:w=>act(()=>actions.changeWidth(w)),close:()=>act(()=>renderer.unmount()) };
}

const viewing = t => [t.plane,t.screen.visibleWidthInches,t.seats,t.rows,t.candidates,t.recommendation];
const reading = (rspY,s) => ({rspY,screenPlaneM:s.plane,renderPlaneM:s.renderPlane, lcr:s.walls, rows:s.rows, recommendation:s.recommendation, conflicts:s.conflicts});

for (const f of fixtures) test(`${f.name}: independent RSP and deliberate front-stage edits have separate authority`, () => {
  const c=mount(f);const initial=c.get();
  const results=c.ys.map(y=>{c.move(y);return reading(y,c.get());});
  for (const r of results) {
    assert.equal(r.screenPlaneM,initial.plane); assert.equal(r.renderPlaneM,initial.plane);
    assert.deepEqual(r.rows,initial.rows); assert.equal(r.recommendation,initial.recommendation);
    for (const w of r.lcr) {
      assert.ok(w.wallGapM >= .01-1e-7);
      assert.ok(w.screenGapM >= .0095 || r.conflicts.includes(w.role));
    }
  }
  assert.deepEqual(viewing(c.get()),viewing(initial));
  assert.notEqual(results[0].lcr[0].yaw,results[2].lcr[0].yaw);
  c.aim('flat');const flat=c.get();assert.equal(flat.fixed,null);assert.equal(flat.walls[0].yaw,0);
  c.aim('angled');const angled=c.get();assert.equal(angled.fixed,null);assert.ok(angled.plane>flat.plane);
  c.move(c.ys[1]);const before=c.get().plane;c.model('q4-5');const changed=c.get();
  assert.equal(changed.fixed,null);assert.notEqual(changed.walls[0].depthM,angled.walls[0].depthM);assert.notEqual(changed.plane,before);
  c.move(c.ys[0]);assert.ok(Number.isFinite(c.get().fixed));c.width(f.width+10);assert.equal(c.get().fixed,null);
  console.log(JSON.stringify({fixture:f.name,protected:results,explicitEdits:{flat:flat.plane,angled:angled.plane,changedCabinet:changed.plane}}));
  c.close();
});

test('unprotected control reproduces the RSP → LCR yaw → screen plane → viewing dependency',()=>{
  const c=mount(fixtures[0],{preserve:false});
  const states=c.ys.map(y=>{c.move(y);return reading(y,c.get());});
  assert.equal(new Set(states.map(x=>x.screenPlaneM)).size,3);
  assert.equal(new Set(states.map(x=>x.rows[0][1])).size,3);
  console.log(JSON.stringify({fixture:'A / UAT unprotected control',states}));
  c.close();
});

test('front depth is accommodated when possible; impossible aim returns an honest screen shortfall',()=>{
  const inputs={position:{x:1.3,y:.17},keepDepth:true,rsp:{x:2.5,y:3.02},angled:true,depthM:.11,widthM:.28};
  const fitted=fitFrontCabinetToScreen({...inputs,screenPlaneM:.255});
  assert.ok(fitted.y < inputs.position.y);
  assert.ok(fitted.y-fitted.half >= .01-1e-7 && fitted.shortfallM <= 1e-7);
  const tight=fitFrontCabinetToScreen({...inputs,screenPlaneM:.15});
  assert.ok(tight.y-tight.half >= .01-1e-7);assert.ok(tight.shortfallM > 0);
});