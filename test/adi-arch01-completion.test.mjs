import assert from "node:assert/strict";
import { test } from "node:test";
import React from "react";
import { act, create } from "react-test-renderer";
import { canRetainApplicableResult, deriveNoChangeReceipt, isVerifiedCompletion, stampCompletion } from "../src/components/room/bass/optimiserPlan/adiCompletion.js";
import { OPTIMISER_PLAN_VERSION } from "../src/components/room/bass/optimiserPlan/optimiserPlanConstants.js";
import { hydrateOptimiserPlan, waitForOptimiserPlanSave } from "../src/components/room/bass/optimiserPlan/optimiserPlanPersistence.js";
import { getOptimiserPlanAuthority, resetOptimiserPlanAuthority, setOptimiserPlanAuthority } from "../src/components/room/bass/optimiserPlan/optimiserPlanStore.js";
import { beginOptimiserRun, resetOptimiserRunAuthority } from "../src/components/room/bass/optimiserPlan/optimiserRunAuthority.js";
import { useOptimiserPlanView } from "../src/components/room/bass/optimiserPlan/useOptimiserPlanView.js";
import { registerElectronicPersistence } from "../src/components/room/bass/optimiseWorkflow/electronicPersistence.js";
import { createSaveBaseline, saveDesignConditionally } from "../src/components/state/conditionalDesignSave.js";

const ids = { projectId: "owned-project", versionId: "owned-version", currentDesignFingerprint: "bass-design-fingerprint" };
const evidence = {
  planVersion: OPTIMISER_PLAN_VERSION,
  recordKind: "run_evidence",
  projectId: ids.projectId,
  versionId: ids.versionId,
  designFingerprint: ids.currentDesignFingerprint,
  resultFingerprint: "bass-result-fingerprint",
  terminalOutcome: "trade_off",
  run: { runId: "owned-completed", startedAt: "2026-12-07T09:00:00Z" },
};
const bytes = value => Buffer.byteLength(JSON.stringify(value));

test("owned canonical save takes one conditional version write, deduplicates and cold restores", async t => {
  const project = { id: ids.projectId, account_id: "owned-account" };
  let version = {
    id: ids.versionId, project_id: project.id, account_id: project.account_id,
    updated_date: "2026-12-07T09:00:00Z",
    design_state: { subwooferInstances: [{ id: "sub1", gainDb: 0, delayMs: 0 }], splConfig: { crossover: { frequencyHz: 80 } } },
  };
  const originalSettings = structuredClone(version.design_state);
  const baseline = createSaveBaseline(project, version);
  const requests = [];
  const read = async () => structuredClone(version);
  const client = { entities: { ProjectVersion: {
    filter: async () => [await read()],
    updateMany: async (query, patch) => {
      assert.equal(query.updated_date, version.updated_date);
      assert.equal(query.project_id, project.id);
      requests.push({ query, patch });
      version = { ...version, ...patch.$set, updated_date: "2026-12-07T09:00:01Z" };
      return { updated: 1 };
    },
  } } };
  const unregister = registerElectronicPersistence(project.id, version.id, work => work({
    current: () => true,
    readVersion: read,
    writePlan: plan => saveDesignConditionally(baseline, { ...version.design_state, optimiser_plan: plan }, () => {}, client),
  }));
  t.after(unregister);
  t.after(() => resetOptimiserPlanAuthority(ids.projectId, ids.versionId));
  t.after(() => resetOptimiserRunAuthority(ids.projectId, ids.versionId));
  const plan = stampCompletion(evidence, { outcome: "trade_off" });
  setOptimiserPlanAuthority(project.id, version.id, plan);
  const pending = waitForOptimiserPlanSave(project.id, version.id, plan.run.runId);
  assert.equal(waitForOptimiserPlanSave(project.id, version.id, plan.run.runId), pending);
  await pending;
  await waitForOptimiserPlanSave(project.id, version.id, plan.run.runId);
  assert.equal(requests.length, 1);
  const { optimiser_plan: saved, ...settings } = version.design_state;
  assert.deepEqual(settings, originalSettings);
  assert.deepEqual(saved.completion, plan.completion);
  assert.equal(deriveNoChangeReceipt(saved, ids).status, "not-applied");
  console.log("Owned fixture JSON bytes", { canonicalResult: bytes(saved), version: bytes(version), write: bytes(requests[0]), read: bytes(version) });

  resetOptimiserPlanAuthority(project.id, version.id);
  resetOptimiserRunAuthority(project.id, version.id);
  hydrateOptimiserPlan(project.id, version.id, (await read()).design_state.optimiser_plan);
  let panel;
  function View() { panel = useOptimiserPlanView(ids); return null; }
  let root;
  await act(async () => { root = create(React.createElement(View)); });
  t.after(() => root.unmount());
  assert.equal(panel.run.runId, plan.run.runId);
  assert.equal(panel.runIdentityStatus, "resolved");
  for (const status of ["failed", "cancelled", "abandoned"]) {
    await act(async () => { beginOptimiserRun(project.id, version.id); });
    assert.equal(panel.run.runId, plan.run.runId, status);
    assert.ok(canRetainApplicableResult(getOptimiserPlanAuthority(project.id, version.id), ids));
  }
  assert.equal(requests.length, 1);
});

test("receipt requires verified canonical identity, exact fingerprint and a completed no-change outcome", () => {
  const plan = stampCompletion(evidence, { outcome: "no_useful_improvement" });
  assert.equal(deriveNoChangeReceipt(plan, ids).status, "no-changes");
  for (const outcome of ["failed", "evaluation_incomplete", "cancelled", "blocked", "unknown", null]) {
    assert.equal(deriveNoChangeReceipt(stampCompletion(evidence, { outcome }), ids), null);
  }
  for (const invalid of [
    evidence, { ...plan, projectId: "other" }, { ...plan, resultFingerprint: "other" },
    { ...plan, run: { runId: "other" } }, { ...plan, failure: { status: "save-failed" } },
  ]) {
    assert.equal(isVerifiedCompletion(invalid, ids), false);
  }
  assert.equal(deriveNoChangeReceipt(plan, { ...ids, currentDesignFingerprint: "stale" }), null);
  assert.equal(deriveNoChangeReceipt(plan, { ...ids, versionId: "other" }), null);
  assert.equal(deriveNoChangeReceipt(stampCompletion(evidence, { outcome: "actionable_plan", electronicChangesApplied: true }), ids), null);
});
