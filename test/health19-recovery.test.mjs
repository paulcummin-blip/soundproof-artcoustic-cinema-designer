import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveBassAuthorityState as state} from '../src/components/room/bass/bassAuthorityState.js';
import {resolveAssessmentActions as actions,resolveAssessmentStalled as stalled} from '../src/components/room/bass/automaticAssessmentStatus.js';
import {decideAutomaticBassCalculation as decide} from '../src/components/room/bass/automaticBassInitiation.js';
import {confirmedOutdated} from '../src/components/room/bass/bassReconciliationStatus.js';
import {findSavedContractForFingerprint as find} from '../src/components/room/bass/bassIdentityReconciliation.js';
import {buildP14TargetCombinations} from '../src/components/room/bass/p14TargetDefinitions.js';
const old={job:{resultFingerprint:'old'},requestedP14Level:2};
const fixture={completedBassAuthority:{authorityStatus:'STALE',currentFingerprint:'absent',contract:old},lifecycleState:'stale_needs_recalculation'};
const i={isProjectHydrationReady:true,canCalculate:true,userQuiet:true,targetCacheHydrated:true,hasPublishedContract:true,targetKey:'minimum-L1',restoredOutdated:true};
test('installed target differs from prior L2 evidence',()=>{
 const t=buildP14TargetCombinations();assert.equal(t.find(x=>x.key==='minimum-L2').db,112);
 assert.notEqual(t.find(x=>x.key==='minimum-L1').db,112);
 const pair={completedByFingerprint:{old},bankTargets:{'minimum-L2':old}};
 assert.ok(!find({...pair,fingerprint:'absent'})?.contract);
 assert.equal(find({...pair,fingerprint:'old'}).contract,old);
});
for(const preview of [false,true])test('idle recovery before a first queue, preview '+preview,()=>{
 const s=state({...fixture,placementPreviewActive:preview});
 assert.doesNotMatch(s.label,/updating|calculating/i);
 assert.ok(stalled(i));
 assert.ok(actions({...i,stateCode:s.code,stalled:true,stalledForMs:3100}).showRetry);
 assert.equal(actions({...i,stateCode:s.code,stalled:true,readOnly:true,stalledForMs:5000}).showRetry,false);
});
test('a real worker keeps progress without retry',()=>{
 assert.match(state({...fixture,calculationInProgress:true}).label,/Updating/);
 assert.ok(!stalled({...i,calculationInProgress:true}));
});
test('settled miss starts once while reads, active work and matching results suppress recovery',()=>{
 assert.ok(decide(i).run);
 for(const v of [{completedContractMatches:true},{cachedContract:old},{calculationInProgress:true},{alreadyAttempted:true},{targetCacheHydrated:false},{restoredOutdated:false}])assert.ok(!decide({...i,...v}).run);
 for(const v of [{restorationUnavailable:true},{targetCacheHydrated:false},{equivalentInFlight:true},{selectionBlocked:true}])assert.ok(!stalled({...i,...v}));
});
test('unavailable is never missing, previous identity cannot authorise recovery',()=>{
 const v={cacheKey:'a',matched:false,reason:'missing bass row'};
 assert.ok(confirmedOutdated(v,'a'));assert.ok(!confirmedOutdated(v,'b'));
 assert.ok(!confirmedOutdated({...v,readStatus:'unavailable'},'a'));
});
test('confirmed recovery may precede background placement but never a foreground search',()=>{
 const ready={...i,stage2Updating:true,stage2Owner:'bda-rec:fixture'};
 assert.equal(decide(ready).run,true);
 for(const block of [{stage2Owner:'explicit'},{heavyActionRunning:true},{targetCacheHydrated:false},{userQuiet:false},{restoredOutdated:false},{cachedContract:true},{calculationInProgress:true}]) assert.equal(decide({...ready,...block}).run,false);
});
