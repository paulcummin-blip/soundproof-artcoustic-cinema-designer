// ADI Stage A — automatic workflow.
// Run with: node --import ./test/_p14-cache-register.mjs test/adi-stage-a-automatic-workflow.test.mjs
//
// A. Selecting a different P14 target while a sweep is live re-orders the
//    remaining queue in place: no cancel, no restart, no duplicate, the
//    in-flight target and failed targets are never re-queued.
// B. Stage 1 keeps running when only product / P14 inputs change (same
//    geometry fingerprint, recommendation owner), but a genuine geometry
//    change or a different kind of owner still supersedes it.

import { test } from "node:test";
import assert from "node:assert/strict";

import { P14TargetBackgroundScheduler } from "@/components/room/bass/p14TargetBackgroundScheduler";
import { stage1PlacementController, getStage1State } from "@/components/room/bass/stage1/stage1PlacementStore";

const TARGETS = [];
for (const basis of ["minimum", "recommended"]) {
  for (const level of [1, 2, 3, 4]) TARGETS.push({ basis, level, key: `${basis}-L${level}`, db: 100 + level });
}

function liveScheduler({ foreground, fingerprint = "fp-A" }) {
  const scheduler = new P14TargetBackgroundScheduler();
  scheduler.currentBaseDesignFingerprint = fingerprint;
  scheduler.cancelled = false;
  scheduler.allTargets = TARGETS;
  scheduler.foregroundTargetKey = foreground;
  scheduler.queue = TARGETS.filter((t) => t.key !== foreground);
  return scheduler;
}

const keys = (scheduler) => scheduler.queue.map((t) => t.key);

test("A1: reprioritise re-orders the live queue for the new selection without cancelling", () => {
  const scheduler = liveScheduler({ foreground: "minimum-L1" });
  scheduler.reprioritise("minimum-L3");
  assert.equal(scheduler.cancelled, false);
  assert.equal(scheduler.foregroundTargetKey, "minimum-L3");
  assert.deepEqual(keys(scheduler).slice(0, 3), ["minimum-L4", "minimum-L2", "minimum-L1"]);
  assert.equal(keys(scheduler).length, 7);
  assert.equal(new Set(keys(scheduler)).size, 7, "no duplicate target");
  assert.ok(!keys(scheduler).includes("minimum-L3"), "selected target is the foreground, never queued");
});

test("A2: the in-flight target is never re-queued (no duplicate calculation)", () => {
  const scheduler = liveScheduler({ foreground: "minimum-L1" });
  scheduler.currentTarget = TARGETS.find((t) => t.key === "minimum-L2");
  scheduler.queue = scheduler.queue.filter((t) => t.key !== "minimum-L2");
  scheduler.reprioritise("minimum-L4");
  assert.ok(!keys(scheduler).includes("minimum-L2"));
  assert.equal(keys(scheduler).length, 6);
});

test("A3: targets that exhausted their retries stay out of the queue", () => {
  const scheduler = liveScheduler({ foreground: "minimum-L1" });
  scheduler.failedTargets.add("recommended-L2");
  scheduler.reprioritise("minimum-L2");
  assert.ok(!keys(scheduler).includes("recommended-L2"));
});

test("A4: re-selecting the same target, or no live batch, changes nothing", () => {
  const scheduler = liveScheduler({ foreground: "minimum-L2" });
  const before = keys(scheduler).join();
  scheduler.reprioritise("minimum-L2");
  assert.equal(keys(scheduler).join(), before);

  const idle = new P14TargetBackgroundScheduler();
  idle.reprioritise("minimum-L3");
  assert.deepEqual(idle.queue, []);

  const cancelled = liveScheduler({ foreground: "minimum-L1" });
  cancelled.cancelled = true;
  const cancelledBefore = keys(cancelled).join();
  cancelled.reprioritise("minimum-L4");
  assert.equal(keys(cancelled).join(), cancelledBefore, "a cancelled batch is never revived");
});

test("A5: a new schedule() for the same design follows the agreed priority", () => {
  const scheduler = new P14TargetBackgroundScheduler();
  scheduler.scheduleNext = () => {};
  scheduler.schedule({ projectId: "p", versionId: "v", baseDesignFingerprint: "fp", foregroundTargetKey: "recommended-L4", allTargets: TARGETS, designContext: {} });
  assert.deepEqual(keys(scheduler).slice(0, 4), ["recommended-L3", "recommended-L2", "recommended-L1", "minimum-L4"]);
});

// ── Stage 1 ─────────────────────────────────────────────────────────────
function stage1Schedule(fingerprint, ownerRequestId, projectId = "proj-a", versionId = "ver-a") {
  stage1PlacementController.schedule({
    projectId, versionId, fingerprint, payload: {}, delay: 600000, ownerRequestId,
    recommendationQuantities: [1, 2, 4],
  });
}
function stage1Teardown() {
  if (stage1PlacementController.timer) clearTimeout(stage1PlacementController.timer);
  stage1PlacementController.timer = null;
  stage1PlacementController.pendingRequest = null;
}

test("B1: product / P14 change with the same geometry does not restart a running Stage 1", () => {
  stage1Schedule("geo-1|rec:1,2,4", "bda-rec:geo-1::m:A::p14:minimum-L2");
  const first = stage1PlacementController.pendingRequest;
  const timer = stage1PlacementController.timer;
  stage1Schedule("geo-1|rec:1,2,4", "bda-rec:geo-1::m:A::p14:minimum-L3");
  assert.equal(stage1PlacementController.pendingRequest, first, "same pending search kept");
  assert.equal(stage1PlacementController.timer, timer, "start timer not reset");
  const state = getStage1State("proj-a", "ver-a");
  assert.equal(state.status, "updating");
  assert.equal(state.ownerRequestId, "bda-rec:geo-1::m:A::p14:minimum-L3", "ownership handed to the current request");
  stage1Teardown();
});

test("B2: a genuine geometry change supersedes the running Stage 1", () => {
  stage1Schedule("geo-1|rec:1,2,4", "bda-rec:geo-1::x");
  const first = stage1PlacementController.pendingRequest;
  stage1Schedule("geo-2|rec:1,2,4", "bda-rec:geo-2::x");
  assert.notEqual(stage1PlacementController.pendingRequest, first);
  assert.equal(stage1PlacementController.pendingRequest.fingerprint, "geo-2|rec:1,2,4");
  assert.equal(getStage1State("proj-a", "ver-a").fingerprint, "geo-2|rec:1,2,4");
  stage1Teardown();
});

test("B3: a different kind of owner (explicit request) is not silently adopted", () => {
  stage1Schedule("geo-3|rec:1,2,4", "bda-rec:geo-3::x");
  const first = stage1PlacementController.pendingRequest;
  stage1Schedule("geo-3|rec:1,2,4", "explicit-optimise-1");
  assert.notEqual(stage1PlacementController.pendingRequest, first, "explicit request reschedules as before");
  stage1Teardown();
});