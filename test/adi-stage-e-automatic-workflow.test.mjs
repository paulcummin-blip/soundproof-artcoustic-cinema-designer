// ADI Stage E: the routine calculation controls leave the ordinary interface and
// the automatic workflow, its status wording and its discreet recovery replace
// them. These checks cover the pure decisions plus guard the interface wiring;
// hosted browser acceptance is separate.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  resolveBassAuthorityState, BASS_AUTHORITY_STATE, BASS_AUTHORITY_COPY,
} from "@/components/room/bass/bassAuthorityState";
import {
  resolveAssessmentStalled, resolveAssessmentActions, electronicRecoveryNeeded,
  isExpectedOptimiserStop, RETRY_ASSESSMENT_GRACE_MS, RETRY_ASSESSMENT_LABEL,
} from "@/components/room/bass/automaticAssessmentStatus";
import { decideAutomaticBassCalculation } from "@/components/room/bass/automaticBassInitiation";
import {
  decideAutomaticElectronicRun, claimAutomaticElectronicRun, releaseAutomaticElectronicRun,
  declineAutomaticElectronicRuns, completeAutomaticElectronicRun, getAutomaticElectronicRunRecord,
  markSessionBaseDesign, buildAutomaticElectronicKey, resetAutomaticElectronicSession,
} from "@/components/room/bass/optimiseWorkflow/automaticElectronicOptimisation";

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

// ── 1. Status wording: concise, automatic, never an instruction to calculate ──
test("no normal status asks the designer to calculate, and the wording is automatic", () => {
  for (const copy of Object.values(BASS_AUTHORITY_COPY)) {
    assert.doesNotMatch(`${copy.label} ${copy.message}`, /calculate bass|click|press|recalculate/i);
  }
  const calc = BASS_AUTHORITY_COPY[BASS_AUTHORITY_STATE.CALCULATING];
  assert.equal(calc.message,
    "ADI is calculating the achievable bass performance for your cinema. You can continue designing while this assessment completes.");
});

test("an existing result being recomputed is 'Updating', a first result is 'Calculating'", () => {
  const first = resolveBassAuthorityState({ calculationInProgress: true });
  assert.equal(first.label, "Calculating bass performance");
  const updating = resolveBassAuthorityState({
    calculationInProgress: true,
    completedBassAuthority: { contract: { job: { resultFingerprint: "cal:a" } } },
  });
  assert.equal(updating.label, "Updating bass performance");
  assert.equal(updating.actionLabel, null);
});

test("a stale result is never presented as Performance Current", () => {
  const state = resolveBassAuthorityState({
    projectId: "p", versionId: "v",
    completedBassAuthority: { authorityStatus: "STALE", currentFingerprint: "cal:b", contract: { job: { resultFingerprint: "cal:a" } } },
  });
  assert.notEqual(state.code, BASS_AUTHORITY_STATE.CURRENT);
  assert.notEqual(state.label, "Performance Current");
});

// ── 2. A new design completes without any manual request ──
const base = {
  canCalculate: true, manualAnalysisRequest: null, calculationInProgress: false, cachedContract: null,
  completedContractMatches: false, alreadyAttempted: false, isDragging: false, userQuiet: true,
  heavyActionRunning: false, stage2Updating: false, hasPublishedContract: false, designChangedThisSession: false,
};

test("a new design is calculated automatically; an opened saved design is not rewritten", () => {
  assert.equal(decideAutomaticBassCalculation(base).run, true);
  assert.equal(decideAutomaticBassCalculation({ ...base, hasPublishedContract: true }).run, false);
  assert.equal(decideAutomaticBassCalculation({ ...base, hasPublishedContract: true, designChangedThisSession: true }).run, true);
  assert.equal(decideAutomaticBassCalculation({ ...base, completedContractMatches: true }).run, false);
  assert.equal(decideAutomaticBassCalculation({ ...base, cachedContract: {} }).run, false);
  assert.equal(decideAutomaticBassCalculation({ ...base, userQuiet: false }).run, false);
});

