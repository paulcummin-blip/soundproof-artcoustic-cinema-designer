// Five-finalist ADI assurance: original three slots, whole-dB seat-to-RSP
// screening, conservative additional slot, and the existing canonical gate.
import { test } from "vitest";
import assert from "node:assert/strict";
import {
  computeProxyCandidateMetrics, promoteProxyChallengers, promoteSeatInformedChallengers,
} from "../components/room/bass/improveBassV2/proxyCandidateMetrics.js";
import { selectConfirmedRecommendations } from "../components/room/bass/improveBassV2/confirmedRecommendationSelection.js";
import { gradeP19FromRaw, gradeP20FromRaw } from "../components/room/bass/completedBassResultPersistence.js";
import { STAGE2_CANONICAL_VERSION } from "../components/room/bass/stage2/stage2Constants.js";

const seats = [{id:"p",priority:"primary"},{id:"s",priority:"secondary"}];
const tune = [{delayMs:0,gainDb:0,polarity:0}];
function transfer(p, s) {
  return {
    seatIds:["rsp","p","s"], seatPriorityMap:seats.map(row=>[row.id,row.priority]),
    perSourcePerSeatComplexTransfers: [["rsp",0],["p",p],["s",s]].map(([seatId,d])=>({
      seatId, points:[20,40,80,120].map(frequency=>({frequency,re:Math.pow(10,d/20),im:0})),
    })),
  };
}
function metric(p,s) {
  return computeProxyCandidateMetrics(transfer(p,s),tune,{includeSeatDeviations:true}).proxySeatDeviations;
}
function row(id, p, s, rspRange, seatRange) {
  return {id,finalist:{familyId:id},proxyResult:{
    proxyRspRange:rspRange,proxyWorstSeatRange:seatRange,proxyBalancedRange:Math.max(rspRange,seatRange),
    proxySeatDeviations:metric(p,s),
  }};
}
const candidates = [
  row("legacy-rsp",8,4,1,12),
  row("legacy-seat",8,4,12,1),
  row("legacy-balanced",8,4,5,5),
  row("priority-first",1,12,20,20),
  row("protect-secondary",3,4,21,21),
  row("other",2,6,22,22),
  {...row("current",7,4,0,0),isCurrent:true},
];
test("seat-to-RSP proxy uses actual difference, not each seat's flatness, and whole dB",()=>{
  const raw=transfer(2.74,5.16);
  const original=computeProxyCandidateMetrics(raw,tune);
  const withSeats=computeProxyCandidateMetrics(raw,tune,{includeSeatDeviations:true});
  const {proxySeatDeviations,...same}=withSeats;
  assert.deepEqual(same,original);
  assert.equal(proxySeatDeviations.primaryWorstDb,2);
  assert.equal(proxySeatDeviations.allWorstDb,5);
  assert.equal(metric(2.65,5.04).primaryWorstDb,2);
  assert.equal(metric(2.65,5.04).allWorstDb,5);
  assert.ok(original.proxyWorstSeatRange<1e-6);
});
test("original three same order; additional priority seat then protected secondary candidate",()=>{
  const old=promoteProxyChallengers(candidates,3).map(x=>x.id);
  const five=promoteSeatInformedChallengers(candidates,5,metric(7,4));
  assert.deepEqual(five.slice(0,3).map(x=>x.id),old);
  assert.deepEqual(five.slice(3).map(x=>x.id),["priority-first","protect-secondary"]);
  assert.equal(five[3].seatInformedPromotion,"primary-consistency");
  assert.equal(five[4].seatInformedPromotion,"secondary-protection");
  assert.equal(new Set(five.map(x=>x.id)).size,5);
  assert.ok(!five.some(x=>x.isCurrent));
});
test("missing comparable Current falls back to legacy diversity; smaller pools remain valid",()=>{
  assert.deepEqual(promoteSeatInformedChallengers(candidates,5,null).map(x=>x.id),
    promoteProxyChallengers(candidates,5).map(x=>x.id));
  assert.deepEqual(promoteSeatInformedChallengers(candidates.slice(0,2),5,metric(7,4)).map(x=>x.id),
    promoteProxyChallengers(candidates.slice(0,2),3).map(x=>x.id));
});
function confirmed(id, p, s, hz=20) {
  return {
    candidateId:id,candidateKind:id==="current"?"current":"position",isPositionCandidate:id!=="current",
    achievedP19VariationDb:1,achievedP19Level:gradeP19FromRaw(1),perSeatP19:[],
    achievedP20VariationDb:Math.max(p,s),achievedP20Level:gradeP20FromRaw(Math.max(p,s)),
    perSeatP20:[p,s].map((d,i)=>({seatId:seats[i].id,isPrimary:i===0,variationDbRaw:d,level:gradeP20FromRaw(d)})),
    achievedP18Hz:hz,p18AchievedLevel:3,transitionHz:100,
    p14AchievedDb:125,p14AchievedLevel:4,p14TargetDb:112,operatingOutputDb:112,requestedP14Pass:true,
    physicalValidation:{passed:true},assessmentStartHz:hz,assessmentEndHz:100,
    canonicalAuthorityReceipt:{selectedCandidateId:id,postEqCurveSignature:"test-"+id},
    timingVersion:STAGE2_CANONICAL_VERSION,
    appliedTuning:[{sourceId:"sub",delayMs:0,gainDb:0,polarity:0}],
  };
}
test("extra candidates cannot lose a secondary P20 grade or LF extension",()=>{
  const baseline=confirmed("current",7,4);
  const lostGrade={...confirmed("grade-loss",3,5.3),seatInformedPromotion:"primary-consistency"};
  const weakerExtension={...confirmed("extension-loss",3,4,21),seatInformedPromotion:"secondary-protection"};
  const safe={...confirmed("safe",3,4),seatInformedPromotion:"primary-consistency"};
  const check=selectConfirmedRecommendations([lostGrade,weakerExtension,safe],{validationContext:{seats}},baseline);
  const grade=check.evaluations.find(x=>x.candidateId==="grade-loss");
  const extension=check.evaluations.find(x=>x.candidateId==="extension-loss");
  assert.equal(grade.status,"safety-rejected");
  assert.equal(grade.secondaryGradeLoss,true);
  assert.equal(extension.status,"safety-rejected");
  assert.equal(extension.extensionWorse,true);
  assert.equal(check.winner?.candidateId,"safe");
});
