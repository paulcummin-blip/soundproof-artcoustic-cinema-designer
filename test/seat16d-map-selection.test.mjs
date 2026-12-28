import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareDiscoveryArrangement,prepareStandardGuideArrangement} from '@/components/room/bass/seatingGuide/discoveryApply';
import {buildPlacementGuideCatalog,resolvePlacementGuide} from '@/components/room/bass/seatingGuide/placementGuideCatalog';
import {DEFAULT_BEST_SUB_LAYOUT_PHYSICS as physics} from '@/components/room/bass/best-layout/bestSubLayoutPhysicsSnapshot';
import {stage1Installation} from '@/components/room/bass/stage1/stage1Installation';
import {stage1CabinetPlacement} from '@/components/room/bass/stage1/stage1PhysicalFeasibility';
import {validateInstances,bassInputAdapter} from '@/components/utils/subwooferInstanceMigration';
import {applyGroupModelSelection} from '@/components/utils/subwooferModelSelection';
const room={widthM:5.5,lengthM:7.2,heightM:2.7};
const installation=stage1Installation(room);
const result={field:{complete:true,focus:{width:room.widthM,length:room.lengthM}},sources:[[0,0,'front'],[1,0,'front'],[0,1,'rear'],[.25,1,'rear']].map(([xNorm,yNorm,wall])=>({...installation.centre({xNorm,yNorm}),wall,rect:stage1CabinetPlacement({x:xNorm*room.widthM,y:yNorm*room.lengthM},room)}))};
const state=instances=>({roomDims:room,isProjectHydrationReady:true,subwooferInstancesStatus:'valid',subwooferInstances:instances});
const catalog=instances=>buildPlacementGuideCatalog(state(instances),physics);
const picks={1:{location:'front',front:'centre'},4:{location:'both',front:'quarter',rear:'third'}};
const xyz=s=>s.map(({x,y,z})=>[x,y,z]).sort();
test('left follows exact chosen standard independent of right applied quantity, and left applies canonical geometry',()=>{
  const applied=prepareDiscoveryArrangement(result,[],room);
  assert.ok(applied.valid,applied.reason);
  const model=resolvePlacementGuide(catalog(applied.instances),1,picks,true);
  assert.equal(model.standard.quantity,1);assert.equal(model.standard.layout.front,'centre');assert.equal(model.current.quantity,4);
  const back=prepareStandardGuideArrangement(model.standard,applied.instances,room);
  assert.ok(back.valid,back.reason);assert.ok(validateInstances(back.instances).valid);
  assert.equal(back.instances.filter(i=>i.enabled!==false).length,1);
  assert.ok(back.instances.every(i=>!i.model));
  assert.deepEqual(xyz(resolvePlacementGuide(catalog(back.instances),1,picks,false).current.sources),xyz(model.standard.sources));
  const alternate=resolvePlacementGuide(catalog(back.instances),4,picks,false);
  assert.equal(alternate.standard.layout.rear,'third');assert.equal(alternate.current.quantity,1);
  const changed=prepareStandardGuideArrangement(alternate.standard,back.instances,room);
  assert.ok(changed.valid,changed.reason);
  assert.deepEqual(xyz(resolvePlacementGuide(catalog(changed.instances),4,picks,false).current.sources),xyz(alternate.standard.sources));
  assert.ok(prepareDiscoveryArrangement(result,changed.instances,room).valid);
});
test('installed discovery still offers standard 1, 2, 4 placements and matching actual product geometry',()=>{
  let instances=prepareDiscoveryArrangement(result,[],room).instances;
  instances=applyGroupModelSelection(instances,'front','sub3-12',room,'vertical');
  instances=applyGroupModelSelection(instances,'rear','sub2-12',room,'vertical');
  const c=catalog(instances);
  for(const q of [1,2,4]){
    const m=resolvePlacementGuide(c,q,picks,true);
    assert.ok(m.standard?.instances);
    assert.equal(m.standard.quantity,q);
    const g=xyz(bassInputAdapter(m.standard.instances));
    assert.deepEqual(g,xyz(m.standard.sources));
    if(q===4)assert.equal(m.standard.instances.filter(i=>i.enabled!==false&&i.legacyGroup==='front').length,2);
  }
  assert.ok(instances.every(i=>i.positionSource==='discovery'));
});