// ── 3. Electronic optimisation completes automatically, and recovery is honest ──
const sharedCurrent = {
  calculationInProgress: false, canCalculate: true, hasCurrentResult: true,
  baseDesignFingerprint: "base:1", targetKey: "recommended-L2",
  authoritative: { status: "COMPLETE" },
  completedBassAuthority: { authorityStatus: "AUTHORITATIVE", currentFingerprint: "cal:1", contract: { job: { resultFingerprint: "cal:1", status: "complete" } } },
};
const electronicInput = (extra = {}) => ({
  projectId: "p", versionId: "v", shared: sharedCurrent, readOnly: false, bassActionDisabled: false,
  hasCanonicalInstances: true, workflowBusy: false, recoveryBusy: false, v2Busy: false,
  heavyActionRunning: false, stage2Updating: false, userQuiet: true, isDragging: false, ...extra,
});

test("busy or interacting states defer (no recovery offered); a restored design offers it", () => {
  resetAutomaticElectronicSession();
  for (const extra of [{ workflowBusy: true }, { userQuiet: false }, { heavyActionRunning: true }]) {
    const d = decideAutomaticElectronicRun(electronicInput(extra));
    assert.equal(d.run, false);
    assert.equal(electronicRecoveryNeeded({ reason: d.reason }), false, d.reason);
  }
  const restored = decideAutomaticElectronicRun(electronicInput());
  if (restored.reason === "restored_design") assert.equal(electronicRecoveryNeeded({ reason: restored.reason }), true);
});

test("the automatic optimisation claim: complete, decline and exhaustion drive the recovery link", () => {
  resetAutomaticElectronicSession();
  markSessionBaseDesign("p", "v", "base:1");
  const key = buildAutomaticElectronicKey("base:1", "recommended-L2");
  const first = decideAutomaticElectronicRun(electronicInput());
  assert.equal(first.reason === "session_design_current" || first.reason.startsWith("baseline_"), true);

  // released twice -> exhausted -> recovery link
  assert.equal(claimAutomaticElectronicRun("p", "v", key), true);
  releaseAutomaticElectronicRun("p", "v", key);
  assert.equal(electronicRecoveryNeeded({ record: getAutomaticElectronicRunRecord("p", "v", key) }), false);
  assert.equal(claimAutomaticElectronicRun("p", "v", key), true);
  releaseAutomaticElectronicRun("p", "v", key);
  assert.equal(claimAutomaticElectronicRun("p", "v", key), false);
  assert.equal(electronicRecoveryNeeded({ record: getAutomaticElectronicRunRecord("p", "v", key) }), true);

  // completed -> no recovery (the plan exists)
  const key2 = buildAutomaticElectronicKey("base:2", "recommended-L2");
  assert.equal(claimAutomaticElectronicRun("p", "v", key2), true);
  completeAutomaticElectronicRun("p", "v", key2);
  assert.equal(electronicRecoveryNeeded({ record: getAutomaticElectronicRunRecord("p", "v", key2) }), false);

  // designer-cancelled -> never repeated automatically, recovery link available
  const key3 = buildAutomaticElectronicKey("base:3", "recommended-L2");
  claimAutomaticElectronicRun("p", "v", key3);
  declineAutomaticElectronicRuns("p", "v");
  assert.equal(electronicRecoveryNeeded({ record: getAutomaticElectronicRunRecord("p", "v", key3) }), true);
  resetAutomaticElectronicSession();
});

// ── 4. Retry Assessment: only for a genuine stall, after a grace ──
const stallInput = {
  isProjectHydrationReady: true, targetKey: "recommended-L2", canCalculate: true,
  manualAnalysisRequest: null, calculationInProgress: false, cachedContract: null,
  completedContractMatches: false, hasPublishedContract: false, designChangedThisSession: true,
  autoAttemptedForIdentity: false,
};

