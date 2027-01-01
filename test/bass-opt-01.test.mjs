import test from "node:test";
import assert from "node:assert/strict";
import { integrationAcceptanceObjective, integrationImprovements, integrationSafetyIssues } from "../src/components/room/bass/improveBassV2/crossoverIntegrationSearch.js";
import { gradeP19, gradeP20 } from "../src/components/utils/rp22/bassGradingAuthority.js";
import { assessP18AgainstRequiredExtension } from "../src/components/utils/bassDesignPhilosophyAuthority.js";
import { normaliseHouseCurveToP14Total } from "../src/components/utils/p14HouseCurveNormalisation.js";
import { artcousticHouseCurveOffsetAt as offset } from "../src/components/utils/artcousticHouseCurve.js";

const s=(seatId,isPrimary,variationDbRaw)=>({seatId,isPrimary,variationDbRaw,level:gradeP20(variationDbRaw)});
const base={achievedP19VariationDb:.8,achievedP20VariationDb:8.3,p14HeadroomDb:10,
  assessmentStartHz:20,assessmentEndHz:131,physicalValidation:{passed:true},
  perSeatP20:[s("a",true,5.02),s("b",true,8),s("c",false,8.3)]};
const safer={...base,achievedP19VariationDb:1.1,perSeatP20:[s("a",true,4),s("b",true,4.9),s("c",false,8.3)]};

test("primary improvements survive an unchanged worst secondary seat and a small same-L4 RSP trade",()=>{
  assert.equal(integrationAcceptanceObjective(base,safer),"p20");
  assert.deepEqual(integrationSafetyIssues(base,safer),[]);
  assert.equal(integrationImprovements(base,safer).primaryP20DeltaDb,3.1);
  assert.equal(gradeP19(base.achievedP19VariationDb),gradeP19(safer.achievedP19VariationDb));
});
test("same L4 margin is bounded; any grade drop, insufficient headroom or seat regression rejects",()=>{
  for(const [label,patch] of [
    ["RSP >1 dB",{achievedP19VariationDb:1.85}],
    ["RSP lower grade",{achievedP19VariationDb:3.1}],
    ["Primary regression",{perSeatP20:[s("a",true,5.6),s("b",true,4.9),s("c",false,8.3)]}],
    ["Secondary regression",{perSeatP20:[s("a",true,4),s("b",true,4.9),s("c",false,10.4)]}],
    ["Headroom",{p14HeadroomDb:8.9}],
    ["Band",{assessmentEndHz:132}],
    ["Physical",{physicalValidation:{passed:false}}],
    ["Missing evidence",{perSeatP20:[]}],
  ]) assert.ok(integrationSafetyIssues(base,{...safer,...patch}).length,label);
  assert.ok(integrationSafetyIssues({...base,achievedP19VariationDb:3.5},{...safer,achievedP19VariationDb:3.8}).includes("RSP P19 regression"));
});
test("existing tenth dB P19/P20 thresholds are unchanged",()=>{
  assert.equal(gradeP19(3.04),4);assert.equal(gradeP19(3.06),3);
  assert.equal(gradeP20(5.021928),2);assert.equal(gradeP20(5.06),1);
});

const shape=[15,20,25,31.5,40,50,63,80,100,120,150,200,400].map(f=>({frequency:f,offsetDb:offset(f)}));
const anchor=t=>normaliseHouseCurveToP14Total({houseCurveShape:shape,selectedP14TargetDb:t,requiredExtensionHz:20,upperLfeHz:120}).operatingCurveOffsetDb;
const curve=(ref,residual=0)=>Array.from({length:371},(_,i)=>({frequency:15+i*.5,spl:ref+offset(15+i*.5)+residual}));
const evaluate=(response,patch={})=>assessP18AgainstRequiredExtension({
  rspPostEqCurve:response,selectedP14TargetDb:112,requiredExtensionHz:30,
  productCurveMinHz:20,activeSubs:Array.from({length:4},()=>({model:"SUB3-12"})),
  responseDomain:"p14-total-normalised",...patch});
test("P18 uses the immutable per-frequency target for a broadband-normalised received curve",()=>{
  const response=curve(anchor(112));
  const a=evaluate(response);
  assert.ok(Math.abs(a.achievedExtensionHz-20.174304902402206)<.001);
  assert.ok(a.rspExtensionHz<=20.01);
  assert.equal(evaluate(response,{responseDomain:"per-frequency"}).qualification,"response-not-qualified");
  assert.equal(evaluate(response,{canonicalTargetCurve:curve(60)}).achievedExtensionHz,a.achievedExtensionHz);
});
test("P18 still requires received response and genuine capability",()=>{
  const a=evaluate(curve(anchor(112),-20));assert.equal(a.achievedExtensionHz,null);assert.equal(a.passes,false);
  const b=evaluate(curve(anchor(120)),{selectedP14TargetDb:120,activeSubs:Array.from({length:4},()=>({model:"SUB2-12"}))});
  assert.equal(b.achievedExtensionHz,null);assert.equal(b.passes,false);assert.equal(b.qualification,"capability-not-qualified");
});
