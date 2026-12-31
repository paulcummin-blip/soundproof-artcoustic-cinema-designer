import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import Renderer from 'react-test-renderer';
import Cards from '@/components/room/bass/bda/Stage1LayoutCards';
import { prepareIntegratedSubwooferDesign, defaultLayoutModels, layoutModelCounts, installedDesignIdentity } from '@/components/room/bass/bda/integratedSubwooferDesign';
import { applyGroupModelSelection } from '@/components/utils/subwooferModelSelection';
import { buildQuantityApplyInstances } from '@/components/room/bass/optimiserPlan/quantityPlacementApplyAuthority';
import { resolveGroupModelDisplay } from '@/components/utils/subwooferDrawingAuthority';
import { bassInputAdapter,getCabinetDepthM,WALL_BUFFER_M } from '@/components/utils/subwooferInstanceMigration';
import { stage1Installation } from '@/components/room/bass/stage1/stage1Installation';
const room={widthM:5,lengthM:6.2,heightM:3.1};
const front=(x)=>({x,y:0,placement:'front'});
const rear=(x)=>({x,y:room.lengthM,placement:'rear'});
const f=[front(1.25),front(3.75)], r=[rear(0),rear(5)];
const cfg={model:'SUB2-12',orientation:'vertical'};
const option=coords=>({quantity:coords.length,coordinates:coords,ready:true,fingerprint:'fixed',evidenceKey:'k'+coords.length,familyLabel:'Front and rear'});
const models={front:'sub3-12',rear:'sub2-12'};
const enabled=(a,g)=>a.filter(i=>i.enabled!==false&&(!g||i.legacyGroup===g));
function run(coords, overrides={}) {
  return prepareIntegratedSubwooferDesign({mode:'alternative',option:option(coords),instances:[],models,room,frontCfg:cfg,rearCfg:cfg,...overrides});
}
for(const [name,coords,counts] of [
  ['one front',[front(1.25)],[1,0]],['one rear',[rear(1.25)],[0,1]],
  ['two front',f,[2,0]],['two rear',r,[0,2]],['front and rear centres',[front(2.5),rear(2.5)],[1,1]],
  ['front quarters and rear corners',[...f,...r],[2,2]],
]) test(name+' selects the exact wall quantities and actual products',()=>{
  const result=run(coords);assert.equal(result.valid,true,result.reason);
  assert.deepEqual([enabled(result.instances,'front').length,enabled(result.instances,'rear').length],counts);
  for(const i of enabled(result.instances)){
    assert.equal(i.model,models[i.legacyGroup]);
    assert.equal(i.bottomHeightM,i.legacyGroup==='front'?0.8:0.1);
    const y=WALL_BUFFER_M+getCabinetDepthM(i.model)/2;
    assert.ok(Math.abs(i.position.y-(i.legacyGroup==='front'?y:room.lengthM-y))<1e-8);
  }
  assert.equal(bassInputAdapter(result.instances,{}).length,coords.length);
});
test('missing model and asymmetry reject without changing input',()=>{
  const before=run(f).instances, snapshot=JSON.stringify(before);
  assert.equal(run([...f,...r],{instances:before,models:{front:'sub3-12'}}).valid,false);
  assert.equal(run([front(1),front(3)],{instances:before}).valid,false);
  assert.equal(JSON.stringify(before),snapshot);
});
test('keep a mixed manual installation, no-op does not commit; change only the rear models',()=>{
  const original=run([...f,...r]).instances.map((i,index)=>index===0?{...i,model:'sub2-12'}:i);
  const defaults=defaultLayoutModels(original,cfg,cfg);
  assert.equal(defaults.front,'__mixed__');
  const args={mode:'installed',instances:original,models:defaults,room,frontCfg:cfg,rearCfg:cfg};
  assert.equal(prepareIntegratedSubwooferDesign(args).unchanged,true);
  const result=prepareIntegratedSubwooferDesign({...args,models:{...defaults,rear:'sub3-12'}});
  assert.equal(result.valid,true,result.reason);
  assert.deepEqual(enabled(result.instances,'front'),enabled(original,'front'));
  assert.equal(resolveGroupModelDisplay(enabled(result.instances,'rear')),'sub3-12');
  assert.equal(resolveGroupModelDisplay(enabled(original,'rear')),'sub2-12');
  assert.notEqual(installedDesignIdentity(original),installedDesignIdentity(result.instances));
});
test('new mixed positions require explicit replacement',()=>{
  const original=run(f).instances.map((i,index)=>index===0?{...i,model:'sub2-12'}:i);
  const out=run([front(1),front(4)],{instances:original,models:{front:'__mixed__'}});
  assert.equal(out.valid,false);assert.match(out.reason,/Choose a model/);
});
test('matched height and orientation retained, disabled history unchanged',()=>{
  const before=run(f).instances.map(i=>({...i,bottomHeightM:0.55,orientation:'vertical'}));
  const disabled={...before[0],id:'old',enabled:false,model:'sub4-12'};
  const next=run([...f,...r],{instances:[...before,disabled]});
  assert.equal(next.valid,true,next.reason);
  assert.ok(enabled(next.instances,'front').every(i=>i.bottomHeightM===0.55&&before.some(o=>i.id===o.id)));
  assert.deepEqual(next.instances.find(i=>i.id==='old'),disabled);
});
test('oversize, overlap, ceiling and locked screen reject',()=>{
  assert.equal(run([front(0.1),front(4.9)]).valid,false);
  assert.equal(run([front(2.4),front(2.6)]).valid,false);
  assert.equal(run(f,{room:{...room,heightM:1.0}}).valid,false);
  const locked=run([front(2.5)],{designState:{screenPlaneLocked:true,lockedScreenFrontPlaneM:0.14,
    screen:{visibleWidthInches:140,aspectRatio:'16:9',heightFromFloorM:0.5,borderThicknessM:0.05}}});
  assert.equal(locked.valid,false,locked.reason);
});
test('same two-step installation yields identical physical acoustic inputs',()=>{
  const coords=[...f,...r];
  const old=buildQuantityApplyInstances({coordinates:coords,quantity:4,instances:[],defaults:{model:null,roomDims:room,frontOrientation:'vertical',rearOrientation:'vertical'},frontCoords:f,rearCoords:r});
  const selected=applyGroupModelSelection(applyGroupModelSelection(old.instances,'front',models.front,room,'vertical'),'rear',models.rear,room,'vertical');
  const result=run(coords);
  const shape=instances=>bassInputAdapter(instances,{}).map(i=>[i.model,i.position.x,i.position.y,i.position.z,i.gainDb,i.delayMs,i.polarity]);
  assert.deepEqual(shape(result.instances),shape(selected));
});
test('Guide starting layout retains height and actual centre semantics',()=>{
  const install=stage1Installation(room);
  const centres=f.map(c=>install.centre({xNorm:c.x/room.widthM,yNorm:0}));
  assert.deepEqual(layoutModelCounts('planned',null,centres,[],room),{front:2,rear:0});
  const result=prepareIntegratedSubwooferDesign({mode:'planned',centres,instances:[],models,room,frontCfg:cfg,rearCfg:cfg});
  assert.equal(result.valid,true,result.reason);
  assert.deepEqual(enabled(result.instances).map(i=>i.position.x),f.map(c=>c.x));
});
test('selection, model draft, cancel, apply once, then reflect manual configuration in the rendered component',()=>{
  const opts=[option([front(2.5)]),option(f),option([...f,...r])];
  let view, calls=[],applied=0;
  const props={status:'complete',options:opts,roomDims:room,subwooferInstances:[],frontSubsCfg:cfg,rearSubsCfg:cfg,
    stage1Fingerprint:'fixed',projectId:'test-project',versionId:'test-version',seatingPositions:[],
    stage1CandidateCount:158,commitInstances:i=>calls.push(i),onApplied:()=>applied++};
  const render=p=>React.createElement(Cards,p);
  Renderer.act(()=>{view=Renderer.create(render(props));});
  const card=q=>view.root.findByProps({'data-stage1-card-quantity':q});
  const choose=q=>Renderer.act(()=>card(q).findByType('button').props.onClick());
  const select=g=>view.root.findByProps({'data-integrated-sub-model':g});
  choose(4);
  assert.equal(select('front').props.value,'sub2-12');
  assert.equal(select('rear').props.value,'sub2-12');
  Renderer.act(()=>select('front').props.onChange({target:{value:'sub3-12'}}));
  assert.equal(calls.length,0);
  const cancel=view.root.findAllByType('button').find(b=>b.props.children==='Cancel');
  Renderer.act(()=>cancel.props.onClick());
  assert.equal(calls.length,0);
  assert.equal(view.root.findAllByProps({'data-integrated-subwoofer-models':'true'}).length,0);
  choose(4);
  Renderer.act(()=>select('front').props.onChange({target:{value:'sub3-12'}}));
  Renderer.act(()=>view.root.findByProps({'data-integrated-sub-apply':'true'}).props.onClick());
  assert.equal(calls.length,1);assert.equal(applied,1);
  assert.equal(resolveGroupModelDisplay(enabled(calls[0],'front')),'sub3-12');
  assert.equal(resolveGroupModelDisplay(enabled(calls[0],'rear')),'sub2-12');
  const manual=applyGroupModelSelection(calls[0],'front','sub2-12',room,'vertical');
  Renderer.act(()=>view.update(render({...props,subwooferInstances:manual})));
  assert.equal(select('front').props.value,'sub2-12');
  assert.equal(view.root.findAllByProps({'data-stage1-selected':'true'}).length,1);
  assert.equal(view.root.findByProps({'data-integrated-sub-apply':'true'}).props.disabled,true);
  view.unmount();
});

