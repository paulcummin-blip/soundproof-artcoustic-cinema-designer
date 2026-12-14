import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {mirrorPairs,linkedSettings,linkTrials} from "../src/components/room/bass/improveBassV2/electronicSymmetry.js";
const instances=[.9,2.7].map((x,i)=>({id:String(i),position:{x,y:4.3625},model:"SUB2-12",orientation:"vertical",bottomHeightM:0,rotationDeg:180,delayMs:1.5,gainDb:i?0:-.5,phaseControlDeg:i?45:40,polarity:1}));
const ctx={roomDims:{widthM:3.6},instances,seatingPositions:[.9,1.5,2.1,2.7].map(x=>({x,y:2.4169043214669004,z:1.2})),integrationContext:{physics:{surfaceAbsorption:{left:.3,right:.3}},speakerSources:[.65,1.8,2.95].map(x=>({x,y:.051,z:1.32625,modelKey:'evolve-3-1'}))}};
test("Compact matched electronics regardless of source order",()=>{
 for(const list of [instances,instances.slice().reverse()]){
  const pairs=mirrorPairs({...ctx,instances:list});
  assert.deepEqual(pairs,[['0','1']]);assert.equal(linkedSettings(list,pairs),false);
  for(const side of [0,1]){
    const next=linkTrials(list,[[0,1]],side);
    assert.equal(linkedSettings(next,pairs),true);
    assert.deepEqual(next.map(x=>x.id),list.map(x=>x.id));
    for(const patch of [{phaseControlDeg:5},{polarity:-1},{delayMs:1},{gainDb:-2}])
      assert.equal(linkedSettings([next[0],{...next[1],...patch}],pairs),false);
  }
 }
});
test("no forced symmetry on distinct geometry, absorption, models or loudspeakers",()=>{
 for(const alter of [x=>x.instances[0].model="other",x=>x.seatingPositions[1].y+=.2,x=>x.integrationContext.physics.surfaceAbsorption.left=.2,x=>x.integrationContext.speakerSources[1].x+=.04]){
  const c=structuredClone(ctx);alter(c);assert.deepEqual(mirrorPairs(c),[]);
 }
});
test("phase-only changes invalidate the runtime synchroniser",()=>{
 const s=readFileSync(new URL("../src/components/hooks/useSubwooferSync.jsx",import.meta.url),"utf8");
 const same=new Function("adapted","current",s.slice(s.indexOf("const same ="),s.indexOf("// ── INSTRUMENTATION: same result"))+";return same");
 assert.equal(same([{phaseControlDeg:20}],[{phaseControlDeg:0}]),false);
 assert.equal(same([{phaseControlDeg:20}],[{phaseAdjust:20}]),true);
 assert.equal(same([{phaseControlDeg:0}],[{}]),true);
});
