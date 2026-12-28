import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareDiscoveryArrangement} from '@/components/room/bass/seatingGuide/discoveryApply';
import {stage1CabinetPlacement} from '@/components/room/bass/stage1/stage1PhysicalFeasibility';
import {stage1Installation} from '@/components/room/bass/stage1/stage1Installation';
import {buildPlacementGuideCatalog,resolvePlacementGuide} from '@/components/room/bass/seatingGuide/placementGuideCatalog';
import {DEFAULT_BEST_SUB_LAYOUT_PHYSICS as physics} from '@/components/room/bass/best-layout/bestSubLayoutPhysicsSnapshot';
import {applyGroupModelSelection} from '@/components/utils/subwooferModelSelection';
import {verifiedSubwooferDelays} from '@/components/room/bass/verifiedSubwooferDelays';
import {bassInputAdapter,validateInstances} from '@/components/utils/subwooferInstanceMigration';
const room={widthM:6.5,lengthM:8,heightM:2.7};
const installation=stage1Installation(room);
const result={field:{complete:true,focus:{width:room.widthM,length:room.lengthM}},sources:
  [[0,0,'front'],[1,1/3,'right'],[1,2/3,'right'],[.25,1,'rear']].map(([xNorm,yNorm,wall])=>({
    ...installation.centre({xNorm,yNorm}),wall,rect:stage1CabinetPlacement({x:xNorm*room.widthM,y:yNorm*room.lengthM},room)
  }))};
test('apply exact reference layout without specifying products and retain guide geometry',()=>{
  const applied=prepareDiscoveryArrangement(result,[],room);
  assert.ok(applied.valid,applied.reason);
  assert.equal(applied.instances.length,4);
  assert.ok(applied.instances.every(i=>!i.model));
  assert.equal(validateInstances(applied.instances).valid,true);
  assert.equal(validateInstances(applied.instances.map(i=>({...i,positionSource:'user'}))).valid,false);
  assert.deepEqual(applied.instances.map(i=>i.position),result.sources.map(({x,y})=>({x,y})));
  assert.deepEqual(applied.instances.map(i=>i.rotationDeg),[0,90,90,180]);
  assert.deepEqual(applied.instances.map(i=>i.bottomHeightM),[.8,.1,.1,.1]);
  const catalog=buildPlacementGuideCatalog({roomDims:room,isProjectHydrationReady:true,subwooferInstancesStatus:'valid',subwooferInstances:applied.instances},physics);
  assert.deepEqual(resolvePlacementGuide(catalog,4,{},true).current.sources.map(({x,y,z})=>({x,y,z})), result.sources.map(({x,y,z})=>({x,y,z})));
  assert.equal(resolvePlacementGuide(catalog,4,{},false).current.key,catalog.applied.key); // only the explicit left-card commit can replace the applied geometry
  let selected=applyGroupModelSelection(applied.instances,'front','sub3-12',room,'vertical');
  selected=applyGroupModelSelection(selected,'rear','sub3-12',room,'vertical');
  assert.ok(selected.every(i=>i.model==='sub3-12'));
  assert.deepEqual(selected.map(i=>i.position),applied.instances.map(i=>i.position));
  assert.equal(prepareDiscoveryArrangement(result,[],{...room,widthM:5}).valid,false);
});
test('verified delay rows agree with exact source geometry and current result only',()=>{
  let instances=prepareDiscoveryArrangement(result,[],room).instances.map(i=>({...i,model:'sub3-12'}));
  const positions=bassInputAdapter(instances).map((s,i)=>({id:s.id,x:s.x,y:s.y,z:s.z,modelKey:s.model,delayMs:i*1.25}));
  const authority={authoritative:true,currentFingerprint:'fresh',contract:{job:{resultFingerprint:'fresh'},roomResponse:{sourceLayout:{count:4,positions}}}};
  const calc=(opts={})=>verifiedSubwooferDelays({authority,fingerprint:'fresh',roomDims:room,instances,...opts});
  assert.deepEqual(calc().map(r=>r.ms),[0,1.25,2.5,3.75]);
  assert.equal(calc()[1].cm,42.875);
  assert.equal(calc({fingerprint:'stale'}),null);
  assert.equal(calc({instances:instances.map((i,n)=>n===0?{...i,bottomHeightM:1}:i)}),null);
  delete positions[0].delayMs;
  assert.equal(calc(),null);
});
