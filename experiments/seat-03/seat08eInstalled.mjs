// Independent installed-geometry sensitivity check for the SEAT-08E report, NOT a simulated live workflow.
import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {stage1CabinetPlacement,STAGE1_SYMBOL_MODEL} from '@/components/room/bass/stage1/stage1PhysicalFeasibility';
import {bassInputAdapter} from '@/components/utils/subwooferInstanceMigration';
import {buildAuthoritativeAutoAlignDelays,buildAuthoritativeBassSources} from '@/components/room/bass/useAuthoritativeBassResponse';
import {guideInputs} from '@/components/room/bass/seatingGuide/guideInputs';
import {prepareGuide,guideGrid} from '@/components/room/bass/seatingGuide/guideField';
import {DEFAULT_BEST_SUB_LAYOUT_PHYSICS as physics} from '@/components/room/bass/best-layout/bestSubLayoutPhysicsSnapshot';
import {paintGuide} from '@/components/room/bass/seatingGuide/guidePaint';
const report=JSON.parse(readFileSync(process.argv[2])).filter(c=>!process.argv[4]||c.n===Number(process.argv[4]));
const planes=new Map();
for(const c of report) for(const phase of ['initial','revised','alternative']) for(const e of c[phase]?.entries || []){
  const {room,rspPosition,seatingPositions,sources}=e;
  const subwooferInstances=sources.map(({id,x,y})=>{
    const p=stage1CabinetPlacement({x,y},room);assert.ok(p.fits);
    return {id,legacyGroup:p.wall,model:STAGE1_SYMBOL_MODEL,enabled:true,bottomHeightM:0,rotationDeg:p.rotationDeg,position:{x:p.x+p.width/2,y:p.y+p.height/2},gainDb:0,delayMs:0,phaseControlDeg:0,polarity:1};
  });
  const state={subwooferInstances,subwooferInstancesStatus:'valid',frontSubsCfg:{orientation:'vertical'},rearSubsCfg:{orientation:'vertical'}};
  const adapted=bassInputAdapter(subwooferInstances,{frontOrientation:'vertical',rearOrientation:'vertical'});
  const groups={frontSubsLive:adapted.filter(s=>s.group==='front'),rearSubsLive:adapted.filter(s=>s.group==='rear')};
  const autoAlignDelays=buildAuthoritativeAutoAlignDelays({...groups,enabled:true,rspPosition});
  const actual=buildAuthoritativeBassSources({...groups,autoAlignDelays});
  const setup=guideInputs(state,{normalizedPhysicsOptions:physics,autoAlignDelays},room,seatingPositions);
  assert.equal(actual.length,sources.length);
  const depths=prepareGuide(setup)(seatingPositions);
  assert.deepEqual(depths,prepareGuide({...setup,subsForSimulation:actual})(seatingPositions));
  const key=JSON.stringify(setup);
  if (!planes.has(key)) for(const field of guideGrid(setup,prepareGuide(setup))) if(field?.complete) planes.set(key,field);
  e.installed={sources:setup.subsForSimulation,depths,map:{...planes.get(key)}};
  delete e.installed.map.complete;
  for(const {map} of [e,e.installed]) for(const band of ['standard','focus']) {
    const w=320,h=Math.round(w*room.lengthM/room.widthM);
    paintGuide(map[band],{createImageData:()=>({data:new Uint8ClampedArray(w*h*4)}),putImageData:img=>{
      map[band]={w,h,pixels:Buffer.from(img.data).toString('base64')};
    }},w,h);
  }
  console.log(c.n,phase,e.quantity,setup.subsForSimulation[0].z,depths.map(d=>d.standard).join(','));
}
writeFileSync(process.argv[3],JSON.stringify(report));