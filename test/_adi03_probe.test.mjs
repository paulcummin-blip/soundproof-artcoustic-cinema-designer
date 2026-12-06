import test from "node:test";
import { prepareStage1Context, evaluateCandidate } from "@/components/room/bass/stage1/stage1CandidateEvaluation";
import { runStage1SearchForQuantity } from "@/components/room/bass/stage1/stage1PlacementEngine";
import { DEFAULT_BEST_SUB_LAYOUT_PHYSICS as physicsOptions } from "@/components/room/bass/best-layout/bestSubLayoutPhysicsSnapshot";
const rooms=[{w:4.5,l:6,h:2.4},{w:3.4,l:4.9,h:2.4}];
test("probe",async()=>{
for(const r of rooms){
 const ctx={roomDims:{widthM:r.w,lengthM:r.l,heightM:r.h},rspPosition:{x:r.w/2,y:r.l*0.6,z:1.2},seatingPositions:[
  {id:"a",x:r.w*0.35,y:r.l*0.6,z:1.2,priority:"primary"},{id:"b",x:r.w*0.65,y:r.l*0.6,z:1.2,priority:"primary"},{id:"c",x:r.w/2,y:r.l*0.8,z:1.2,priority:"secondary"}],physicsOptions};
 const p=prepareStage1Context(ctx);
 const pool={evaluate:async(c,o)=>evaluateCandidate(c,p,o)};
 for(const q of [1,2,4]){
  const res=await runStage1SearchForQuantity({...ctx,quantity:q,pool,generationId:null});
  const all=[res.recommendationFinalist,...res.finalists].filter(Boolean);
  console.log(r.w+"x"+r.l,q+"sub",res.recommendationStatus,JSON.stringify(res.qualificationSummary),"pinned",res.recommendationId);
  const seen=new Set();
  for(const f of all){ if(seen.has(f.id))continue; seen.add(f.id); const k=f.qualification; if(k) console.log("   ",f.id,"pinned="+(f.id===res.recommendationId),"keyMatch="+(k.key===f.responseEvidence?.key),"evN="+(f.responseEvidence?.rspCurve?.length),k.status,JSON.stringify(k.p20),k.p19&&("P19 "+k.p19.deviationDb.toFixed(1)),k.p20&&("pri "+(k.p20.primary?.worstDb.toFixed(1))+" sec "+(k.p20.secondary?.worstDb.toFixed(1))),k.unableReason||""); }
 }
}
});