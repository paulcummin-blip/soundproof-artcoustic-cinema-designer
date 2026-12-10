// ADI Stage B — automatic commissioned bass performance.
// Run with: node --import ./test/_p14-cache-register.mjs test/adi-stage-b-automatic-performance.test.mjs

import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";

import {
  decideAutomaticBassCalculation,
  decideSweepArming,
} from "@/components/room/bass/automaticBassInitiation";
import {
  decideAutomaticElectronicRun,
  claimAutomaticElectronicRun,
  completeAutomaticElectronicRun,
  releaseAutomaticElectronicRun,
  declineAutomaticElectronicRuns,
  markSessionBaseDesign,
  isSessionBaseDesign,
  resetAutomaticElectronicSession,
} from "@/components/room/bass/optimiseWorkflow/automaticElectronicOptimisation";
import { P14TargetBackgroundScheduler } from "@/components/room/bass/p14TargetBackgroundScheduler";
import {
  clone, electronicContext, prepareElectronicCandidate,
} from "@/components/room/bass/optimiseWorkflow/electronicApplication";

beforeEach(() => resetAutomaticElectronicSession());

const calcReady = {
  canCalculate: true, manualAnalysisRequest: null, calculationInProgress: false,
  cachedContract: null, completedContractMatches: false, alreadyAttempted: false,
  isDragging: false, userQuiet: true, heavyActionRunning: false, stage2Updating: false,
  hasPublishedContract: false, designChangedThisSession: false,
};

// ── 1. Automatic calculation initiation ────────────────────────────────────
test("B1: a never-calculated design with valid inputs calculates without a button press", () => {
  assert.deepEqual(decideAutomaticBassCalculation(calcReady), { run: true, reason: "first_calculation" });
});

test("B2: inputs not ready (geometry, seating, sources, hydration) never start a calculation", () => {
  assert.equal(decideAutomaticBassCalculation({ ...calcReady, canCalculate: false }).run, false);
});

test("B3: a saved design with a published contract is restored, not recalculated, until it is changed", () => {
  const restored = { ...calcReady, hasPublishedContract: true };
  assert.equal(decideAutomaticBassCalculation(restored).run, false);
  assert.equal(decideAutomaticBassCalculation({ ...restored, designChangedThisSession: true }).reason, "design_changed");
});

test("B4: a current result or a cached target is never recalculated (no duplicate activity)", () => {
  assert.equal(decideAutomaticBassCalculation({ ...calcReady, completedContractMatches: true }).run, false);
  assert.equal(decideAutomaticBassCalculation({ ...calcReady, cachedContract: { x: 1 } }).run, false);
  assert.equal(decideAutomaticBassCalculation({ ...calcReady, calculationInProgress: true }).run, false);
  assert.equal(decideAutomaticBassCalculation({ ...calcReady, manualAnalysisRequest: { id: "m" } }).run, false);
});

test("B5: ordinary design interaction and higher-priority work are never interrupted", () => {
  for (const patch of [{ isDragging: true }, { userQuiet: false }, { heavyActionRunning: true }, { stage2Updating: true }]) {
    assert.equal(decideAutomaticBassCalculation({ ...calcReady, ...patch }).run, false, JSON.stringify(patch));
  }
});

// ── 2. Automatic target sweep arming ──────────────────────────────────────
const armReady = {
  targetSweepArmed: false, canCalculate: true, hasPublishedCurrentDesign: true,
  manualAnalysisRequest: null, calculationInProgress: false, isDragging: false, userQuiet: true,
};

test("B6: the sweep arms once the selected result is current and the designer is quiet", () => {
  assert.equal(decideSweepArming(armReady), true);
});

test("B7: the sweep never arms before the selected result, while armed, or mid-interaction", () => {
  assert.equal(decideSweepArming({ ...armReady, hasPublishedCurrentDesign: false }), false);
  assert.equal(decideSweepArming({ ...armReady, targetSweepArmed: true }), false);
  assert.equal(decideSweepArming({ ...armReady, calculationInProgress: true }), false);
  assert.equal(decideSweepArming({ ...armReady, isDragging: true }), false);
  assert.equal(decideSweepArming({ ...armReady, canCalculate: false }), false);
});

// ── 3. Selected objective prioritised (Stage A order preserved) ───────────
test("B8: the armed sweep keeps the selected target as foreground and orders the rest around it", () => {
  const targets = [];
  for (const basis of ["minimum", "recommended"]) for (const level of [1, 2, 3, 4]) targets.push({ basis, level, key: `${basis}-L${level}`, db: 100 + level });
  const s = new P14TargetBackgroundScheduler();
  s.currentBaseDesignFingerprint = "fp";
  s.cancelled = false;
  s.allTargets = targets;
  s.foregroundTargetKey = "minimum-L2";
  s.queue = targets.filter((t) => t.key !== "minimum-L2");
  s.reprioritise("minimum-L3");
  assert.equal(s.foregroundTargetKey, "minimum-L3");
  assert.ok(!s.queue.some((t) => t.key === "minimum-L3"));
  assert.equal(new Set(s.queue.map((t) => t.key)).size, 7);
});

