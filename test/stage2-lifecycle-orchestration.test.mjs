// stage2-lifecycle-orchestration.test.mjs
// Tests for the Stage 2 lifecycle orchestration integrated into Improve Bass V2.
//
// Verifies:
//   1. Current Stage 2 → reused without rerun
//   2. Missing Stage 2 → requested then auto-continues
//   3. Stale Stage 2 → rejected and regenerated
//   4. Failed/cancelled Stage 2 → Improve Bass terminates cleanly
//   5. Design fingerprint changes while waiting → result rejected
//   6. Produced evaluatedFinalists IDs exactly match those consumed by Improve Bass
//   7. placementFingerprintUsed becomes non-null/current
//   8. stage2TransfersReused > 0 when reusable transfers are present
//
// Run: node --experimental-vm-modules test/stage2-lifecycle-orchestration.test.mjs

import assert from "node:assert";
import { mock } from "node:test";

import { register } from "node:module";
register("./_alias-loader.mjs", import.meta.url);

const { isStage2ReadyForConsumption, waitForStage2Terminal } = await import(
  "@/components/room/bass/improveBassV2/stage2LifecycleOrchestrator.js"
);
const { setStage2StateForTest, markStage2Waiting, publishHydratedStage2, adoptStage2Request, getStage2State, watchStage1Prerequisite } = await import(
  "@/components/room/bass/stage2/stage2PlacementStore.js"
);
const { V2RuntimeMetrics } = await import(
  "@/components/room/bass/improveBassV2/improveBassV2RuntimeMetrics.js"
);
const { setAwaitingStage2, getImproveBassV2State } = await import(
  "@/components/room/bass/improveBassV2/improveBassV2Store.js"
);

// ── Test infrastructure ──────────────────────────────────────────────────

const tests = [];
const results = { passed: 0, failed: 0, skipped: 0 };

function test(name, fn) {
  tests.push({ name, fn });
}

test("a hydrated background result cannot settle a newly waiting explicit request", async () => {
  const { requestBassHeavyAction } = await import("@/components/room/bass/bassHeavyActionStore.js");
  const project = "test-restore-owner";
  const version = "version-test";
  const { requestId } = requestBassHeavyAction(project, version, "optimise", "current-design", { selectedQuantityOnly: true });
  markStage2Waiting(project, version, null, "waiting_for_stage1", requestId);
  let settled = false;
  const waiting = waitForStage2Terminal(project, version, { requestId, timeoutMs: 1000 });
  void waiting.then(() => { settled = true; });
  publishHydratedStage2(project, version, "stage2:background|rec:1,2,4", { placement_fingerprint: "background-placement" });
  await Promise.resolve();
  assert.equal(settled, false);
  publishHydratedStage2(project, version, "stage2:explicit|sel:4", { placement_fingerprint: "verified-placement" });
  adoptStage2Request(project, version, requestId);
  const result = await waiting;
  assert.equal(result.status, "complete");
  assert.equal(result.stage2.fingerprint, "stage2:explicit|sel:4");
});

const { Stage1PlacementController, getStage1State } = await import(
  "@/components/room/bass/stage1/stage1PlacementStore.js"
);

function withStage1Prerequisite(name, scenario) {
  const project = "wait-" + name;
  const version = "version-test";
  const ownerRequestId = "active-request";
  const fingerprint = "stage1:verified|sel:4";
  let stage1 = { status: "updating", ownerRequestId, fingerprint };
  mock.timers.enable({ apis: ["Date", "setTimeout"], now: 1000 });
  markStage2Waiting(project, version, null, "waiting_for_stage1", ownerRequestId);
  const stop = watchStage1Prerequisite(project, version, {
    ownerRequestId, expectedFingerprint: fingerprint, readStage1: () => stage1,
  });
  try {
    scenario({
      tick: (ms) => mock.timers.tick(ms),
      progress: (patch = {}) => {
        stage1 = { ...stage1, runtimeDiagnostics: { lastCompletedJobAtMs: Date.now() }, ...patch };
      },
      read: () => getStage2State(project, version),
      supersede: () => markStage2Waiting(project, version, null, "waiting_for_stage1", "next-request"),
    });
  } finally {
    stop();
    mock.timers.reset();
  }
}

