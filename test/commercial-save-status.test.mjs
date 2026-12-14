import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {test} from 'node:test';
const loader=readFileSync("src/components/hooks/useProjectLoader.jsx","utf8");
const start=loader.indexOf('// SHARE-02B:',loader.indexOf('return registerElectronicPersistence('));
const end=loader.indexOf("const savedPlan = savedVersion",start);
assert.ok(start>0 && end>start);
const code=loader.slice(start,end);
async function run({mode="owned",mismatch=false,conflict=false,delay=0}={}){
 const row={id:mismatch?"incorrect":"v",project_id:"p",design_state:{}};
 let reads=0;
 const read=async()=>{reads++;if(delay)await new Promise(resolve=>setTimeout(resolve,delay));return row};
 const env={projectId:"p",versionId:"v",getSaveMode:()=>mode,saveCompletedPlan:{run:{runId:"r"}},
  getOptimiserPlanAuthority:()=>({run:{runId:"r"}}),saveBaselineRef:{current:{}},
  assertDesignUnchanged:async()=>{if(conflict) throw Object.assign(new Error("changed"),{code:"CONFLICT"});return read()},
  readProjectVersionRecord:read,planSaveDeadline:(_,fn)=>fn(),verificationError:msg=>new Error(msg),
  DESIGN_CONFLICT:"CONFLICT"};
 const admit=new Function(...Object.keys(env),'return (async()=>{'+code+'return savedVersion;}})()');
 const t=performance.now();
 const result=await admit(...Object.values(env));
 assert.equal(result,row);
 return {reads,ms:Math.round(performance.now()-t)};
}
test("owned admission retains identity and conflict fences. Shared path still forces its own read",async()=>{
 const sample=await run({delay:125}); console.log("plan admission at 125 ms per read",sample);
 assert.equal(sample.reads,1);
 assert.equal((await run({mode:"server"})).reads,1);
 for(const mode of ["owned","server"]) await assert.rejects(run({mode,mismatch:true}),/changed/);
 await assert.rejects(run({conflict:true}),/changed/);
 assert.match(loader,/const writePlan = async plan => \{[\s\S]*?row = await read\(\)/);
 assert.match(loader,/const read = async \(\) => \{\s*const row=await readProjectVersionRecord\(versionId,\{force:true\}\)/);
});

import { assessmentFailureStatus, previousResultOnly } from '../src/components/room/bass/optimiseWorkflow/assessmentFailureStatus.js';
import { computeIncidentFingerprint } from '../base44/shared/systemHealth/incidentFingerprint.js';
import { currentPlacementFailure } from '../src/components/room/bass/improveBassV2/currentPlacementEvidence.js';
test('Reference rejection cannot inherit the Family recalculation message or incident fingerprint',()=>{
 const actual=currentPlacementFailure({physicalRejection:{passed:false,violations:['front-wall-intersection']}});
 const placement=assessmentFailureStatus(actual);
 assert.equal(placement.title,"Subwoofer position rejected");
 assert.equal(placement.operation,assessmentFailureStatus({failureKind:actual.code}).operation);
 const family=assessmentFailureStatus({failurePhase:"recalculating"});
 const key=operation=>computeIncidentFingerprint({operation,component:"user_experience",errorCode:"ADI_OPTIMISATION_FAILED"});
 assert.notEqual(key(family.operation),key(placement.operation));
 assert.doesNotMatch(family.title,/completed/i);
 assert.equal(new Set([family.operation,placement.operation,assessmentFailureStatus({},true).operation,assessmentFailureStatus({}).operation]).size,4);
});
test('previous result on failure or timeout cannot announce a fresh completion',()=>{
 assert.equal(previousResultOnly(true,true,false),true);
 assert.equal(previousResultOnly(true,false,true),true);
 assert.equal(previousResultOnly(true,false,false),false);
 assert.equal(previousResultOnly(false,true,false),false);
 const panel=readFileSync('src/components/room/bass/optimiseWorkflow/AdiOptimiserResults.jsx','utf8');
 assert.match(panel,/previousAssessment \? "Previous saved assessment"/);
 assert.match(panel,/previousAssessment \? "The latest assessment did not finish/);
 assert.match(panel,/previousAssessment \? "Previously applied and verified"/);
});
