import test from 'node:test';
import assert from 'node:assert/strict';
import { simulateAuthoritativeBassResponse as simulate } from '@/components/room/bass/authoritativeBassResponseEngine.js';
import { BASS_NORMALIZED_PHYSICS_DEFAULTS as defaults } from '@/components/room/bass/bassPhysicsDefaults.js';

const payload = {
  roomDims:{widthM:3.5,lengthM:5,heightM:2.4},
  physics:{...defaults,rewSourceCurveMode:'product',disableModalPropagationPhase:false,disableLateField:true},
  qStrategyOverride:'ab_corrected',capturePerSourcePerSeat:true,
  rspPosition:{id:'rsp',x:1.75,y:3,z:1.2},seatingPositions:[{id:'A',x:1.1,y:3,z:1.2}],
  sources:[.7,2.8].map((x,i)=>({id:'s'+i,x,y:i?4.855:.145,z:.85,modelKey:'sub4-12',
    subwooferAmplifierPowerW:1000,tuning:{gainDb:i?-.5:0,delayMs:i?3.75:3,phaseControlDeg:i?135:60,polarity:0}}))
};
test('only matching paths are reused, with identical raw pressure, diagnostics and seat curves',()=>{
  const transferCache=new Map();
  const run=p=>simulate({...p,transferCache});
  run(payload);
  assert.equal(transferCache.size,3);
  const mixed=structuredClone(payload);
  Object.assign(mixed.sources[0],{z:.3,modelKey:'sub3-12'});
  const recomputed=simulate(mixed);
  assert.deepEqual(run(mixed),recomputed);
  assert.equal(transferCache.size,4);
  const changed=structuredClone(mixed);
  changed.seatingPositions[0].z+=.00001;
  assert.deepEqual(run(changed),simulate(changed));
  assert.equal(transferCache.size,6);
  changed.sources[1].tuning.phaseControlDeg=90;
  assert.deepEqual(run(changed),simulate(changed));
  assert.equal(transferCache.size,8);
  changed.physics.axialQ=5;
  assert.deepEqual(run(changed),simulate(changed));
  assert.equal(transferCache.size,11);
});