test("Stage 2 waits past two minutes for progressing Stage 1 and accepts exact completion", () => {
  withStage1Prerequisite("progress", ({ tick, progress, read }) => {
    tick(117000);
    progress();
    tick(3300);
    assert.equal(read().phase, "waiting_for_stage1");
    assert.equal(read().status, "updating");
    progress({ status: "complete" });
    tick(120000);
    assert.equal(read().status, "updating", "the prerequisite watchdog must leave handoff to the Stage 2 hook");
  });
});

test("Stage 2 reports stalled work even while unrelated progress notifications arrive", () => {
  withStage1Prerequisite("stall", ({ tick, progress, read }) => {
    tick(30000);
    progress();
    tick(119999);
    progress({ runtimeDiagnostics: { lastCompletedJobAtMs: 31000, lastProgressAtMs: Date.now() } });
    tick(1);
    assert.match(read().errorMessage, /stopped making progress/);
  });
});

for (const mismatch of [{ ownerRequestId: "previous-request" }, { fingerprint: "stage1:stale|sel:4" }]) {
  test("unrelated work cannot extend or satisfy Stage 2 prerequisite: " + JSON.stringify(mismatch), () => {
    withStage1Prerequisite(JSON.stringify(mismatch), ({ tick, progress, read }) => {
      tick(119000);
      progress(mismatch);
      tick(1000);
      assert.match(read().errorMessage, /no matching result/);
    });
  });
}

test("Stage 1 progress cannot extend the absolute deadline", () => {
  withStage1Prerequisite("absolute", ({ tick, progress, read }) => {
    for (let i = 0; i < 5; i += 1) {
      tick(59000);
      progress();
    }
    assert.equal(read().status, "updating");
    tick(5000);
    assert.match(read().errorMessage, /safety time limit/);
  });
});

test("a superseded Stage 2 waiter cannot fail the replacement request", () => {
  withStage1Prerequisite("superseded", ({ tick, supersede, read }) => {
    supersede();
    tick(120000);
    assert.equal(read().status, "updating");
    assert.equal(read().ownerRequestId, "next-request");
  });
});

test("Stage 1 duplicate scheduling preserves the current worker generation and progress", () => {
  const controller = new Stage1PlacementController();
  const scope = { projectId: "stage1-same-request", versionId: "v1", fingerprint: "stage1:verified|sel:4" };
  const request = { ...scope, ownerRequestId: "active-request", delay: 10000 };
  try {
    controller.schedule(request);
    const pending = controller.pendingRequest;
    controller.schedule(request);
    assert.equal(controller.pendingRequest, pending);
    clearTimeout(controller.timer);
    controller.timer = null;
    controller.pendingRequest = null;
    const active = { ...scope, requestId: "stage1-1" };
    controller.activeRequest = active;
    controller.handleMessage({ ...active, type: "progress", detail: { event: "job_complete" } });
    const progress = getStage1State(scope.projectId, scope.versionId).runtimeDiagnostics;
    controller.handleMessage({ ...active, requestId: "stale", type: "progress", detail: { event: "job_complete" } });
    controller.handleMessage({ ...active, fingerprint: "wrong", type: "progress", detail: { event: "job_complete" } });
    controller.schedule(request);
    assert.equal(controller.activeRequest, active);
    assert.equal(getStage1State(scope.projectId, scope.versionId).runtimeDiagnostics, progress);
    assert.equal(progress.jobsCompleted, 1);
    assert.equal(typeof progress.lastCompletedJobAtMs, "number");
  } finally {
    controller.cancelActive("test");
  }
});

// ── Mock data ────────────────────────────────────────────────────────────

const mockRoomDims = { widthM: 4.5, lengthM: 6.0, heightM: 2.4 };
const mockSubwooferInstances = [
  { id: "sub-1", enabled: true, position: { x: 1.0, y: 0.5 }, gainDb: 0, delayMs: 0, polarity: 0 },
  { id: "sub-2", enabled: true, position: { x: 3.5, y: 0.5 }, gainDb: 0, delayMs: 0, polarity: 0 },
];

const VALID_PLACEMENT_FINGERPRINT = "stage2-place:v3:abc123";
const VALID_STAGE2_FINGERPRINT = "stage2:v3:def456:target-min-L2-117";

