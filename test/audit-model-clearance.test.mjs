import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyModelChange } from '../src/components/utils/subwooferInstanceCompatibility.js';
import { validateCabinetBoundary } from '../src/components/room/bass/stage2/installableWallCentreAuthority.js';
import { getCabinetWidthM, getCabinetDepthM, WALL_BUFFER_M } from '../src/components/utils/subwooferInstanceMigration.js';

const roomDims = { widthM: 6, lengthM: 8, heightM: 3 };
for (const group of ['front','rear']) test('Reference Cinema product handoff preserves '+group+' clearance', () => {
  const rear = group === 'rear';
  const before = [.9,5.1,2.7,3.3].map((x,i)=>({
    id:String(i), legacyGroup:group, model:'sub2-12', enabled:true,
    rotationDeg:rear?180:0, position:{x,y:rear?8:0}, phaseControlDeg:45, delayMs:2,
  }));
  const cabinetWidthM = getCabinetWidthM('sub4-12','vertical');
  const cabinetDepthM = getCabinetDepthM('sub4-12');
  const check = centre=>validateCabinetBoundary({centre, roomDims, cabinetWidthM, cabinetDepthM});
  assert.equal(check({x:.9,y:rear?7.865:.135}).valid,false);
  for(const oldY of [rear?8:0,rear?7.865:.135,rear?7.8625:.1375]) {
    const changed = applyModelChange(before.map(v=>({...v,position:{...v.position,y:oldY}})),group,'sub4-12',roomDims,'vertical');
    changed.forEach((v,i)=>{
      const res = check(v.position);
      assert.ok(res.valid,JSON.stringify([v.position,res.violations]));
      assert.ok(Math.abs((rear?8-v.position.y:v.position.y) - (cabinetDepthM/2 + WALL_BUFFER_M)) < 1e-8);
      assert.deepEqual(v,{...before[i],model:'sub4-12',position:{x:before[i].position.x,y:v.position.y}});
    });
  }
});
