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
