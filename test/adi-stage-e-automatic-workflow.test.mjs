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
  markSessionBaseDesign, buildAutomaticElectronicKey, resetAutomaticElectronicSession, reserveVerifiedRetryTuning,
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
  assert.equal(first.label, "Calculating bass performance\u2026");
  const updating = resolveBassAuthorityState({
    calculationInProgress: true,
    completedBassAuthority: { contract: { job: { resultFingerprint: "cal:a" } } },
  });
  assert.equal(updating.label, "Updating bass performance\u2026");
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

test("a new design is calculated automatically; a current saved design is not rewritten", () => {
  assert.equal(decideAutomaticBassCalculation(base).run, true);
  // A saved design whose evidence has not (yet) been found outdated is kept.
  assert.equal(decideAutomaticBassCalculation({ ...base, hasPublishedContract: true }).run, false);
  assert.equal(decideAutomaticBassCalculation({ ...base, hasPublishedContract: true, restoredOutdated: false }).run, false);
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

test("an outdated restored design refreshes automatically, once saved evidence is checked and no current result matched", () => {
  const outdated = { ...base, hasPublishedContract: true, restoredOutdated: true };
  const d = decideAutomaticBassCalculation(outdated);
  assert.equal(d.run, true);
  assert.equal(d.reason, "restored_design_outdated");
  // The saved prepared results are still being read: nothing is recalculated yet.
  assert.equal(decideAutomaticBassCalculation({ ...outdated, targetCacheHydrated: false }).run, false);
  // A current saved result, cached target, interaction or higher-priority work all hold it back.
  assert.equal(decideAutomaticBassCalculation({ ...outdated, completedContractMatches: true }).run, false);
  assert.equal(decideAutomaticBassCalculation({ ...outdated, cachedContract: {} }).run, false);
  assert.equal(decideAutomaticBassCalculation({ ...outdated, userQuiet: false }).run, false);
  assert.equal(decideAutomaticBassCalculation({ ...outdated, heavyActionRunning: true }).run, false);
  assert.equal(decideAutomaticBassCalculation({ ...outdated, canCalculate: false }).run, false);
});

test("busy or interacting states defer; a restored design with no saved optimisation completes it automatically", () => {
  resetAutomaticElectronicSession();
  for (const extra of [{ workflowBusy: true }, { userQuiet: false }, { heavyActionRunning: true }]) {
    const d = decideAutomaticElectronicRun(electronicInput({ ...extra, electronicMissing: true }));
    assert.equal(d.run, false);
  }
  // Baseline evidence is present on this restored result only through selectedCandidate.
  const withEvidence = { ...sharedCurrent, cacheKey: "cal:1",
    completedBassAuthority: { ...sharedCurrent.completedBassAuthority,
      contract: { job: { resultFingerprint: "cal:1", status: "complete" }, selectedCandidate: { candidateId: "c" } } } };
  // A saved optimisation exists: a restored design is preserved.
  const kept = decideAutomaticElectronicRun(electronicInput({ shared: withEvidence, electronicMissing: false }));
  assert.equal(kept.run, false);
  assert.equal(kept.reason, "restored_design");
  const restored = decideAutomaticElectronicRun(electronicInput({
    shared: { ...withEvidence, assessmentOnly: true }, electronicMissing: true
  }));
  assert.equal(restored.run, false);
  assert.equal(restored.reason, "restored_assessment_only");
  // A new system without a completed optimisation keeps the existing behaviour.
  const missing = decideAutomaticElectronicRun(electronicInput({ shared: withEvidence, electronicMissing: true }));
  assert.equal(missing.run, true);
  assert.equal(missing.reason, "restored_design_incomplete");
  // Read-only and collaboration protections still block it.
  assert.equal(decideAutomaticElectronicRun(electronicInput({ shared: withEvidence, electronicMissing: true, readOnly: true })).run, false);
  assert.equal(decideAutomaticElectronicRun(electronicInput({ shared: withEvidence, electronicMissing: true, bassActionDisabled: true })).run, false);
  // A current result saved without baseline evidence is completed by the workflow itself.
  const compactShared = { ...sharedCurrent, cacheKey: "cal:1" };
  assert.equal(decideAutomaticElectronicRun(electronicInput({ shared: compactShared, electronicMissing: true })).run, true);
  assert.equal(decideAutomaticElectronicRun(electronicInput({ shared: compactShared, electronicMissing: false })).run, false);
  // A stale baseline is never optimised, even when the optimisation is missing.
  assert.equal(decideAutomaticElectronicRun(electronicInput({ electronicMissing: true })).run, false);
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

test("a deliberate cancellation survives a reload and only one explicit retry may resume it", () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "sessionStorage");
  const values = new Map();
  Object.defineProperty(globalThis, "sessionStorage", { configurable: true, value: {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  } });
  try {
    resetAutomaticElectronicSession();
    const key = buildAutomaticElectronicKey("physical", "minimum-L3");
    assert.equal(claimAutomaticElectronicRun("p", "v", key), true);
    declineAutomaticElectronicRuns("p", "v");
    resetAutomaticElectronicSession();
    assert.equal(claimAutomaticElectronicRun("p", "v", key), false);
    assert.equal(getAutomaticElectronicRunRecord("p", "v", key).state, "declined");
    assert.equal(getAutomaticElectronicRunRecord("p", "other", key), null);
    assert.equal(claimAutomaticElectronicRun("p", "v", key, { retryCancelled: true }), true);
    assert.equal(claimAutomaticElectronicRun("p", "v", key, { retryCancelled: true }), false);
    assert.equal(claimAutomaticElectronicRun("p", "v", key), false);
    completeAutomaticElectronicRun("p", "v", key);
    assert.equal(getAutomaticElectronicRunRecord("p", "v", key).state, "completed");
    assert.equal(claimAutomaticElectronicRun("p", "v", key), false);
  } finally {
    resetAutomaticElectronicSession();
    if (previous) Object.defineProperty(globalThis, "sessionStorage", previous);
    else delete globalThis.sessionStorage;
  }
});

test("a single explicit retry owns only its verified tuning and retains save recovery on error", () => {
  resetAutomaticElectronicSession();
  const key = buildAutomaticElectronicKey("before", "L2");
  const tuned = buildAutomaticElectronicKey("after", "L2");
  claimAutomaticElectronicRun("p", "v", key);
  reserveVerifiedRetryTuning("p", "v", "before", "after", "L2");
  assert.equal(getAutomaticElectronicRunRecord("p", "v", tuned), null);
  declineAutomaticElectronicRuns("p", "v");
  claimAutomaticElectronicRun("p", "v", key, { retryCancelled: true });
  reserveVerifiedRetryTuning("p", "v", "before", "after", "L2");
  releaseAutomaticElectronicRun("p", "v", key);
  assert.equal(claimAutomaticElectronicRun("p", "v", key), false);
  assert.equal(claimAutomaticElectronicRun("p", "v", tuned), false);
  assert.equal(getAutomaticElectronicRunRecord("p", "v", tuned).state, "assessed_by_retry");
  assert.equal(claimAutomaticElectronicRun("p", "v", buildAutomaticElectronicKey("new room", "L2")), true);
  assert.equal(claimAutomaticElectronicRun("p", "v", buildAutomaticElectronicKey("after", "L3")), true);
  assert.equal(claimAutomaticElectronicRun("p", "other", tuned), true);
  resetAutomaticElectronicSession();
});

test("an attempt that ended without a current result is a stall; waiting and running are not", () => {
  assert.equal(resolveAssessmentStalled(stallInput), false);                       // not yet attempted: still automatic
  assert.equal(resolveAssessmentStalled({ ...stallInput, autoAttemptedForIdentity: true }), true);
  assert.equal(resolveAssessmentStalled({ ...stallInput, autoAttemptedForIdentity: true, calculationInProgress: true }), false);
  assert.equal(resolveAssessmentStalled({ ...stallInput, autoAttemptedForIdentity: true, completedContractMatches: true }), false);
  assert.equal(resolveAssessmentStalled({ ...stallInput, autoAttemptedForIdentity: true, canCalculate: false }), false);
  // An outdated restored result is an expected state refreshed automatically: never a stall.
  assert.equal(resolveAssessmentStalled({ ...stallInput, hasPublishedContract: true, designChangedThisSession: false }), false);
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
  // The dealer-facing "Complete assessment" link is gone; only Retry Assessment remains.
  assert.doesNotMatch(source, /Complete assessment/);
  assert.match(source, /label=\{RETRY_ASSESSMENT_LABEL\}/);
});

test("no dealer-facing text instructs a manual calculation", () => {
  const files = [
    "src/components/room/bass/optimiserPlan/resolveAdiOptimiserJourney.js",
    "src/components/room/bass/optimiserPlan/optimiserFailureReason.js",
    "src/components/room/bass/optimiserPlan/optimiserBaselineAuthority.js",
    "src/components/room/bass/optimiseWorkflow/useRunOptimisationPlan.js",
    "src/components/room/bass/optimiserPlan/adiDesignerSummary.js",
  ];
  for (const f of files) {
    assert.doesNotMatch(read(f), /Recalculate Bass (Results|Performance)|Calculate Bass (Results|Performance)|then run the Optimisation Plan/, f);
  }
});

test("the owner passes the restoration verdict and the saved-result hydration state to the automatic calculation", () => {
  const owner = read("src/components/room/bass/BassBackgroundAnalysisOwner.jsx");
  assert.match(owner, /useRestoredOutdatedVerdict\(scopeId, versionId, cacheKey\)/);
  assert.match(owner, /targetCacheHydrated, restoredOutdated,/);
  const electronic = read("src/components/room/bass/optimiseWorkflow/OptimiseAndCalculate.jsx");
  assert.match(electronic, /userQuiet, isDragging: dragActive, electronicMissing,/);
});

test("the owner publishes the stall signal and the store defaults it off", () => {
  assert.match(read("src/components/room/bass/BassBackgroundAnalysisOwner.jsx"), /canCalculate, assessmentStalled, calculationInProgress/);
  assert.match(read("src/components/room/bass/bassResultsStore.js"), /assessmentStalled: false/);
});
import { completeAppliedAutomaticRun } from "@/components/room/bass/optimiseWorkflow/automaticElectronicOptimisation";
test("only the exact verified automatic result covers the post-apply key", () => {
  resetAutomaticElectronicSession();
  const before = buildAutomaticElectronicKey("old", "L2");
  const after = buildAutomaticElectronicKey("new", "L2");
  const evidence = { receipt: { status: "verified", resultFingerprint: "fp", runId: "run" },
    currentFingerprint: "fp", resultFingerprint: "fp", currentTarget: "L2", runId: "run" };
  const cover = changes => completeAppliedAutomaticRun("p", "v", "old", "new", "L2", { ...evidence, ...changes });
  cover({});
  assert.equal(getAutomaticElectronicRunRecord("p", "v", after), null);
  assert.ok(claimAutomaticElectronicRun("p", "v", before));
  for (const change of [{ runId: "other" }, { currentTarget: "L3" }, { resultFingerprint: "stale" },
    { currentFingerprint: "stale" }, { receipt: { ...evidence.receipt, status: "verifying" } }]) {
    cover(change);
    assert.equal(getAutomaticElectronicRunRecord("p", "v", after), null);
  }
  cover({});
  completeAutomaticElectronicRun("p", "v", before);
  assert.equal(claimAutomaticElectronicRun("p", "v", after), false);
  assert.ok(claimAutomaticElectronicRun("p", "v", buildAutomaticElectronicKey("new", "L3")));
  assert.ok(claimAutomaticElectronicRun("p", "other", after));
  resetAutomaticElectronicSession();
});

test("a manual verified apply covers only its resulting tuning, scope and objective", () => {
  resetAutomaticElectronicSession();
  const before = buildAutomaticElectronicKey("old","L2"), after = buildAutomaticElectronicKey("new","L2");
  const receipt = {runId:"r", resultFingerprint:"fp", status:"verified"};
  const cover = (patch={}) => completeAppliedAutomaticRun("p","v","old","new","L2",{
    manual:true, receipt, runId:"r", currentFingerprint:"fp", resultFingerprint:"fp", currentTarget:"L2", ...patch,
  });
  for (const patch of [{runId:"stale"}, {currentTarget:"L3"}, {currentFingerprint:"old"},
    {receipt:{...receipt,status:"verifying"}}, {resultFingerprint:"other"}, {receipt:null}]) {
    cover(patch);
    assert.equal(getAutomaticElectronicRunRecord("p","v",after), null);
  }
  cover();
  assert.equal(getAutomaticElectronicRunRecord("p","v",before),null);
  assert.equal(claimAutomaticElectronicRun("p","v",after),false);
  assert.ok(claimAutomaticElectronicRun("p","v",buildAutomaticElectronicKey("new","L3")));
  assert.ok(claimAutomaticElectronicRun("p","v",buildAutomaticElectronicKey("moved","L2")));
  assert.ok(claimAutomaticElectronicRun("p","other",after));
  resetAutomaticElectronicSession();
  assert.ok(claimAutomaticElectronicRun("p","v",after));
  cover();
  assert.equal(getAutomaticElectronicRunRecord("p","v",after).state,"in_flight");
  declineAutomaticElectronicRuns("p","v");
  cover();
  assert.equal(getAutomaticElectronicRunRecord("p","v",after).state,"declined");
  resetAutomaticElectronicSession();
});