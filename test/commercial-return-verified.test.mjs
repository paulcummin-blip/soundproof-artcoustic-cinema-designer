import test from "node:test";
import assert from "node:assert/strict";
import { retainedAssessment } from "../src/components/room/bass/optimiserPlan/retainedAssessment.js";
import { stampCompletion } from "../src/components/room/bass/optimiserPlan/adiCompletion.js";
import { resolveLandedPlanRecovery } from "../src/components/room/bass/optimiserPlan/resolveLandedPlanRecovery.js";
import { OPTIMISER_PLAN_VERSION as version, OPTIMISER_FAILURE_STATUS as failure } from "../src/components/room/bass/optimiserPlan/optimiserPlanConstants.js";
import { V2_ENGINE_REVISION } from "../src/components/room/bass/improveBassV2/v2EngineRevision.js";

const scope = { projectId: "internal", versionId:"one" };
const opts = { ...scope, shared:{ cacheKey:"cal:requested", baseDesignFingerprint:"room" } };
const outcome = "no_useful_improvement";
const runId = "original";
const saved = stampCompletion({
  ...scope, planVersion:version, engineVersion:"stage2-canonical-v2", engineRevision:V2_ENGINE_REVISION,
  baseDesignFingerprint:"room", designFingerprint:"cal:requested", resultFingerprint:"cal:requested",
  run:{ runId, outcome, terminal:true, evidenceContractVersion:version },
  recordKind:"run_evidence", terminalOutcome:outcome,
  terminalTrace:{ ...scope, runId, engineStatus:"complete", baselineValid:true, designFingerprint:"cal:requested", planSave:"acknowledged" }
}, {outcome});
const interrupted = {...saved, failure:{status:failure.PLAN_VERIFICATION_UNAVAILABLE, runId}};
const landed = { currentPlan:interrupted, storedPlan:structuredClone(interrupted),
  compatibility:{ok:true}, editingAuthorised:true, conflictingPending:false };

test("An exact saved no-change assessment covers a revisit",()=>{
  assert.equal(retainedAssessment(saved, opts),"saved");
  assert.equal(retainedAssessment(interrupted, opts),"verify");
  assert.equal(retainedAssessment({...saved, terminalTrace:{...saved.terminalTrace,planSave:"requested"}},opts),null);
});
test("No substitution across target, scope, geometry, run, schema or newer input",()=>{
  for (const other of [{projectId:"other"},{versionId:"other"},{superseded:true},
    {shared:{...opts.shared,cacheKey:"cal:another"}},{shared:{...opts.shared,baseDesignFingerprint:"another"}}]) {
    for (const p of [saved,interrupted]) assert.equal(retainedAssessment(p,{...opts,...other}),null);
  }
  for (const change of [{resultFingerprint:"wrong"},{engineRevision:"old"},{planVersion:1},
    {engineVersion:"other"},{run:{...saved.run,terminal:false}},{completion:{...saved.completion,complete:false}},
    {completion:{...saved.completion,runId:"other"}},{decisionApplied:true},
    {terminalTrace:{...saved.terminalTrace,baselineValid:false}}]){
    for (const p of [saved,interrupted]) assert.equal(retainedAssessment({...p,...change},opts),null);
  }
});
test("Unavailable verification cannot confirm a save by itself",()=>{
  for (const change of [{editingAuthorised:false},{conflictingPending:true},{storedPlan:null},
    {storedPlan:{...interrupted,notes:["changed"]}},{compatibility:{ok:false}},
    {sharedProof:{required:true,established:false}}])
    assert.equal(resolveLandedPlanRecovery({...landed,...change}).recover,false);
  const proof=resolveLandedPlanRecovery(landed);
  assert.equal(proof.recover,true);
  assert.equal(retainedAssessment(proof.acknowledgedPlan,opts),"saved");
  assert.equal(interrupted.failure.status,failure.PLAN_VERIFICATION_UNAVAILABLE);
});
test("Never recover an incomplete or differently failed assessment through this route",()=>{
  for(const patch of [{failure:{runId,status:failure.PLAN_SAVE_FAILED}},
    {failure:{runId,status:failure.PLAN_OUTCOME_UNVERIFIED}},
    {failure:{...interrupted.failure,runId:"wrong"}},
    {completion:{...saved.completion,electronicChangesApplied:true}},
    {run:{...saved.run,failure:"rejected"}}]){
    const plan={...interrupted,...patch};
    assert.equal(retainedAssessment(plan,opts),null);
    assert.equal(resolveLandedPlanRecovery({...landed,currentPlan:plan,storedPlan:plan}).recover,false);
  }
});

import { decideAutomaticElectronicRun, markSessionBaseDesign } from "../src/components/room/bass/optimiseWorkflow/automaticElectronicOptimisation.js";
test("Revisiting a marked design reuses valid evidence, a different target still starts",()=>{
  const shared = {...opts.shared, targetKey:"minimum-L2",
    completedBassAuthority:{authorityStatus:"AUTHORITATIVE",contract:{job:{resultFingerprint:opts.shared.cacheKey},selectedCandidate:{id:"c"}}}};
  const action = plan=>decideAutomaticElectronicRun({...scope,shared,hasCanonicalInstances:true,userQuiet:true,
    retained:retainedAssessment(plan,{...opts,shared})});
  markSessionBaseDesign(scope.projectId,scope.versionId,shared.baseDesignFingerprint);
  assert.equal(action(saved).reason,"saved_assessment");
  assert.equal(action(interrupted).reason,"verify_retained_plan");
  shared.targetKey="minimum-L3";
  shared.cacheKey="cal:other";
  assert.equal(action(saved).run,false); // obsolete authority
  shared.completedBassAuthority.contract.job.resultFingerprint=shared.cacheKey;
  assert.equal(action(saved).run,true);
});

test("Family applied trade-off can return only through both sides of the verified transition", () => {
  const receipt = {...scope,runId,status:"verified",baselineCacheKey:"before",resultFingerprint:"cal:requested",
    candidateId:"two",changes:[{label:"Sub 2 · Phase",from:"0°",to:"10°"}]};
  const applied = stampCompletion({...saved, engineVersion:null, baseDesignFingerprint:"before-base",
    terminalTrace:{...saved.terminalTrace,designFingerprint:"before"},cacheKey:"cal:requested",decisionApplied:true,
    electronicApplyDecision:{verified:true,runId,candidateId:"two",receipt}
  },{outcome:"trade_off",electronicChangesApplied:true});
  const shared = {...opts.shared,completedBassAuthority:{authorityStatus:"AUTHORITATIVE",
    contract:{fingerprints:{baseDesign:"room"},job:{resultFingerprint:receipt.resultFingerprint},selectedCandidate:{id:"two"}}}};
  const check = (p=applied,r=receipt,live=shared) => retainedAssessment(p,{...opts,receipt:r,shared:live});
  assert.equal(check(),"saved");
  for(const patch of [{baselineCacheKey:"wrong"},{projectId:"other"},{candidateId:"other"},{runId:"other"},
    {changes:[]},{status:"pending"},{operation:"restore"},{resultFingerprint:"wrong"}])
    assert.equal(check(applied,{...receipt,...patch}),null);
  assert.equal(check(applied,receipt,{...shared,baseDesignFingerprint:"wrong"}),null);
  assert.equal(check(applied,receipt,{...shared,completedBassAuthority:null}),null);
  assert.equal(check({...applied,decisionApplied:false}),null);
  assert.equal(check({...applied,terminalTrace:{...applied.terminalTrace,planSave:"requested"}}),null);
});