import { mirrorInstancesToCfg } from '@/components/utils/subwooferInstanceCompatibility';
import { serializeProject } from '@/components/utils/serializeProject';
import { canonicalSubwooferOrientations, validateInstances } from '@/components/utils/subwooferInstanceMigration';

test('canonical apply mirrors quantities and models; saved payload reopens with exact acoustic coordinates',()=>{
  const result=run([...f,...r]);assert.equal(result.valid,true,result.reason);
  const mirror=mirrorInstancesToCfg(result.instances,cfg,cfg);
  assert.deepEqual([mirror.front.count,mirror.rear.count,mirror.front.model,mirror.rear.model],[2,2,'sub3-12','sub2-12']);
  const saved=serializeProject({name:'Disposable fixture',roomDims:room,subwooferInstances:result.instances,
    frontSubsCfg:mirror.front,rearSubsCfg:mirror.rear});
  const restored=canonicalSubwooferOrientations(JSON.parse(JSON.stringify(saved.subwooferInstances)),mirror.front,mirror.rear,true);
  assert.equal(validateInstances(restored).valid,true);
  assert.deepEqual(bassInputAdapter(restored,{}),bassInputAdapter(result.instances,{}));
});
test('reselecting the identical physical installation is a true no-op',()=>{
  const before=run(f).instances.map(i=>({...i,gainDb:-2,delayMs:3,positionSource:'manual'}));
  const result=run(f,{instances:before});
  assert.equal(result.valid,true,result.reason);assert.equal(result.unchanged,true);
  assert.equal(result.instances,before);
});
test('a genuine front loudspeaker cabinet clash blocks the proposed installation',()=>{
  const result=run([front(2.5)],{designState:{speakerSystem:{placedSpeakers:[{
    role:'FC',model:'Q4-3',position:{x:2.5,y:0.1,z:1.1}
  }]}}});
  assert.equal(result.valid,false,result.reason);assert.match(result.reason,/clash/);
});
test('stale assessment, changed manual model and project identity cannot apply an old draft',()=>{
  const opts=[option([...f,...r])]; let view,commits=0;
  const props={status:'complete',options:opts,roomDims:room,subwooferInstances:[],frontSubsCfg:cfg,rearSubsCfg:cfg,
    stage1Fingerprint:'fixed',projectId:'test-project',versionId:'test-version',seatingPositions:[],commitInstances:()=>commits++};
  const render=p=>React.createElement(Cards,p);
  Renderer.act(()=>{view=Renderer.create(render(props));});
  const choose=()=>Renderer.act(()=>view.root.findByProps({'data-stage1-card-quantity':4}).findByType('button').props.onClick());
  choose();
  Renderer.act(()=>view.root.findByProps({'data-integrated-sub-model':'front'}).props.onChange({target:{value:'sub3-12'}}));
  Renderer.act(()=>view.update(render({...props,stage1Fingerprint:'changed'})));
  assert.equal(view.root.findAllByProps({'data-integrated-subwoofer-models':'true'}).length,0);
  choose();
  Renderer.act(()=>view.root.findByProps({'data-integrated-sub-apply':'true'}).props.onClick());
  assert.equal(commits,0);
  assert.match(view.root.findByProps({role:'alert'}).props.children,/changed/);
  Renderer.act(()=>view.update(render({...props,projectId:'other-project'})));
  assert.equal(view.root.findAllByProps({'data-integrated-subwoofer-models':'true'}).length,0);
  view.unmount();
});