// ── 4. Automatic electronic optimisation gate ─────────────────────────────
const currentShared = (over = {}) => ({
  calculationInProgress: false,
  cacheKey: "ck1",
  baseDesignFingerprint: "base1",
  targetKey: "minimum-L2",
  completedBassAuthority: { authorityStatus: "AUTHORITATIVE", contract: { job: { resultFingerprint: "ck1" }, selectedCandidate: { id: "c" } } },
  ...over,
});
const elecReady = (over = {}) => ({
  projectId: "p", versionId: "v", shared: currentShared(), readOnly: false,
  bassActionDisabled: false, hasCanonicalInstances: true, workflowBusy: false,
  recoveryBusy: false, v2Busy: false, heavyActionRunning: false, stage2Updating: false,
  userQuiet: true, isDragging: false, ...over,
});

test("B9: optimisation runs on the current baseline of a design calculated in this session", () => {
  markSessionBaseDesign("p", "v", "base1");
  const d = decideAutomaticElectronicRun(elecReady());
  assert.equal(d.run, true);
  assert.equal(d.key, "base1|minimum-L2");
});

test("B10: merely opening a saved design never starts an optimisation", () => {
  const d = decideAutomaticElectronicRun(elecReady());
  assert.equal(d.run, false);
  assert.equal(d.reason, "restored_design");
});

test("B11: obsolete or incomplete baselines are never optimised", () => {
  markSessionBaseDesign("p", "v", "base1");
  const stale = currentShared({ cacheKey: "ck2" });
  assert.equal(decideAutomaticElectronicRun(elecReady({ shared: stale })).run, false);
  const updating = currentShared({ completedBassAuthority: { authorityStatus: "UPDATING", contract: null } });
  assert.equal(decideAutomaticElectronicRun(elecReady({ shared: updating })).run, false);
  const noEvidence = currentShared({ completedBassAuthority: { authorityStatus: "AUTHORITATIVE", contract: { job: { resultFingerprint: "ck1" } } } });
  assert.equal(decideAutomaticElectronicRun(elecReady({ shared: noEvidence })).run, false);
});

test("B12: read-only, shared-blocked, busy or interactive states never optimise", () => {
  markSessionBaseDesign("p", "v", "base1");
  for (const patch of [
    { readOnly: true }, { bassActionDisabled: true }, { hasCanonicalInstances: false },
    { workflowBusy: true }, { recoveryBusy: true }, { v2Busy: true },
    { heavyActionRunning: true }, { stage2Updating: true }, { userQuiet: false }, { isDragging: true },
  ]) assert.equal(decideAutomaticElectronicRun(elecReady(patch)).run, false, JSON.stringify(patch));
});

test("B13: one automatic run per design + target; a cancelled or completed run is never repeated", () => {
  markSessionBaseDesign("p", "v", "base1");
  const { key } = decideAutomaticElectronicRun(elecReady());
  assert.equal(claimAutomaticElectronicRun("p", "v", key), true);
  assert.equal(claimAutomaticElectronicRun("p", "v", key), false);
  // A different target of the same design is its own run; other versions are isolated.
  assert.equal(claimAutomaticElectronicRun("p", "v", "base1|minimum-L3"), true);
  assert.equal(isSessionBaseDesign("p", "other", "base1"), false);
});

test("B13a: a started run is never recorded as completed until the workflow completes", () => {
  markSessionBaseDesign("p", "v", "base1");
  const { key } = decideAutomaticElectronicRun(elecReady());
  assert.equal(claimAutomaticElectronicRun("p", "v", key), true);
  // In flight: duplicate work is prevented.
  assert.equal(claimAutomaticElectronicRun("p", "v", key), false);
  completeAutomaticElectronicRun("p", "v", key);
  assert.equal(claimAutomaticElectronicRun("p", "v", key), false);
});

test("B13b: unmount, navigation or interruption releases the claim so it is never permanently skipped", () => {
  const key = "base1|minimum-L2";
  assert.equal(claimAutomaticElectronicRun("p", "v", key), true);
  releaseAutomaticElectronicRun("p", "v", key); // component unmounted / run interrupted
  assert.equal(claimAutomaticElectronicRun("p", "v", key), true); // legitimate recovery
  releaseAutomaticElectronicRun("p", "v", key);
  assert.equal(claimAutomaticElectronicRun("p", "v", key), false); // bounded: no endless retry loop
});