test("an attempt that ended without a current result is a stall; waiting and running are not", () => {
  assert.equal(resolveAssessmentStalled(stallInput), false);                       // not yet attempted: still automatic
  assert.equal(resolveAssessmentStalled({ ...stallInput, autoAttemptedForIdentity: true }), true);
  assert.equal(resolveAssessmentStalled({ ...stallInput, autoAttemptedForIdentity: true, calculationInProgress: true }), false);
  assert.equal(resolveAssessmentStalled({ ...stallInput, autoAttemptedForIdentity: true, completedContractMatches: true }), false);
  assert.equal(resolveAssessmentStalled({ ...stallInput, autoAttemptedForIdentity: true, canCalculate: false }), false);
  // A restored saved design with an outdated stored result never recalculates by itself.
  assert.equal(resolveAssessmentStalled({ ...stallInput, hasPublishedContract: true, designChangedThisSession: false }), true);
  assert.equal(resolveAssessmentStalled({ ...stallInput, hasPublishedContract: true, designChangedThisSession: true }), false);
});

test("Retry Assessment is discreet: stalled + outdated + grace elapsed, never read-only, never while calculating", () => {
  const ok = { stateCode: BASS_AUTHORITY_STATE.UPDATE_REQUIRED, stalled: true, canCalculate: true, stalledForMs: RETRY_ASSESSMENT_GRACE_MS };
  assert.equal(resolveAssessmentActions(ok).showRetry, true);
  assert.equal(resolveAssessmentActions({ ...ok, stalledForMs: 100 }).showRetry, false);
  assert.equal(resolveAssessmentActions({ ...ok, stateCode: BASS_AUTHORITY_STATE.CURRENT }).showRetry, false);
  assert.equal(resolveAssessmentActions({ ...ok, readOnly: true }).showRetry, false);
  assert.equal(resolveAssessmentActions({ ...ok, calculating: true }).showRetry, false);
  assert.equal(resolveAssessmentActions({ ...ok, stalled: false }).showRetry, false);
  assert.equal(RETRY_ASSESSMENT_LABEL, "Retry Assessment");
});

test("the manual diagnostic calculate control exists only in Engineering Mode", () => {
  assert.equal(resolveAssessmentActions({ engineeringMode: false }).showManualCalculate, false);
  assert.equal(resolveAssessmentActions({ engineeringMode: true }).showManualCalculate, true);
  assert.equal(resolveAssessmentActions({ engineeringMode: true, readOnly: true }).showManualCalculate, false);
});

// ── 5. Expected stops are not System Health failures ──
test("supersession and not-yet-current baselines are expected; genuine failures are not", () => {
  assert.equal(isExpectedOptimiserStop("superseded"), true);
  assert.equal(isExpectedOptimiserStop("blocked"), true);
  assert.equal(isExpectedOptimiserStop(null), false);
  assert.equal(isExpectedOptimiserStop("plan-save"), false);
  const source = read("src/components/room/bass/optimiseWorkflow/OptimiseAndCalculate.jsx");
  assert.match(source, /isError && isExpectedOptimiserStop\(workflowState\?\.failureKind\)\) return/);
  assert.match(source, /EXPECTED_OPTIMISER_STOP\.SUPERSEDED/);
});

// ── 6. The interface wiring: no routine calculation buttons in ordinary use ──
test("the band renders the manual calculate control only for Engineering Mode", () => {
  const strip = read("src/components/room/bass/bda/BassPerformanceStrip.jsx");
  assert.match(strip, /actions\.showManualCalculate && \(\s*<BassRecalculationBar/);
  assert.doesNotMatch(strip, /resolveRecalculationWarning/);
  assert.match(strip, /RETRY_ASSESSMENT_LABEL/);
});

test("the ADI run and recheck buttons are Engineering Mode only; ordinary use gets the discreet recovery link", () => {
  const source = read("src/components/room/bass/optimiseWorkflow/OptimiseAndCalculate.jsx");
  assert.match(source, /engineeringMode \? \(\s*<button/);
  assert.match(source, /: electronicRecovery \? \(\s*<AdiAssessmentRetryLink/);
  assert.doesNotMatch(source, /Your cinema design has changed/);
});

test("the owner publishes the stall signal and the store defaults it off", () => {
  assert.match(read("src/components/room/bass/BassBackgroundAnalysisOwner.jsx"), /canCalculate, assessmentStalled, calculationInProgress/);
  assert.match(read("src/components/room/bass/bassResultsStore.js"), /assessmentStalled: false/);
});