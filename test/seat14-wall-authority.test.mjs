import test from 'node:test';
import assert from 'node:assert/strict';
import { reconcileSubwooferWallGroups, bassInputAdapter } from '../src/components/utils/subwooferInstanceMigration.js';
import { mirrorInstancesToCfg, applyPlacementPreset, installedWallPlacementOptions } from '../src/components/utils/subwooferInstanceCompatibility.js';
const room = {widthM:10.1,lengthM:9.3,heightM:2.78};
const create=(id,legacyGroup,x,y,bottomHeightM=0,model='SUB3-12',rotationDeg=0)=>({id,legacyGroup,model,enabled:true,position:{x,y},bottomHeightM,orientation:'vertical',rotationDeg,gainDb:0,delayMs:0,polarity:1});
const original=[create('sub-rear-1','rear',3.959186047542706,.1375),create('sub-rear-2','rear',6.020713197401337,.1375)];
test('Cable Smart opposite-wall metadata corrected without changing physical sources or IDs',()=>{
  const corrected=reconcileSubwooferWallGroups(original,room);
  assert.deepEqual(corrected,original.map(i=>({...i,legacyGroup:'front'})));
  const physical=xs=>bassInputAdapter(xs).map(({id,x,y,z,tuning,orientation})=>({id,x,y,z,tuning,orientation}));
  assert.deepEqual(physical(corrected),physical(original));
  const mirror=mirrorInstancesToCfg(corrected,{},{});
  assert.equal(mirror.front.count,2);assert.equal(mirror.rear.count,0);assert.equal(mirror.front.model,'SUB3-12');
  assert.equal(reconcileSubwooferWallGroups(corrected,room),corrected);
});
test('rear correction symmetrical; side, interior and unresolved models remain untouched',()=>{
  const samples=[create('rear','front',2,9.1625),create('side','rear',.1375,.1375,0,'SUB3-12',90),create('interior','rear',3,4),create('unknown','rear',2,.1375,0,'UNKNOWN')];
  const corrected=reconcileSubwooferWallGroups(samples,room);
  assert.equal(corrected[0].legacyGroup,'rear');
  for(let i=1;i<samples.length;i++)assert.equal(corrected[i],samples[i]);
});
test('installed pair presets preserve independent heights, models, identities and wall; four retain independent walls',()=>{
  const front=reconcileSubwooferWallGroups(original.map((i,n)=>({...i,bottomHeightM:n*.3})),room);
  const rear=[create('r1','rear',2,9.1625,.1),create('r2','rear',8,9.1625,.2)];
  const all=[...front,...rear];
  for(const mode of ['corners','quarter','third']){
    const next=applyPlacementPreset(all,'front',{placementMode:mode},room);
    assert.deepEqual(next.slice(2),rear);
    assert.deepEqual(next.slice(0,2).map(({position,positionSource,...rest})=>rest),front.map(({position,positionSource,...rest})=>rest));
    assert.equal(installedWallPlacementOptions(next,'front',room).selected,mode);
    if(mode==='third')assert.deepEqual(next.slice(0,2).map(i=>i.position.x),[room.widthM/3,room.widthM*2/3]);
  }
  assert.equal(installedWallPlacementOptions(all,'front',room).options.length,3);
  assert.equal(installedWallPlacementOptions(all,'rear',room).options.length,3);
});

test('installed single and split 1+1 retain wall placement choices with canonical geometry',()=>{
  for(const [group,y,rotationDeg] of [['front',.1375,0],['rear',9.1625,180]]){
    for (const x of [2,8]) {
      const single=create('single',group,x,y,.65,'SUB3-12',rotationDeg);
      const modes=['corners','quarter','third','midpoint'];
      assert.deepEqual(installedWallPlacementOptions([single],group,room).options.map(([mode])=>mode),modes);
      for(const mode of modes){
        const [next]=applyPlacementPreset([single],group,{placementMode:mode},room);
        assert.deepEqual({...next,position:single.position,positionSource:single.positionSource}, {...single,positionSource:single.positionSource});
        assert.equal(installedWallPlacementOptions([next],group,room).selected,mode);
        if(mode==='quarter'||mode==='third'){
          const fraction=mode==='quarter'?.25:1/3;
          assert.equal(next.position.x,room.widthM*(x>room.widthM/2?1-fraction:fraction));
        }
        if(mode==='midpoint')assert.equal(next.position.x,room.widthM/2);
      }
    }
  }
  const front=create('f','front',2,.1375,.8);
  const rear=create('r','rear',8,9.1625,.1,'SUB3-12',180);
  const pair=[front,rear];
  assert.equal(installedWallPlacementOptions(pair,'front',room).options.length,4);
  assert.equal(installedWallPlacementOptions(pair,'rear',room).options.length,4);
  assert.deepEqual(applyPlacementPreset(pair,'front',{placementMode:'quarter'},room)[1],rear);
  for (const mode of ['corners','quarter','third','midpoint']) {
    const changedRear=applyPlacementPreset(pair,'rear',{placementMode:mode},room);
    assert.deepEqual(changedRear[0],front);
    assert.equal(installedWallPlacementOptions(changedRear,'rear',room).selected,mode);
    assert.equal(changedRear[1].id,rear.id);
    assert.equal(changedRear[1].bottomHeightM,rear.bottomHeightM);
    const changedFront=applyPlacementPreset(changedRear,'front',{placementMode:mode},room);
    assert.deepEqual(changedFront[1],changedRear[1]);
    assert.equal(installedWallPlacementOptions(changedFront,'front',room).selected,mode);
  }
  assert.equal(installedWallPlacementOptions([front,{...front,id:'f2'}, {...front,id:'f3'}, {...front,id:'f4'}],'front',room).options.length,0);
});

import { guideInstalledArrangement } from '../src/components/utils/subwooferInstanceCompatibility.js';
test('UX-001 installed Guide presents atomic 1/2/4 and front/rear changes; retained identity, product and heights survive', () => {
  const one = [create('f','front',room.widthM/3,.1375,.65)];
  const four = guideInstalledArrangement(one,4,'both',room);
  assert.ok(four);
  const enabled = xs => xs.filter(i=>i.enabled!==false);
  assert.equal(enabled(four).length,4);
  assert.equal(enabled(four).filter(i=>i.legacyGroup==='front').length,2);
  assert.equal(enabled(four).filter(i=>i.legacyGroup==='rear').length,2);
  assert.equal(four.find(i=>i.id==='f').bottomHeightM,.65);
  assert.deepEqual(enabled(four).filter(i=>i.legacyGroup==='rear').map(i=>i.bottomHeightM),[.1,.1]);
  assert.ok(enabled(four).every(i=>i.model==='SUB3-12'));
  assert.equal(guideInstalledArrangement(four,4,'front',room),null);
  const rear = guideInstalledArrangement(four,1,'rear',room);
  assert.equal(enabled(rear).length,1);
  assert.equal(enabled(rear)[0].legacyGroup,'rear');
  const back = guideInstalledArrangement(rear,1,'front',room);
  assert.equal(enabled(back)[0].id,'f');
  assert.equal(enabled(back)[0].bottomHeightM,.65);
  const pair = guideInstalledArrangement(back,2,'both',room);
  assert.equal(enabled(pair).length,2);
  assert.equal(enabled(pair).filter(i=>i.legacyGroup==='front').length,1);
  assert.equal(enabled(pair).filter(i=>i.legacyGroup==='rear').length,1);
});
