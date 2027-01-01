// ADI: whole-dB commercial screening against canonical RP22 grades.
// The synthetic confirmation records use the actual grading authority, not
// a duplicate threshold table. Acoustic integration is exercised separately.
import assert from "node:assert/strict";
import { test } from "node:test";
import { gradeP19FromRaw, gradeP20FromRaw } from "../src/components/room/bass/completedBassResultPersistence.js";
import { filterPhysicalForSignificance, hasGenuineLevelImprovement, isPhysicalRecommendationAcceptable } from "../src/components/room/bass/improveBassV2/nonIntrusiveHierarchyGate.js";
import { isPhysicalMaterialImprovement, PHYSICAL_L1_L1_THRESHOLD_DB } from "../src/components/room/bass/improveBassV2/physicalMaterialityGate.js";

const seats = ["p1", "p2", "s1", "s2"];
function confirmed(id, ds, {p14=125.78, p14Level=4, p18=20.17, p18Level=3, p19=1.6, target=112, output=112, pass=true}={}) {
  const worst = Math.max(...ds);
  return {
    candidateId:id, candidateKind:id==="current" ? "current" : "position", isPositionCandidate:id!=="current",
    achievedP19VariationDb:p19, achievedP19Level:gradeP19FromRaw(p19), perSeatP19:[],
    achievedP20VariationDb:worst, achievedP20Level:gradeP20FromRaw(worst),
    perSeatP20:ds.map((d,i)=>({seatId:seats[i],isPrimary:i<2,variationDbRaw:d,level:gradeP20FromRaw(d)})),
    achievedP18Hz:p18,p18AchievedLevel:p18Level,transitionHz:100,
    p14AchievedDb:p14,p14AchievedLevel:p14Level,p14TargetDb:target,operatingOutputDb:output,
    requestedP14Pass:pass,physicalValidation:{passed:true},
  };
}
const baseline = () => confirmed("current",[5.16,7.96,4.965,8.22]);
const challenger = (options={}) => confirmed("improved",[4.479,7.86,4.59,7.999],{p14:125.53,p19:1.07,...options});
const allows = (b,c) => isPhysicalRecommendationAcceptable(b,c);

test("Individual primary seat improves, worst group grade unchanged, equal whole P14",()=>{
  const b=baseline(),c=challenger(), copies=structuredClone([b,c]);
  assert.equal(hasGenuineLevelImprovement(b,c),false);
  assert.equal(allows(b,c),true);
  assert.equal(isPhysicalMaterialImprovement(b,c).material,true);
  assert.equal(filterPhysicalForSignificance([c],b).length,1);
  assert.deepEqual([b,c],copies);
});
test("Real whole-dB output capability or grade loss is rejected",()=>{
  assert.equal(allows(baseline(),challenger({p14:124.99})),false);
  assert.equal(allows(baseline(),challenger({p14Level:3})),false);
});
test("Requested output and actual capability remain exact safety checks",()=>{
  assert.equal(allows(baseline(),challenger({pass:false})),false);
  assert.equal(allows(baseline(),challenger({target:125.6,output:125.6})),false);
  assert.equal(allows(baseline(),challenger({target:112,output:111.99})),false);
});
test("No added route when physical validation has failed",()=>{
  const c=challenger();c.physicalValidation.passed=false;
  assert.equal(allows(baseline(),c),false);
});
test("Existing six-whole-dB L1→L1 rule allows meaningful gain, five does not",()=>{
  const b=confirmed("current",[19.2,19.1,10.6,19.0]);
  const c=confirmed("improved",[13.8,13.7,7.5,13.6]);
  const d=confirmed("insufficient",[14.1,14.0,8,14.0]);
  assert.equal(PHYSICAL_L1_L1_THRESHOLD_DB,6);
  assert.equal(allows(b,c),true);
  assert.equal(isPhysicalMaterialImprovement(b,c).material,true);
  assert.equal(isPhysicalMaterialImprovement(b,c).details.improvement,6);
  assert.equal(isPhysicalMaterialImprovement(b,d).material,false);
});
test("Protect secondary-seat grades even with a better primary seat",()=>{
  const c=confirmed("improved",[4.479,7.86,5.16,7.999]);
  assert.equal(allows(baseline(),c),false);
});
test("Protect primary seat safety and actual per-seat damage tolerance",()=>{
  const b=baseline();
  assert.equal(allows(b,confirmed("improved",[4.479,9.10,4.59,7.999])),false);
  assert.equal(allows(b,confirmed("improved",[4.479,7.86,4.59,9.30])),false);
});
test("Protect P18 extension and grade and P19 grade and whole deviation",()=>{
  assert.equal(allows(baseline(),challenger({p18:21.1})),false);
  assert.equal(allows(baseline(),challenger({p18Level:2})),false);
  assert.equal(allows(baseline(),challenger({p19:2.1})),false);
  assert.equal(allows(baseline(),challenger({p19:3.1})),false);
});
test("Fractional-only improvements within existing whole values do not recommend a move",()=>{
  const c=confirmed("improved",[5.15,7.86,4.59,8.1]);
  assert.equal(allows(baseline(),c),false);
});
test("Incomplete or mismatched seat evidence cannot use the new route",()=>{
  const c=challenger();c.perSeatP20[2].seatId="other";
  assert.equal(allows(baseline(),c),false);
});
test("Electronic candidates are unaffected by physical screening",()=>{
  const e={...challenger({p14:124}),candidateId:"calibration-only",candidateKind:"calibration",isPositionCandidate:false};
  assert.deepEqual(filterPhysicalForSignificance([e],baseline()),[e]);
});