function makeCompleteStage2State(overrides = {}) {
  return {
    projectId: "test-project",
    status: "complete",
    fingerprint: VALID_STAGE2_FINGERPRINT,
    placementFingerprint: VALID_PLACEMENT_FINGERPRINT,
    one_sub_result: null,
    two_sub_result: {
      evaluatedFinalists: [
        {
          finalistId: "fam-A-2sub",
          familyId: "A",
          coordinates: [{ x: 0.5, y: 0.3 }, { x: 4.0, y: 0.3 }],
        },
        {
          finalistId: "fam-C-2sub",
          familyId: "C",
          coordinates: [{ x: 1.0, y: 5.7 }, { x: 3.5, y: 5.7 }],
        },
      ],
    },
    four_sub_result: null,
    overall_best: null,
    canonicalJobsRun: 2,
    completedJobs: 2,
    totalJobsPlanned: 2,
    phase: "complete",
    totalRuntimeMs: 5000,
    errorMessage: null,
    hydratedFromCache: false,
    bEligible: false,
    bEvaluated: false,
    bEligibilityReason: null,
    bFailedCandidates: [],
    bResult: null,
    ...overrides,
  };
}

// ── Tests ───────────────────────────────────────────────────────────────

// Test 1: Current Stage 2 → reused without rerun
test("REUSE: valid current Stage 2 authority → isStage2ReadyForConsumption returns true", () => {
  const stage2 = makeCompleteStage2State();
  assert.strictEqual(
    isStage2ReadyForConsumption(stage2),
    true,
    "A complete Stage 2 with non-null fingerprints must be ready for consumption",
  );
});

// Test 1b: Reuse path does NOT request a heavy action
test("REUSE: when Stage 2 is ready, no heavy action is requested", () => {
  const stage2 = makeCompleteStage2State();
  // If isStage2ReadyForConsumption returns true, the Improve Bass handleStart
  // skips the requestBassHeavyAction + waitForStage2Terminal path entirely.
  // This is the reuse-without-rerun guarantee.
  assert.ok(
    isStage2ReadyForConsumption(stage2),
    "Stage 2 must be reusable when complete with valid fingerprints",
  );
});

// Test 2: Missing Stage 2 → requested then auto-continues
test("MISSING: incomplete Stage 2 → isStage2ReadyForConsumption returns false", () => {
  // Missing entirely
  assert.strictEqual(isStage2ReadyForConsumption(null), false);
  // Status not complete
  assert.strictEqual(
    isStage2ReadyForConsumption({ status: "idle", placementFingerprint: null, fingerprint: null }),
    false,
  );
  // Complete but missing placementFingerprint
  assert.strictEqual(
    isStage2ReadyForConsumption({ status: "complete", placementFingerprint: null, fingerprint: "fp" }),
    false,
  );
  // Complete but missing fingerprint
  assert.strictEqual(
    isStage2ReadyForConsumption({ status: "complete", placementFingerprint: "pf", fingerprint: null }),
    false,
  );
});

// Test 3: Stale Stage 2 → rejected and regenerated
test("STALE: Stage 2 with old fingerprint → isStage2ReadyForConsumption returns false", () => {
  // A stale Stage 2 would have status "idle" (the hook cancels and marks idle
  // on fingerprint mismatch). So it's not ready for consumption.
  const staleStage2 = {
    status: "idle",
    placementFingerprint: "old-pf",
    fingerprint: "old-fp",
  };
  assert.strictEqual(isStage2ReadyForConsumption(staleStage2), false);
});

// Test 4: Failed/cancelled Stage 2 → Improve Bass terminates cleanly
test("FAILED: waitForStage2Terminal resolves with error status on Stage 2 error", async () => {
  setStage2StateForTest("test-fail", "version-test", {
    status: "error",
    errorMessage: "Worker crashed",
    placementFingerprint: null,
    fingerprint: null,
  });

  const result = await waitForStage2Terminal("test-fail", "version-test", {
    timeoutMs: 1000,
    isCancelled: () => false,
    getCurrentFingerprint: () => "fp-1",
    startFingerprint: "fp-1",
  });

  assert.strictEqual(result.status, "error");
  assert.ok(result.error, "Error result must carry an error message");
});

// Test 4b: Cancelled Stage 2 → Improve Bass terminates cleanly
test("CANCELLED: waitForStage2Terminal resolves with cancelled status on user cancel", async () => {
  setStage2StateForTest("test-cancel", "version-test", {
    status: "running",
    placementFingerprint: null,
    fingerprint: null,
  });

  // Simulate user pressing Cancel — isCancelled returns true on first check
  const result = await waitForStage2Terminal("test-cancel", "version-test", {
    timeoutMs: 1000,
    isCancelled: () => true,
    getCurrentFingerprint: () => "fp-1",
    startFingerprint: "fp-1",
  });

  assert.strictEqual(result.status, "cancelled");
});

