// HEALTH-20: an electronic candidate that fails canonical verification and is rolled back
// leaves the verified baseline standing. It is not a failure the dealer must retry, and it
// is neither a successful optimisation nor proof that no improvement exists.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { executeElectronicTransaction } from "@/components/room/bass/optimiseWorkflow/electronicApplication";
import {
  getOptimiseWorkflowState, startWorkflow, setComplete, setWorkflowError, setCompleteCandidateNotApplied,
} from "@/components/room/bass/optimiseWorkflow/optimiseWorkflowStore";
import { assessmentFailureStatus } from "@/components/room/bass/optimiseWorkflow/assessmentFailureStatus";
import { ADI_COPY } from "@/components/room/bass/optimiseWorkflow/adiDealerCopy";
import { resolveBassAuthorityState, BASS_AUTHORITY_STATE } from "@/components/room/bass/bassAuthorityState";
import { BASS_AUTHORITY_STATUS } from "@/components/room/bass/completedBassResultStore";
import { resolveResultsNotice, RESULTS_NOTICE } from "@/components/documentWorkflow/resultsNotice";

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const BEFORE = { instances: [{ id: "s1", gainDb: 0 }], crossover: { frequencyHz: 80 } };
const AFTER = { instances: [{ id: "s1", gainDb: -2 }], crossover: { frequencyHz: 80 } };

// A faithful in-memory stand-in for the persistence owner.
function run({ applyVerify, restoreVerify }) {
  let stored = BEFORE;
  const persisted = [];
  const receipt = { runId: "r1" };
  const promise = executeElectronicTransaction({
    before: BEFORE, after: AFTER, receipt,
    persist: async (settings, rec) => { stored = settings; persisted.push(rec.status); },
    readback: async () => stored,
    commit: () => {},
    guard: () => true,
    verify: async (settings, restoring = false) => (restoring ? restoreVerify() : applyVerify()),
  });
  return { promise, persisted, stored: () => stored };
}

test("1. valid baseline, unsuccessful unapplied candidate: rolled back, run completes, no retry offered", async () => {
  const t = run({ applyVerify: () => ({ ok: false, diagnostics: { reason: "result-mismatch" } }), restoreVerify: () => ({ ok: true }) });
  const error = await t.promise.then(() => null, (e) => e);
  assert.equal(error.electronicVerification, "failed");
  assert.equal(error.electronicRollback, "restored");
  assert.deepEqual(t.stored(), BEFORE, "no electronic change remains applied");
  assert.equal(t.persisted.includes("verified"), false, "never recorded as a verified application");
  assert.equal(t.persisted.at(-1), "restored", "the genuine failure stays in the receipt");

  startWorkflow("p20", "v1");
  setCompleteCandidateNotApplied("p20", "v1", null);
  const s = getOptimiseWorkflowState("p20", "v1");
  assert.equal(s.status, "complete");
  assert.equal(s.error, null);
  assert.equal(s.failurePhase, null);
  assert.equal(s.candidateNotApplied, true);
  assert.equal(s.noImprovementsFound, false, "not proof that no improvement exists");
  assert.equal(s.autoApplied.gain, false);

  // The run reached "complete", so the automatic claim is completed and never repeated.
  const src = read("src/components/room/bass/optimiseWorkflow/OptimiseAndCalculate.jsx");
  assert.match(src, /finalState\?\.status === "complete"\) \{\s*completeAutomaticElectronicRun/);
  // The diagnostic record keeps the failure.
  assert.match(src, /trace\.candidateVerification = "failed_not_applied"/);
  assert.match(src, /terminalStatus: "evaluation_incomplete",\s*publicationStatus: "not_attempted"/);
  // No Retry Assessment: it is offered only for an error state.
  assert.doesNotMatch(assessmentFailureStatus.toString(), /candidateNotApplied/);
});

test("2. valid baseline with no useful improvement is a different outcome", () => {
  startWorkflow("p20", "v2");
  setComplete("p20", "v2", { phase: false }, null, true);
  const s = getOptimiseWorkflowState("p20", "v2");
  assert.equal(s.status, "complete");
  assert.equal(s.noImprovementsFound, true);
  assert.equal(s.candidateNotApplied, false);
  assert.notEqual(ADI_COPY.NO_FURTHER_IMPROVEMENTS, ADI_COPY.CANDIDATE_NOT_APPLIED);
  assert.match(ADI_COPY.CANDIDATE_NOT_APPLIED, /not applied/i);
  assert.doesNotMatch(ADI_COPY.CANDIDATE_NOT_APPLIED, /no further|no improvement/i);
  const results = read("src/components/room/bass/optimiseWorkflow/AdiOptimiserResults.jsx");
  assert.match(results, /candidateNotApplied \? ADI_COPY\.CANDIDATE_NOT_APPLIED : ADI_COPY\.NO_FURTHER_IMPROVEMENTS/);
});

