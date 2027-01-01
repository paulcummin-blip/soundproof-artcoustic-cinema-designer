import test from "node:test";
import assert from "node:assert/strict";
import { assessP18AgainstRequiredExtension, buildBassTargetWarning } from "../src/components/utils/bassDesignPhilosophyAuthority.js";
import { assessP18Extension, P18_THRESHOLDS_BY_BASIS } from "../src/components/utils/p18ExtensionAuthority.js";
import { computeResponseTargetF3, computeCapabilityTargetF3 } from "../src/components/utils/p18PhysicallyQualifiedAuthority.js";
import { artcousticHouseCurveOffsetAt as offset } from "../src/components/utils/artcousticHouseCurve.js";
import { buildPostEqBassCapabilityOutcome } from "../src/components/utils/postEqBassCapabilityOutcome.js";
const subs = (model="SUB4-12", count=4) => Array.from({length:count}, () => ({model}));
const curve = (target, relative) => Array.from({length:371}, (_,i) => {
  const frequency = 15+i*.5;
  return {frequency, spl:target+offset(frequency)+relative(frequency)};
});
const evaluate = (response, target=109, activeSubs=subs(), basis="minimum", extras={}) => {
  const requiredExtensionHz = P18_THRESHOLDS_BY_BASIS[basis].L1;
  return assessP18AgainstRequiredExtension({rspPostEqCurve:response, selectedP14TargetDb:target,
    requiredExtensionHz, activeSubs, ...extras});
};
// Adjust an otherwise fixed synthetic roll-off until its actual smoothed
// crossing is at the specified frequency; never hard-code a calculated result.
function crossingCurve(target, hz) {
  let lo=15, hi=hz+15, response;
  for(let i=0;i<40;i++){
    const centre=(lo+hi)/2;
    response=curve(target,f=>Math.min(1,(f-centre)*2));
    const measured=computeResponseTargetF3(response,target,15);
    const achieved=measured.bounded?measured.upperBoundHz:measured.f3Hz;
    if(achieved==null||achieved>hz) hi=centre; else lo=centre;
  }
  return response;
}
for(const [basis, hz] of [["minimum",35.65],["recommended",30.65]]) {
  test(`P18 fractional ${basis} crossing ${hz} Hz agrees across grade, warning and capability`,()=>{
    const a=evaluate(crossingCurve(109,hz),109,subs(),basis);
    assert.ok(Math.abs(a.achievedExtensionHz-hz)<.0001);
    const grade=assessP18Extension(a.achievedExtensionHz,basis);
    assert.equal(grade.level,1);assert.equal(a.passes,true);assert.equal(a.shortfallHz,null);
    assert.equal(buildBassTargetWarning({p14Pass:true,p18Pass:a.passes}),null);
    const outcome=buildPostEqBassCapabilityOutcome({requestedLevel:1, scalarP14:{level:4,value:123}, achievedP18Level:grade.level, achievedP18FrequencyHz:a.achievedExtensionHz,p18RequiredExtensionAssessment:a});
    assert.equal(outcome.p18Pass,true);
    const bad=evaluate(crossingCurve(109,Math.floor(hz)+1.001),109,subs(),basis);
    assert.equal(bad.passes,false);assert.equal(assessP18Extension(bad.achievedExtensionHz,basis).level,0);
  });
}
test("all eight thresholds: below, exact, fraction above and next whole Hz",()=>{
  for(const [basis, thresholds] of Object.entries(P18_THRESHOLDS_BY_BASIS)) for(const [level,hz] of Object.entries(thresholds)){
    for(const delta of [-.01,0,.01,.99]) assert.ok(assessP18Extension(hz+delta,basis).level>=Number(level.slice(1)));
    assert.ok(assessP18Extension(hz+1,basis).level<Number(level.slice(1)));
  }
});
test("missing response crossing cannot borrow a 15 Hz capability result",()=>{
  const a=evaluate(curve(109,()=>-50));
  assert.equal(a.rspExtensionHz,null);assert.equal(a.capabilityExtensionHz,15);
  assert.equal(a.achievedExtensionHz,null);assert.equal(a.passes,false);
  assert.equal(a.qualification,"response-not-qualified");
});
test("4 SUB2-12 at 120 dBC cannot borrow a 19.88 Hz response crossing",()=>{
  const a=evaluate(crossingCurve(120,19.88),120,subs("SUB2-12",4));
  assert.ok(Math.abs(a.rspExtensionHz-19.88)<.0001);
  assert.equal(a.capabilityExtensionHz,null);assert.equal(a.achievedExtensionHz,null);
  assert.equal(a.passes,false);assert.equal(a.qualification,"capability-not-qualified");
});
test("unknown/mixed product engineering and response-only diagnostics cannot qualify",()=>{
  for(const selected of [[],subs("UNKNOWN-P18",1),[...subs(),{model:"UNKNOWN-P18"}]]) {
    const a=evaluate(curve(109,()=>0),109,selected);
    assert.equal(a.rspExtensionHz,15);assert.equal(a.achievedExtensionHz,null);assert.equal(a.passes,false);
    assert.ok(["missing-engineering-data","preliminary-response-only"].includes(a.qualification));
  }
});
test("isolated floor spike, lone sample, and empty validated range never bound",()=>{
  const a=evaluate(curve(109,f=>f===15?80:-50));
  assert.equal(a.achievedExtensionHz,null);assert.equal(a.achievedExtensionBounded,false);
  assert.equal(computeResponseTargetF3([{frequency:15,spl:150}],109,15).bounded,false);
  assert.equal(computeResponseTargetF3([{frequency:10,spl:150},{frequency:11,spl:150}],109,15).bounded,false);
});
test("genuine deep bass still qualifies, lowered practical target cannot change extension",()=>{
  const response=curve(109,()=>0);
  const a=evaluate(response), b=evaluate(response,109,subs(),"minimum",{canonicalTargetCurve:curve(70,()=>0)});
  assert.equal(a.achievedExtensionHz,15);assert.equal(a.achievedExtensionBounded,true);
  assert.equal(assessP18Extension(a.achievedExtensionHz,"recommended").level,4);
  assert.equal(b.achievedExtensionHz,a.achievedExtensionHz);
});
test("1/2/4 of each real model cannot get worse by adding capacity or improve by requesting more SPL",()=>{
  const response=curve(116,f=>Math.min(0,(f-30)*.75));
  const hz=a=>a.achievedExtensionHz??Infinity;
  for(const model of ["SUB2-12","SUB3-12","SUB4-12"]){
    for(const target of [105,109,112,115,120]){
      const results=[1,2,4].map(count=>hz(evaluate(response,target,subs(model,count))));
      assert.ok(results[1]<=results[0]&&results[2]<=results[1],model+" count");
    }
    for(const count of [1,2,4]){
      const results=[105,109,112,115,120].map(target=>hz(evaluate(response,target,subs(model,count))));
      assert.ok(results.every((x,i)=>i===0||x>=results[i-1]),model+" SPL");
    }
  }
});