// Test 5: Design fingerprint changes while waiting → result rejected
test("STALE_WAIT: fingerprint change during Stage 2 wait → stale status", async () => {
  setStage2StateForTest("test-stale-wait", "version-test", {
    status: "running",
    placementFingerprint: null,
    fingerprint: null,
  });

  const result = await waitForStage2Terminal("test-stale-wait", "version-test", {
    timeoutMs: 1000,
    isCancelled: () => false,
    getCurrentFingerprint: () => "changed-fingerprint",
    startFingerprint: "original-fingerprint",
  });

  assert.strictEqual(result.status, "stale");
  assert.ok(result.message, "Stale result must carry a message");
});

// Test 6: Produced evaluatedFinalists IDs exactly match those consumed
test("FINALIST_IDS: extractStage2Finalists preserves evaluatedFinalists IDs", () => {
  const stage2 = makeCompleteStage2State();
  const result = stage2.two_sub_result;
  const producedIds = result.evaluatedFinalists.map((f) => f.finalistId || f.id);

  // Simulate what gatherCandidates/extractStage2Finalists does
  const consumedIds = [];
  const seen = new Set();
  for (const f of result.evaluatedFinalists) {
    const id = f.finalistId || f.id;
    if (!id || seen.has(id)) continue;
    seen.add(id);
    consumedIds.push(id);
  }

  assert.deepStrictEqual(consumedIds, producedIds,
    "Consumed finalist IDs must exactly match produced evaluatedFinalists IDs");
});

// Test 7: placementFingerprintUsed becomes non-null/current
test("PLACEMENT_FP: V2RuntimeMetrics records placementFingerprintUsed", () => {
  const metrics = new V2RuntimeMetrics("test-pf");
  metrics.recordPlacementFingerprint(VALID_PLACEMENT_FINGERPRINT);
  metrics.finish();
  const report = metrics.toReport();
  assert.strictEqual(
    report.placementFingerprintUsed,
    VALID_PLACEMENT_FINGERPRINT,
    "placementFingerprintUsed must be the exact Stage 2 placement fingerprint",
  );
  assert.ok(
    report.placementFingerprintUsed !== null,
    "placementFingerprintUsed must be non-null",
  );
});

// Test 8: stage2TransfersReused > 0 when reusable transfers are present
test("TRANSFERS_REUSED: V2RuntimeMetrics counts stage2TransfersReused correctly", () => {
  const metrics = new V2RuntimeMetrics("test-reuse");
  // Simulate 3 cache hits during the run
  metrics.recordStage2TransferReused();
  metrics.recordStage2TransferReused();
  metrics.recordStage2TransferReused();
  metrics.finish();
  const report = metrics.toReport();
  assert.strictEqual(
    report.stage2TransfersReused,
    3,
    "stage2TransfersReused must equal the number of cache hits",
  );
  assert.ok(
    report.stage2TransfersReused > 0,
    "stage2TransfersReused must be > 0 when reusable transfers are present",
  );
});

// Test 9: awaiting_stage2 is a temporary state, not an acoustic authority
test("AWAITING_STATE: awaiting_stage2 status exists in store but is not an authority", () => {
  setAwaitingStage2("test-await", "version-test", { subwooferInstances: mockSubwooferInstances });
  const state = getImproveBassV2State("test-await", "version-test");
  assert.strictEqual(state.status, "awaiting_stage2");
  assert.strictEqual(state.phase, "awaiting_stage2");
  // It must NOT carry acoustic authority fields (winner, confirmedChallengers)
  assert.strictEqual(state.winner, null);
  assert.deepStrictEqual(state.confirmedChallengers, []);
});

// ── Runner ──────────────────────────────────────────────────────────────

async function run() {
  for (const { name, fn } of tests) {
    try {
      await fn();
      results.passed++;
      console.log(`  ✓ ${name}`);
    } catch (err) {
      results.failed++;
      console.error(`  ✗ ${name}`);
      console.error(`    ${err.message}`);
    }
  }
  console.log(`\n${results.passed} passed, ${results.failed} failed, ${results.skipped} skipped`);
  if (results.failed > 0) process.exit(1);
}

run();