test("3. a successfully applied and verified optimisation is unchanged", async () => {
  const t = run({ applyVerify: () => ({ ok: true, fingerprint: "cal:2", levels: {} }), restoreVerify: () => ({ ok: true }) });
  const receipt = await t.promise;
  assert.equal(receipt.status, "verified");
  assert.deepEqual(t.stored(), AFTER);
  startWorkflow("p20", "v3");
  setComplete("p20", "v3", { gain: true }, null, false);
  assert.equal(getOptimiseWorkflowState("p20", "v3").candidateNotApplied, false);
});

test("4. applied changes whose performance cannot be verified keep the genuine failure and recovery", async () => {
  // Restore could not be re-verified: not treated as a clean rollback.
  const unverified = run({ applyVerify: () => ({ ok: false }), restoreVerify: () => ({ ok: false }) });
  const e1 = await unverified.promise.then(() => null, (e) => e);
  assert.equal(e1.electronicVerification, "failed");
  assert.equal(e1.electronicRollback, undefined);
  // Verification threw rather than reporting a mismatch.
  const threw = run({ applyVerify: () => { throw new Error("network"); }, restoreVerify: () => ({ ok: true }) });
  const e2 = await threw.promise.then(() => null, (e) => e);
  assert.equal(e2.electronicVerification, undefined);
  assert.equal(e2.electronicRollback, undefined);
  // The caller completes only for the tagged, restored case; everything else is rethrown.
  const src = read("src/components/room/bass/optimiseWorkflow/OptimiseAndCalculate.jsx");
  assert.match(src, /applyError\?\.electronicVerification !== "failed" \|\| applyError\?\.electronicRollback !== "restored"\) throw applyError/);
  // The established failure state and its dealer wording are retained.
  startWorkflow("p20", "v4");
  setWorkflowError("p20", "v4", "Recalculation did not finish.", "recalculating");
  const s = getOptimiseWorkflowState("p20", "v4");
  assert.equal(s.status, "error");
  assert.equal(s.failurePhase, "recalculating");
  assert.equal(assessmentFailureStatus(s).title, "Updated performance unverified");
});

const current = {
  projectId: "p", versionId: "v", engineeringFingerprint: "eng:1", publicationBassFingerprint: "cal:1",
  completedBassAuthority: {
    authorityStatus: BASS_AUTHORITY_STATUS.AUTHORITATIVE, currentFingerprint: "cal:1",
    contract: { job: { resultFingerprint: "cal:1" } },
  },
  publicationAttempt: { fingerprint: "eng:1", status: "acknowledged" },
  durable: null, durableWrite: null, preflightReady: true,
};

test("5. outdated or unavailable baseline engineering is never reported as current", () => {
  const stale = resolveBassAuthorityState({
    ...current, completedBassAuthority: { ...current.completedBassAuthority, authorityStatus: BASS_AUTHORITY_STATUS.STALE },
  });
  assert.equal(stale.code, BASS_AUTHORITY_STATE.UPDATE_REQUIRED);
  const mismatch = resolveBassAuthorityState({
    ...current, completedBassAuthority: { ...current.completedBassAuthority, currentFingerprint: "cal:2" },
  });
  assert.notEqual(mismatch.code, BASS_AUTHORITY_STATE.CURRENT);
  assert.notEqual(resolveBassAuthorityState({ ...current, completedBassAuthority: null }).code, BASS_AUTHORITY_STATE.CURRENT);
  assert.equal(resolveResultsNotice({ designChanged: true, recovery: "exhausted" }).kind, RESULTS_NOTICE.NEEDS_UPDATE);
});

test("status is consistent: a retained verified baseline reads Performance Current everywhere, with no retry", () => {
  const band = resolveBassAuthorityState(current);
  assert.equal(band.code, BASS_AUTHORITY_STATE.CURRENT);
  assert.equal(band.label, "Performance Current");
  assert.equal(band.message, "Calculated and saved.");
  assert.equal(band.actionLabel, null);
  // Documents & Assets: verified current engineering is not blocked by a rejected candidate.
  const docs = resolveResultsNotice({ currentIssue: true });
  assert.equal(docs.kind, RESULTS_NOTICE.CURRENT);
  assert.equal(docs.action, null);
  // Bass Performance, ADI Summary and Live RP22 read the bass authority and the publication,
  // never the optimiser's candidate outcome.
  for (const f of [
    "src/components/room/bass/bassAuthorityState.js",
    "src/components/documentWorkflow/resultsNotice.js",
    "src/components/rp22/buildLiveComplianceSummary.js",
  ]) assert.doesNotMatch(read(f), /candidateNotApplied/, f);
  // Only a genuine error state shows the failure title or a retry action.
  const src = read("src/components/room/bass/optimiseWorkflow/OptimiseAndCalculate.jsx");
  assert.match(src, /candidateNotApplied=\{workflowState\.candidateNotApplied === true\}/);
  assert.doesNotMatch(src, /Run ADI Bass Optimisation/);
});