import test from "node:test";
import assert from "node:assert/strict";
import { earnsSharedSeatChange } from "../src/components/utils/seatBalancedEqSelection.js";
import { performGlobalLevelAlignment } from "../src/components/room/bass/globalLevelAlignment.js";

const c=(pWorst=5,pRms=3,sWorst=6,sRms=3,grades=[3,2,4,1],pSeatGrade=2,sSeatGrade=1)=>({
  authority:{achievedP14Db:114,achievedP18FrequencyHz:30},
  profile:{grades, primary:{worst:pWorst,rms:pRms},secondary:{worst:sWorst,rms:sRms},
    seats:[{id:"p",primary:true,worst:pWorst,rms:pRms,level:pSeatGrade},{id:"s",primary:false,worst:sWorst,rms:sRms,level:sSeatGrade}]}
});
test("Actual whole dB, not an integer display crossing, earns a new correction",()=>{
  assert.equal(earnsSharedSeatChange(c(5.1),c(4.9),true),false);
  assert.equal(earnsSharedSeatChange(c(5.2),c(4.2),true),true);
  assert.equal(earnsSharedSeatChange(c(5.2),c(4.4),true),false);
});
test("Pill upgrades matter even without whole dB changes; P19 sacrifices must earn their keep",()=>{
  assert.equal(earnsSharedSeatChange(c(),c(5,3,6,3,[4,2,4,1]),true),true);
  assert.equal(earnsSharedSeatChange(c(),c(4.8,3,6,3,[3,2,3,1]),true),false);
  assert.equal(earnsSharedSeatChange(c(),c(3.9,3,6,3,[3,2,3,1]),true),true);
  assert.equal(earnsSharedSeatChange(c(),c(3,3,6,3,[2,2,4,1]),true),false);
});
test("Secondary refinement must preserve primary seat level and actual whole-dB response",()=>{
  assert.equal(earnsSharedSeatChange(c(),c(5,3,4,3,[3,2,4,1],1),false),false);
  assert.equal(earnsSharedSeatChange(c(),c(6.1,3,4,3),false),false);
  assert.equal(earnsSharedSeatChange(c(),c(5,3,4,3),false),true);
  // A large gain relative to A is not enough if it is only fractional
  // relative to the simpler qualified B solution.
  assert.equal(earnsSharedSeatChange(c(4,2,5,2),c(4,2,4.7,1.7),false),false);
});
test("Matched shared listening-area output is not recentered on the RSP",()=>{
  const rsp=Array.from({length:100},(_,i)=>({frequency:20+i*1.5,spl:103}));
  const target=rsp.map(p=>({...p,spl:100}));
  const args={rspPostEqCurve:rsp,canonicalTargetCurve:target,assessmentStartHz:30,assessmentEndHz:120,p14HeadroomDb:5};
  assert.notEqual(performGlobalLevelAlignment(args).recommendedTrimDb,0);
  const result=performGlobalLevelAlignment({...args,preserveOperatingLevel:true});
  assert.equal(result.recommendedTrimDb,0);
  assert.equal(result.originalP19Db,result.alignedP19Db);
});
