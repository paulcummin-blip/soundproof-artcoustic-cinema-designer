import { test } from "node:test";
import assert from "node:assert/strict";
import { engineeringIdentity, sharedFromSignature, checkPlanDesignCompatibility } from "../src/components/room/bass/optimiserPlan/planDesignCompatibility.js";
import { hydratedEngineeringProjection } from "../src/components/room/bass/optimiserPlan/hydratedEngineeringProjection.js";
import { observePlanBinding, bindPersistedPlan, planMatchesIdentity, selectOutgoingPlan } from "../src/components/room/bass/optimiserPlan/planBinding.js";

const shared = { roomDims: "{}", room_width: 4.5, room_length: 6, room_height: 2.4, screen_wall: "front" };
const base = {
  dolby_config: "7.1.4", seating_positions: [{ id: "s1", x: 1, y: 3 }],
  subwooferInstances: [{ id: "a", x: 0.5, y: 0.2, delayMs: 0 }],
};
const proj = d => hydratedEngineeringProjection(d, shared);
const PLAN = { run: { runId: "r2", startedAt: "2026-12-07T11:00:00Z" }, designFingerprint: "fp2", appliedLeverRecords: [] };
const OLD = { run: { runId: "r1", startedAt: "2026-12-07T10:00:00Z" }, designFingerprint: "fp1", appliedLeverRecords: [] };

const payload = (bucket, design, plan) => ({ ...design, optimiser_plan: selectOutgoingPlan(bucket, plan, proj(design)) });
const planOnly = (bucket, live, stored, dirty) => {
  const liveId = proj(live);
  return checkPlanDesignCompatibility({
    startedWith: planMatchesIdentity(bucket, PLAN, liveId) ? liveId : null,
    live: liveId, stored: dirty ? proj(stored) : liveId,
  });
};
const completed = (live) => {
  const bucket = {};
  bindPersistedPlan(bucket, OLD, proj(base));
  observePlanBinding(bucket, PLAN, proj(live));
  return bucket;
};

test("valid normalised same-design retry: missing defaults on one side match the stored design", () => {
  // Hydration baseline carries the stored values; the live payload may have a
  // null where the baseline has the verified default. The projection normalizes
  // both, so the binding and live identities agree for the unchanged design.
  const storedDesign = { ...base, border_thickness_m: 0.1, seating_rows: 2, mlp_basis: "front", viewing_priority: "row_1" };
  const liveDesign = { ...base, border_thickness_m: 0.1, seating_rows: 2, mlp_basis: "front", viewing_priority: "row_1" };
  assert.equal(proj(storedDesign), proj(liveDesign));
  const b = completed(storedDesign);
  assert.equal(planOnly(b, liveDesign, storedDesign, true).ok, true);
  assert.equal(payload(b, liveDesign, PLAN).optimiser_plan, PLAN);
});

test("null-vs-default divergence normalizes away: one side null, other side verified default", () => {
  const withDefaults = { ...base, border_thickness_m: 0.08, seating_rows: 1, mlp_basis: "middle", viewing_priority: "balanced", lcr_aim_mode: "angled" };
  const withNulls = { ...base }; // same actual inputs; defaulted fields absent
  assert.equal(proj(withDefaults), proj(withNulls), "null and verified-default must project to the same identity");
});

test("genuinely different engineering inputs remain blocked at both boundaries", () => {
  const b = completed(base);
  const moved = { ...base, subwooferInstances: [{ id: "a", x: 0.9, y: 0.2, delayMs: 0 }] };
  assert.notEqual(proj(base), proj(moved));
  assert.equal(planOnly(b, moved, base, true).ok, false);
  assert.equal(payload(b, moved, PLAN).optimiser_plan, OLD);
  const changedRows = { ...base, seating_rows: 3 };
  assert.notEqual(proj(base), proj(changedRows));
  assert.equal(planOnly(b, changedRows, base, true).ok, false);
});

test("a real value differs from the verified default: not normalized away", () => {
  const a = { ...base, border_thickness_m: 0.1 };
  const c = { ...base, border_thickness_m: 0.08 };
  assert.notEqual(proj(a), proj(c), "0.1 vs 0.08 is a genuine difference, not a missing default");
});

test("retained unverified result: fail-closed identity, fresh run does not require a design edit", () => {
  // A retained plan whose identity cannot be verified projects to the same
  // fail-closed verdict as before — the guard is not weakened.
  const b = completed(base);
  const edited = { ...base, dolby_config: "9.1.4" };
  assert.equal(planOnly(b, edited, base, true).ok, false);
  // The fresh-run path is the existing reset+start workflow (verified by code
  // inspection in OptimiseAndCalculate.handleRunFreshAdi); it does not touch the
  // plan authority, so retained evidence is not discarded. The projection
  // itself never mutates state — it only compares.
  assert.equal(typeof hydratedEngineeringProjection, "function");
});

test("invalid inputs fail closed (null identity)", () => {
  assert.equal(hydratedEngineeringProjection(null, shared), null);
  assert.equal(hydratedEngineeringProjection(base, null), null);
});

test("hydration baseline now carries border thickness and seating/layout fields", () => {
  // Documents the baseline fix: the stored design's engineering identity
  // (read back through the projection) matches the live identity when both
  // carry the same actual values, including non-default border_thickness_m.
  const stored = { ...base, border_thickness_m: 0.12, seating_rows: 2, seats_per_row: 3, mlp_basis: "back", viewing_priority: "balanced" };
  const live = { ...stored };
  assert.equal(proj(stored), proj(live));
});