test("B13c: a designer Cancel is final; completion cannot be overwritten by a later release", () => {
  const key = "base1|minimum-L2";
  assert.equal(claimAutomaticElectronicRun("p", "v", key), true);
  declineAutomaticElectronicRuns("p", "v");
  releaseAutomaticElectronicRun("p", "v", key);
  assert.equal(claimAutomaticElectronicRun("p", "v", key), false);
  const other = "base2|minimum-L2";
  assert.equal(claimAutomaticElectronicRun("p", "v", other), true);
  completeAutomaticElectronicRun("p", "v", other);
  releaseAutomaticElectronicRun("p", "v", other);
  assert.equal(claimAutomaticElectronicRun("p", "v", other), false);
});

// ── 5. Physical design is untouched ───────────────────────────────────────
const crossover = { frequencyHz: 80, subwooferFrequencyHz: 80, linkFrequencies: true, speakerHpSlopeDbPerOct: 24, subwooferLpSlopeDbPerOct: 24 };
const instances = [
  { id: "s1", model: "SUB2-12", position: { x: 1.234, y: 0.222, z: 0.05 }, bottomHeightM: 0.05, rotationDeg: 0, delayMs: 0, gainDb: 0, phaseControlDeg: 0, polarity: 1 },
  { id: "s2", model: "SUB2-12", position: { x: 3, y: 5, z: 0.05 }, bottomHeightM: 0.05, rotationDeg: 180, delayMs: 0, gainDb: 0, phaseControlDeg: 0, polarity: 1 },
];
const context = electronicContext({
  subwooferInstances: instances, roomDims: { widthM: 4, lengthM: 5.5, heightM: 2.5 },
  seatingPositions: [{ id: "seat1", x: 2, y: 3, earHeightM: 1.2, priority: "primary" }],
  rspPosition: { x: 2, y: 3, z: 1.2 }, selectedSubModel: "SUB2-12", amplifierPowerPerSubW: 1000,
  integrationContext: { crossover, identity: "i1", speakerSources: [{ id: "L", model: "EVOLVE", x: 0.5, y: 0, z: 1.2 }] },
});
const tuning = [
  { sourceId: "s1", delayMs: 0, gainDb: 0, phaseControlDeg: 0, polarity: 1 },
  { sourceId: "s2", delayMs: 7.5, gainDb: -1, phaseControlDeg: 30, polarity: -1 },
];
const candidate = (extra = {}) => ({
  candidateId: "c1", candidateKind: "calibration", candidateOrigin: "combined-integration",
  electronicContext: context, inputIdentity: "v2", baselineCacheKey: "ck", appliedTuning: tuning, ...extra,
});
const prep = (c) => prepareElectronicCandidate({ candidate: c, context: clone(context), inputIdentity: "v2", cacheKey: "ck", currentCrossover: clone(crossover) });

test("B14: an electronic result applies gain, delay, phase and polarity and leaves every position, seat, RSP and model unchanged", () => {
  const p = prep(candidate({ crossover }));
  assert.equal(p.ok, true);
  assert.deepEqual(p.instances.map((s) => s.position), instances.map((s) => s.position));
  assert.deepEqual(p.instances.map((s) => s.rotationDeg), instances.map((s) => s.rotationDeg));
  assert.deepEqual(p.instances.map((s) => s.model), instances.map((s) => s.model));
  assert.equal(p.instances[1].delayMs, 7.5);
  assert.equal(p.instances[1].gainDb, -1);
  assert.equal(p.instances[1].polarity, -1);
});

test("B15: a candidate that carries any physical or seating change is refused", () => {
  assert.equal(prep(candidate({ crossover, isPositionCandidate: true })).ok, false);
  assert.equal(prep(candidate({ crossover, seatingOffsetMm: 1 })).ok, false);
});

test("B16: a result calculated for a different design, seat priority or product is refused", () => {
  const moved = clone(context); moved.instances[0].position.x += 0.001;
  assert.equal(prepareElectronicCandidate({ candidate: candidate({ crossover }), context: moved, inputIdentity: "v2", cacheKey: "ck", currentCrossover: clone(crossover) }).ok, false);
  const reprio = clone(context); reprio.seatingPositions[0].priority = "secondary";
  assert.equal(prepareElectronicCandidate({ candidate: candidate({ crossover }), context: reprio, inputIdentity: "v2", cacheKey: "ck", currentCrossover: clone(crossover) }).ok, false);
  assert.equal(prepareElectronicCandidate({ candidate: candidate({ crossover }), context: clone(context), inputIdentity: "v2", cacheKey: "other", currentCrossover: clone(crossover) }).ok, false);
});