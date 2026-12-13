import {test} from "node:test";
import assert from "node:assert/strict";
import { assessP18Extension } from "@/components/utils/p18ExtensionAuthority";
import { validateAssessmentEnvelopeAuthority } from "@/components/room/bass/completedBassResultPersistence";
import { hasCurrentUnassessedResponse, resolveBassAuthorityState } from "@/components/room/bass/bassAuthorityState";

const unavailable = { status: "complete", level: 0, notAssessable: true, value: null, reason: "p14-operating-point-not-achieved" };
const curve = [{frequency:30,spl:90}];
const contract = {
  job: { resultFingerprint: "fp" }, assessmentEnvelope: {},
  graphPayload: { referenceEq: curve, postEqRspCurve: curve },
  productAnalysis: { parameters: { p14: {pass:false}, p18: {value:null, level:null}, p19: unavailable, p20: unavailable } },
};
const authority = { authorityStatus: "AUTHORITATIVE", currentFingerprint:"fp", contract };

test("absence of a crossing cannot become a 0 Hz Level 4", () => {
  for (const value of [null,undefined,"",false]) assert.equal(assessP18Extension(value).level,null);
  assert.equal(assessP18Extension(30.65,"minimum").level,2);
  assert.equal(assessP18Extension(18.5,"minimum").level,4);
});
test("an invalid saved extension is rejected without discarding valid non-assessments", () => {
  const copy = structuredClone(contract);
  assert.equal(validateAssessmentEnvelopeAuthority(copy).valid,true);
  copy.productAnalysis.parameters.p18 = {value:null, level:4, designHz:0};
  assert.equal(validateAssessmentEnvelopeAuthority(copy).reason,"p18-grade-without-extension");
});
test("current non-assessment explains why a retry cannot supply P20, keeping genuine stale and failed states", () => {
  const input = { completedBassAuthority: authority, engineeringFingerprint:"eng", publicationBassFingerprint:"fp",
    publicationAttempt:{fingerprint:"eng",status:"not_ready",gates:[{ok:false,key:"p20_available",label:"P20 seats"}]} };
  assert.equal(resolveBassAuthorityState(input).label,"Bass target not reached");
  assert.equal(hasCurrentUnassessedResponse({...authority,currentFingerprint:"other"}),false);
  assert.equal(hasCurrentUnassessedResponse({...authority,authorityStatus:"STALE"}),false);
  assert.equal(hasCurrentUnassessedResponse({...authority,authorityStatus:"NOT_VERIFIED"}),false);
  assert.notEqual(resolveBassAuthorityState({...input,calculationInProgress:true}).label,"Bass target not reached");
  assert.notEqual(resolveBassAuthorityState({...input,publicationAttempt:{fingerprint:"eng",status:"failed"}}).label,"Bass target not reached");
});
