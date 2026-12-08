import { test } from "node:test";
import assert from "node:assert/strict";
import { engineeringIdentity, sharedFromSignature, checkPlanDesignCompatibility } from "../src/components/room/bass/optimiserPlan/planDesignCompatibility.js";
import { saveCompletedPlan } from "../src/components/room/bass/optimiserPlan/completedPlanSave.js";

const shared = { roomDims: '{"widthM":4.5,"lengthM":6,"heightM":2.4}', room_width: 4.5, room_length: 6, room_height: 2.4, screen_wall: "front" };
const design = { dolby_config: "7.1.4", seating_positions: [{ id: "s1", x: 1, y: 3 }], subwooferInstances: [{ id: "a", x: 0.5, y: 0.2 }], overlays: { grid: false }, price_mode: "incVat" };
const id = (d, s = shared) => engineeringIdentity(d, s);
const plan = { projectId: "p", versionId: "v", designFingerprint: "fp", run: { runId: "r", startedAt: "2026-12-07T10:00:00Z" }, levers: { delay: { recommended: 7 } } };

// Mirrors the writePlan guard in the save owner (dirty queue + identity check).
function owner({ stored, live, startedWith, dirty = true, sharedSig = JSON.stringify(shared) }) {
  let row = { id: "v", project_id: "p", design_state: stored };
  let writes = 0;
  return {
    get row() { return row; }, get writes() { return writes; },
    args: {
      projectId: "p", versionId: "v", plan, current: () => true,
      readVersion: async () => row,
      writePlan: async p => {
        if (dirty) {
          const verdict = checkPlanDesignCompatibility({ startedWith, live, stored: engineeringIdentity(row.design_state, sharedFromSignature(sharedSig)) });
          if (!verdict.ok) throw Object.assign(new Error(verdict.reason), { persistenceOutcome: "admission_denied" });
        }
        writes++;
        row = { ...row, design_state: { ...row.design_state, optimiser_plan: p } };
      },
    },
  };
}

test("unchanged design with a dirty queue saves a valid ADI result with exact readback", async () => {
  const same = id(design);
  const o = owner({ stored: design, live: same, startedWith: same });
  const r = await saveCompletedPlan(o.args);
  assert.equal(o.writes, 1);
  assert.equal(r.reused, false);
  assert.deepEqual(o.row.design_state.optimiser_plan, plan);
});

test("newer unrelated live edits do not block and the stored unrelated data is untouched", async () => {
  const same = id(design);
  const liveWithUnrelated = id({ ...design, overlays: { grid: true }, price_mode: "exVat" });
  assert.equal(liveWithUnrelated, same);
  const o = owner({ stored: design, live: liveWithUnrelated, startedWith: same });
  await saveCompletedPlan(o.args);
  assert.deepEqual(o.row.design_state.overlays, { grid: false });
  assert.equal(o.row.design_state.price_mode, "incVat");
  assert.equal(o.writes, 1);
});

test("a genuine engineering change since the save began blocks persistence and writes nothing", async () => {
  const started = id(design);
  const changed = id({ ...design, subwooferInstances: [{ id: "a", x: 0.9, y: 0.2 }] });
  const o = owner({ stored: design, live: changed, startedWith: started });
  await assert.rejects(saveCompletedPlan(o.args), /changed after this ADI result/);
  assert.equal(o.writes, 0);
  assert.equal(o.row.design_state.optimiser_plan, undefined);
});

test("stored design lacking the live engineering inputs blocks persistence", async () => {
  const live = id({ ...design, seating_positions: [{ id: "s1", x: 2, y: 3 }] });
  const o = owner({ stored: design, live, startedWith: live });
  await assert.rejects(saveCompletedPlan(o.args), /does not yet contain/);
  assert.equal(o.writes, 0);
});

test("a shared room-geometry edit is an engineering change", async () => {
  const started = id(design);
  const live = id(design, { ...shared, room_length: 6.5 });
  const o = owner({ stored: design, live, startedWith: started });
  await assert.rejects(saveCompletedPlan(o.args), /changed after this ADI result/);
  assert.equal(o.writes, 0);
});

test("unverifiable identity fails closed", () => {
  assert.equal(checkPlanDesignCompatibility({ startedWith: null, live: "a", stored: "a" }).ok, false);
  assert.equal(checkPlanDesignCompatibility({ startedWith: "a", live: "a", stored: engineeringIdentity(design, sharedFromSignature("")) }).ok, false);
});

test("exact saved result is reused on retry without a second write; a mismatched readback fails", async () => {
  const same = id(design);
  const o = owner({ stored: design, live: same, startedWith: same });
  await saveCompletedPlan(o.args);
  const again = await saveCompletedPlan(o.args);
  assert.equal(again.reused, true);
  assert.equal(o.writes, 1);
  const bad = owner({ stored: design, live: same, startedWith: same });
  bad.args.writePlan = async () => { throw new Error("network acknowledgement lost"); };
  await assert.rejects(saveCompletedPlan(bad.args), /network acknowledgement lost/);
});

test("a newer saved run is never overwritten (editing-authority/concurrency guard unchanged)", async () => {
  const same = id(design);
  const o = owner({ stored: { ...design, optimiser_plan: { ...plan, run: { runId: "new", startedAt: "2026-12-07T11:00:00Z" } } }, live: same, startedWith: same });
  await assert.rejects(saveCompletedPlan(o.args), /newer optimisation/);
  assert.equal(o.writes, 0);
});