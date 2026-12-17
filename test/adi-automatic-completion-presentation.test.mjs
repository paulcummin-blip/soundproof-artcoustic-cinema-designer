// ADI automatic bass optimisation: one process, one authoritative result.
// Focused checks that the optimisation starts by itself and exactly once, that no
// manual optimisation action remains in ordinary use, and that the dealer wording
// is plain language with no internal reason codes.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  decideAutomaticElectronicRun, claimAutomaticElectronicRun, markSessionBaseDesign,
  buildAutomaticElectronicKey, resetAutomaticElectronicSession, completeAutomaticElectronicRun,
} from "@/components/room/bass/optimiseWorkflow/automaticElectronicOptimisation";
import {
  ADI_COPY, physicalReasonNote, isPhysicalChangeNotRequired, isPhysicalChangeUnassessable, looksLikeReasonCode,
} from "@/components/room/bass/optimiseWorkflow/adiDealerCopy";
import { resolveBassAuthorityState } from "@/components/room/bass/bassAuthorityState";

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

const withEvidence = {
  calculationInProgress: false, canCalculate: true, hasCurrentResult: true, cacheKey: "cal:1",
  baseDesignFingerprint: "base:1", targetKey: "recommended-L2",
  authoritative: { status: "COMPLETE" },
  completedBassAuthority: {
    authorityStatus: "AUTHORITATIVE", currentFingerprint: "cal:1",
    contract: { job: { resultFingerprint: "cal:1", status: "complete" }, selectedCandidate: { candidateId: "c" } },
  },
};
const input = (extra = {}) => ({
  projectId: "p", versionId: "v", shared: withEvidence, readOnly: false, bassActionDisabled: false,
  hasCanonicalInstances: true, workflowBusy: false, recoveryBusy: false, v2Busy: false,
  heavyActionRunning: false, stage2Updating: false, userQuiet: true, isDragging: false, ...extra,
});

test("a newly calculated complete design is optimised automatically, with no button", () => {
  resetAutomaticElectronicSession();
  markSessionBaseDesign("p", "v", "base:1");
  const d = decideAutomaticElectronicRun(input());
  assert.equal(d.run, true);
  assert.equal(d.reason, "session_design_current");
});

test("a changed design (new fingerprint) is reassessed; the unchanged one is not repeated", () => {
  resetAutomaticElectronicSession();
  markSessionBaseDesign("p", "v", "base:1");
  const key = buildAutomaticElectronicKey("base:1", "recommended-L2");
  assert.equal(claimAutomaticElectronicRun("p", "v", key), true);
  // A second request for the same design and target cannot start a duplicate cycle.
  assert.equal(claimAutomaticElectronicRun("p", "v", key), false);
  completeAutomaticElectronicRun("p", "v", key);
  assert.equal(claimAutomaticElectronicRun("p", "v", key), false);
  // A relevant design change is a new identity and is claimed afresh.
  const changed = buildAutomaticElectronicKey("base:2", "recommended-L2");
  assert.equal(claimAutomaticElectronicRun("p", "v", changed), true);
});

test("an unchanged saved cinema reopens without optimisation", () => {
  resetAutomaticElectronicSession();
  const reopened = decideAutomaticElectronicRun(input({ electronicMissing: false }));
  assert.equal(reopened.run, false);
  assert.equal(reopened.reason, "restored_design");
  assert.equal(decideAutomaticElectronicRun(input({ retained: "saved" })).run, false);
});

test("no dealer-facing 'Run ADI Bass Optimisation' action remains", () => {
  for (const f of [
    "src/components/room/bass/optimiseWorkflow/OptimiseAndCalculate.jsx",
    "src/components/room/bass/optimiseWorkflow/AdiOptimiserResults.jsx",
    "src/components/room/bass/optimiseWorkflow/AdiOptimiserProgress.jsx",
  ]) {
    assert.doesNotMatch(read(f), /Run ADI Bass Optimisation|Recheck Bass Performance|Save ADI Result|Re-run ADI|Run ADI again/, f);
  }
});

test("the results panel offers an action only when the parent supplies a recovery label", () => {
  const source = read("src/components/room/bass/optimiseWorkflow/AdiOptimiserResults.jsx");
  assert.match(source, /runAgainLabel = null/);
  assert.match(source, /onRunAgain && runAgainLabel && <button/);
  const host = read("src/components/room/bass/optimiseWorkflow/OptimiseAndCalculate.jsx");
  // The only action passed is gated on a genuine save failure and is the Retry action.
  assert.match(host, /!isPlanPersistenceFailure\(savedJointPlan\?\.failure\?\.status\) \? null : runCalibrationAutoApply/);
  assert.match(host, /runAgainLabel=\{recoveryBusy \? "Retrying…" : RETRY_ASSESSMENT_LABEL\}/);
});

test("dealer wording matches the agreed copy", () => {
  assert.equal(ADI_COPY.CALCULATING, "Calculating bass performance\u2026");
  assert.equal(ADI_COPY.UPDATING, "Updating bass performance\u2026");
  assert.equal(ADI_COPY.OPTIMISING, "Optimising bass performance\u2026");
  assert.equal(ADI_COPY.OPTIMISATION_COMPLETED, "Electronic optimisation completed.");
  assert.equal(ADI_COPY.NO_FURTHER_IMPROVEMENTS, "No meaningful electronic improvement identified. Existing settings retained.");
  assert.equal(ADI_COPY.CANDIDATE_NOT_APPLIED, "A proposed electronic adjustment could not be verified, so it was not applied. Existing settings retained.");
  assert.equal(ADI_COPY.NO_CHANGES_RECOMMENDED, "No changes recommended.");
  assert.equal(ADI_COPY.ASSESSMENT_FAILED, "Bass assessment could not be completed.");
  const first = resolveBassAuthorityState({ calculationInProgress: true });
  assert.equal(first.label, ADI_COPY.CALCULATING);
  const updating = resolveBassAuthorityState({
    calculationInProgress: true,
    completedBassAuthority: { contract: { job: { resultFingerprint: "cal:a" } } },
  });
  assert.equal(updating.label, ADI_COPY.UPDATING);
});

test("physical outcomes are told apart and internal codes are never shown", () => {
  assert.equal(isPhysicalChangeNotRequired("no-material-limitation"), true);
  assert.equal(isPhysicalChangeUnassessable("no-material-limitation"), false);
  for (const code of ["missing-evidence", "no-applicable-groups", "electronics-incomplete", "no-existing-authority", "no-baseline"]) {
    assert.equal(isPhysicalChangeUnassessable(code), true, code);
    assert.equal(looksLikeReasonCode(physicalReasonNote(code)), false, code);
    assert.doesNotMatch(physicalReasonNote(code), /-/, code);
  }
  assert.equal(physicalReasonNote("something-unknown"), null);
  assert.equal(looksLikeReasonCode("no-material-limitation"), true);
  const results = read("src/components/room/bass/optimiseWorkflow/AdiOptimiserResults.jsx");
  assert.doesNotMatch(results, /return gate\?\.(placement|seating)ExclusionReason/);
});

test("a Performance Current band keeps its agreed wording", () => {
  const src = read("src/components/room/bass/bassAuthorityState.js");
  assert.match(src, /label: "Performance Current",\s*message: "Calculated and saved\."/);
});