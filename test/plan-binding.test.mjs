import { test } from "node:test";
import assert from "node:assert/strict";
import { engineeringIdentity, checkPlanDesignCompatibility } from "../src/components/room/bass/optimiserPlan/planDesignCompatibility.js";
import { observePlanBinding, bindPersistedPlan, planMatchesIdentity, selectOutgoingPlan } from "../src/components/room/bass/optimiserPlan/planBinding.js";

const shared = { roomDims: "{}", room_width: 4.5, room_length: 6, room_height: 2.4, screen_wall: "front" };
const base = { dolby_config: "7.1.4", seating_positions: [{ id: "s1", x: 1, y: 3 }], subwooferInstances: [{ id: "a", x: 0.5, y: 0.2, delayMs: 0 }], price_mode: "incVat" };
const id = d => engineeringIdentity(d, shared);
const PLAN = { run: { runId: "r2", startedAt: "2026-12-07T11:00:00Z" }, designFingerprint: "fp2", appliedLeverRecords: [] };
const OLD = { run: { runId: "r1", startedAt: "2026-12-07T10:00:00Z" }, designFingerprint: "fp1", appliedLeverRecords: [] };

// The two outgoing paths, built exactly as the loader does: the payload gate
// (autosave + manual) and the plan-only writer check.
const payload = (bucket, design, plan) => ({ ...design, optimiser_plan: selectOutgoingPlan(bucket, plan, id(design)) });
const planOnly = (bucket, live, stored, dirty) => {
  const liveId = id(live);
  return checkPlanDesignCompatibility({
    startedWith: planMatchesIdentity(bucket, PLAN, liveId) ? liveId : null,
    live: liveId, stored: dirty ? id(stored) : liveId,
  });
};
const completed = () => {
  const bucket = {};
  bindPersistedPlan(bucket, OLD, id(base));
  observePlanBinding(bucket, PLAN, id(base)); // run completes against `base`
  return bucket;
};

test("valid unchanged design: both paths attach the new plan", () => {
  const b = completed();
  assert.equal(payload(b, base, PLAN).optimiser_plan, PLAN);
  assert.equal(planOnly(b, base, base, true).ok, true);
});

test("unrelated edits: plan still saves and the unrelated edit travels with it", () => {
  const b = completed();
  const edited = { ...base, price_mode: "exVat", notes: "new" };
  const out = payload(b, edited, PLAN);
  assert.equal(out.optimiser_plan, PLAN);
  assert.equal(out.price_mode, "exVat");
  assert.equal(planOnly(b, edited, base, true).ok, true);
});

test("engineering edit after completion, before Save: nothing attaches the plan", () => {
  const b = completed();
  const moved = { ...base, subwooferInstances: [{ id: "a", x: 0.9, y: 0.2, delayMs: 0 }] };
  assert.equal(payload(b, moved, PLAN).optimiser_plan, OLD); // previously stored plan preserved
  assert.equal(planOnly(b, moved, moved, true).ok, false);
});

test("edit after the retry's early check, before autosave captures the payload", () => {
  const b = completed();
  // Early check passed against `base`; the edit lands before the payload is built.
  const moved = { ...base, seating_positions: [{ id: "s1", x: 2, y: 3 }], price_mode: "exVat" };
  const out = payload(b, moved, PLAN);
  assert.equal(out.optimiser_plan, OLD);
  assert.equal(out.price_mode, "exVat"); // unrelated queued change still saveable
  assert.equal(out.seating_positions[0].x, 2); // the newer design intent is preserved
  assert.equal(planOnly(b, moved, base, true).ok, false);
});

test("an incompatible plan with nothing previously stored attaches nothing", () => {
  const b = {}; observePlanBinding(b, PLAN, id(base));
  const moved = { ...base, dolby_config: "9.1.4" };
  assert.equal(payload(b, moved, PLAN).optimiser_plan, null);
});

test("failure notes, retry recovery and lever-decision edits never re-bind to an edited design", () => {
  const b = completed();
  const moved = { ...base, subwooferInstances: [{ id: "a", x: 0.9, y: 0.2, delayMs: 0 }] };
  observePlanBinding(b, { ...PLAN, failure: { status: "plan_save_blocked" } }, id(moved));
  observePlanBinding(b, { ...PLAN, failure: null, leverDecisions: { delay: true } }, id(moved));
  assert.equal(payload(b, moved, PLAN).optimiser_plan, OLD);
});

test("validated auto-apply result binds to its resulting identity only", () => {
  const b = completed();
  const applied = { ...base, subwooferInstances: [{ id: "a", x: 0.5, y: 0.2, delayMs: 4 }] };
  const post = { ...PLAN, designFingerprint: "fp2-applied" };
  observePlanBinding(b, post, id(applied)); // run's own verified post-apply plan write
  assert.equal(payload(b, applied, post).optimiser_plan, post);
  assert.equal(payload(b, base, post).optimiser_plan, OLD); // the pre-apply design never carries it
});

test("lever apply re-binds through its applied-lever record", () => {
  const b = completed();
  const after = { ...base, subwooferInstances: [{ id: "a", x: 0.5, y: 0.2, delayMs: 6 }] };
  const withApply = { ...PLAN, appliedLeverRecords: [{ lever: "delay", resultingDesignFingerprint: "x" }] };
  observePlanBinding(b, withApply, id(after));
  assert.equal(payload(b, after, withApply).optimiser_plan, withApply);
});

test("edit during saving: saved plan stays attached to the design it was written with", () => {
  const b = completed();
  assert.equal(payload(b, base, PLAN).optimiser_plan, PLAN); // payload captured
  b.persistedPlan = PLAN;                                    // write acknowledged
  const later = { ...base, subwooferInstances: [{ id: "a", x: 1.2, y: 0.2, delayMs: 0 }] };
  assert.equal(payload(b, later, PLAN).optimiser_plan, PLAN); // later autosave keeps the stored plan
});

test("unbound or unidentifiable plan fails closed", () => {
  assert.equal(payload({ persistedPlan: OLD }, base, PLAN).optimiser_plan, OLD);
  const b = {}; observePlanBinding(b, PLAN, null);
  assert.equal(payload(b, base, PLAN).optimiser_plan, null);
});

test("restored plan is bound to its stored design", () => {
  const b = {}; bindPersistedPlan(b, OLD, id(base));
  assert.equal(payload(b, base, OLD).optimiser_plan, OLD);
});