test("completed physical failure and missing engineering remain distinct in the shared contract", async()=>{
  const {adaptCurrentBassOptimisationResult}=await import("../src/components/room/bass/bassAnalysisAdapter.js");
  for(const qualification of ["response-not-qualified","capability-not-qualified","missing-engineering-data"]){
    const result=adaptCurrentBassOptimisationResult({detailedStatus:"COMPLETE",optimisationResult:{
      selectedCandidate:{achievedP18FrequencyHz:null,p18AchievedAuthority:{qualification},requestedP14Pass:true,achievedP14Level:1,generatedFilterBank:[]},
      achievedP18FrequencyHz:15,
    },p18TargetBasis:"minimum"});
    const param=result.productAnalysis.parameters.p18;
    assert.equal(param.value,null);assert.equal(param.passedL1,false);
    assert.equal(param.level,qualification==="missing-engineering-data"?null:0);
    assert.equal(result.bassTargets.minimum.p18.level,param.level);
    assert.equal(result.bassTargets.recommended.p18.level,param.level);
  }
});
test("physical P18 rejection is terminal for layout recommendations, not missing worker evidence", async()=>{
  const {classifyCandidateAssessability}=await import("../src/components/room/bass/improveBassV2/confirmedCandidateValidity.js");
  for(const qualification of ["response-not-qualified","capability-not-qualified"]){
    const a=classifyCandidateAssessability({requestedP14Pass:true,achievedP18Hz:null,transitionHz:120,p18Qualification:qualification});
    assert.equal(a.assessable,false);
  }
  assert.equal(classifyCandidateAssessability({requestedP14Pass:true,achievedP18Hz:null,transitionHz:120,p18Qualification:"missing-engineering-data"}).assessable,true);
});
