import test from 'node:test';
import assert from 'node:assert/strict';
import { canonicalSubwooferOrientations, bassInputAdapter, invalidateGeometryMismatchedReceipt } from '../src/components/utils/subwooferInstanceMigration.js';
import { mirrorInstancesToCfg } from '../src/components/utils/subwooferInstanceCompatibility.js';
import { getSpeakerModelMeta } from '../src/components/models/speakers/registry.jsx';
import { hasUnknownInstalledSubwoofer } from '../src/components/utils/subwooferDrawingAuthority.js';
import { guideInputs } from '../src/components/room/bass/seatingGuide/guideInputs.js';
import { buildAuthoritativeAutoAlignDelays, buildAuthoritativeBassSources } from '../src/components/room/bass/useAuthoritativeBassResponse.js';
import { neutraliseSubwooferTuning } from '../src/components/utils/subwooferNeutralTuning.js';
const make=(id,group,model,x,y,bottom,orientation='vertical')=>({id,legacyGroup:group,model,enabled:true,position:{x,y},bottomHeightM:bottom,orientation,rotationDeg:group==='front'?0:180,gainDb:0,delayMs:0,polarity:1});
const legacy=[make('front-3','front','SUB2-12',1.5828709136274524,.1375,.8),make('front-4','front','SUB2-12',3.4171290863725474,.1375,.39648193359375006),make('rear-1','rear','sub4-12',1.65,5.855,.1),make('rear-2','rear','sub4-12',3.35,5.855,.1)];
const front={orientation:'vertical'},rear={orientation:'horizontal'};
const canonical=canonicalSubwooferOrientations(legacy,front,rear,true);
test('conflicting saved QA orientation preserves prior displayed horizontal cabinet and centre, then canonical wins',()=>{
  assert.equal(canonical[2].orientation,'horizontal');
  const a=bassInputAdapter(canonical,{rearOrientation:'vertical'});
  assert.deepEqual(a.map(s=>s.id),legacy.map(s=>s.id));
  assert.equal(a[2].z,.32); assert.equal(a[3].z,.32);
  assert.equal(canonicalSubwooferOrientations(canonical,front,{orientation:'vertical'},true)[2].orientation,'horizontal');
  const v=bassInputAdapter([{...canonical[2],orientation:'vertical'}])[0];
  assert.equal(v.z,.95); assert.ok(Math.abs(v.z-a[2].z-.63)<1e-10);
  assert.deepEqual([v.x,v.y],[a[2].x,a[2].y]);
  const dims=o=>{const m=getSpeakerModelMeta('SUB4-12',o);return [m.widthM,m.heightM,m.depthM]};
  assert.deepEqual(dims('vertical'),[.44,1.7,.26]);assert.deepEqual(dims('horizontal'),[1.7,.44,.26]);
  assert.equal(mirrorInstancesToCfg(canonical,front,{orientation:'vertical'}).rear.orientation,'horizontal');
  console.log('QA source centres',a.map(s=>({id:s.id,x:s.x,y:s.y,z:s.z,orientation:s.orientation})));
});
test('unknown enabled product is not a verified installed cabinet; disabled unknown does not block',()=>{
  const unknown={...canonical[0],model:'UNKNOWN-PRODUCT'};
  assert.equal(hasUnknownInstalledSubwoofer([unknown]),true);
  assert.equal(hasUnknownInstalledSubwoofer([{...unknown,enabled:false}]),false);
  assert.equal(hasUnknownInstalledSubwoofer(canonical),false);
  assert.equal(guideInputs({subwooferInstancesStatus:'valid',subwooferInstances:[unknown]}, {normalizedPhysicsOptions:{}},{widthM:5,lengthM:6,heightM:2.4},[{x:2.5,y:3,z:1.2}]),null);
});
test('actual Guide and active source builders agree numerically for ordinary and absolute V2 delays',()=>{
  for(const v2 of [false,true]){
    const instances=canonical.map((s,i)=>({...s,delayMs:i*.7,gainDb:-i,polarity:i===2?-1:1,...(v2?{tuningSource:'v2-optimised'}:{})}));
    const a=bassInputAdapter(instances),f=a.filter(s=>s.group==='front'),r=a.filter(s=>s.group==='rear');
    const rspPosition={x:2.5,y:3,z:1.2}, dims={widthM:5,lengthM:6,heightM:2.4};
    const autoAlignDelays=buildAuthoritativeAutoAlignDelays({enabled:true,rspPosition,frontSubsLive:f,rearSubsLive:r,frontSubsCfg:front,rearSubsCfg:rear});
    const engine=buildAuthoritativeBassSources({frontSubsLive:f,rearSubsLive:r,autoAlignDelays});
    const guide=guideInputs({subwooferInstancesStatus:'valid',subwooferInstances:instances,frontSubsCfg:front,rearSubsCfg:rear},{normalizedPhysicsOptions:{},autoAlignDelays},dims,[rspPosition]);
    assert.deepEqual(guide.subsForSimulation,engine.map(({id,x,y,z,tuning})=>({id,x,y,z,tuning})));
    for(const [i,s] of engine.entries()) assert.equal(s.tuning.delayMs,instances[i].delayMs+(autoAlignDelays[s.id]||0));
    console.log(v2?'absolute V2':'ordinary alignment',engine.map(s=>[s.id,s.tuning.delayMs]));
  }
});
test('verified ADI receipt cannot remain current after geometry changes, installed delay stays absolute until recalculated',()=>{
  const receipt={status:'verified',physicalContext:{instances:canonical}};
  assert.strictEqual(invalidateGeometryMismatchedReceipt(receipt,canonical),receipt);
  for(const patch of [{bottomHeightM:.2},{orientation:'vertical'},{model:'SUB3-12'},{position:{x:1.7,y:5.855}}]){
    const changed=canonical.map((s,i)=>i===2?{...s,...patch}:s);
    assert.equal(invalidateGeometryMismatchedReceipt(receipt,changed).status,'stale');
  }
  assert.equal(neutraliseSubwooferTuning([{...canonical[0],tuningSource:'v2-optimised',delayMs:3}])[0].tuningSource,undefined);
});
