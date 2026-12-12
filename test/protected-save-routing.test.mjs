import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { classifySaveReason, diagnoseSave, trackSaveEvidence } from "../src/components/state/saveReliabilityEvidence.js";

// Loads the real conditional writer with its two external imports stubbed.
let source = await fs.readFile(new URL("../src/components/state/conditionalDesignSave.js", import.meta.url), "utf8");
const fingerprintSource = await fs.readFile(new URL("../src/components/proposal/engineeringAuthority/engineeringFingerprint.js", import.meta.url), "utf8");
const stringifySource = fingerprintSource.slice(fingerprintSource.indexOf("export function stableStringify"), fingerprintSource.indexOf("function fnv1a32Seeded")).replace("export ", "");
source = source.replace("'./saveReliabilityEvidence.js'", JSON.stringify(new URL("../src/components/state/saveReliabilityEvidence.js", import.meta.url).href));
source = source.replace(/import \{ base44 \}[^\n]+\n/, "const base44 = {};\n").replace(/import \{ stableStringify \}[^\n]+\n/, stringifySource);
const {
  createSaveBaseline, saveDesignConditionally, saveSharedConditionally, isProtectedBaseline,
  DESIGN_CONFLICT, PROTECTED_SAVE_BLOCKED, SAVE_NOT_ACCEPTED, PROTECTED_SAVE_MESSAGE,
} = await import("data:text/javascript;base64," + Buffer.from(source).toString("base64"));

const copy = (v) => JSON.parse(JSON.stringify(v));
// A store that behaves like the platform: a protected row refuses a client update with zero matches.
function fixture({ protectedRows = false, refuseWrites = false } = {}) {
  const rows = {
    Project: { id: "p", account_id: "a", updated_date: "1", room_width: 4, ...(protectedRows ? { controlled_save: true } : {}) },
    ProjectVersion: { id: "v", project_id: "p", account_id: "a", updated_date: "1", design_state: { seats: 4 }, ...(protectedRows ? { controlled_save: true } : {}) },
  };
  let calls = 0, beforeWrite = null;
  const entities = Object.fromEntries(Object.keys(rows).map((kind) => [kind, {
    filter: async () => [copy(rows[kind])],
    updateMany: async (query, update) => {
      calls++;
      if (beforeWrite) { const fn = beforeWrite; beforeWrite = null; await fn(rows[kind]); }
      if (refuseWrites || rows[kind].controlled_save === true) return { updated: 0 };
      if (Object.entries(query).some(([k, v]) => rows[kind][k] !== v)) return { updated: 0 };
      rows[kind] = { ...rows[kind], ...copy(update.$set), updated_date: String(Number(rows[kind].updated_date) + 1) };
      return { updated: 1 };
    },
  }]));
  return { rows, client: { entities }, baseline: () => createSaveBaseline(rows.Project, rows.ProjectVersion),
    race: (fn) => { beforeWrite = fn; }, get calls() { return calls; } };
}

test("a protected project is refused before any write is dispatched", async () => {
  const f = fixture({ protectedRows: true }), b = f.baseline();
  assert.equal(isProtectedBaseline(b), true);
  await assert.rejects(saveDesignConditionally(b, { seats: 9 }, () => {}, f.client), { code: PROTECTED_SAVE_BLOCKED, message: PROTECTED_SAVE_MESSAGE });
  await assert.rejects(saveSharedConditionally(b, { room_width: 9 }, () => {}, f.client), { code: PROTECTED_SAVE_BLOCKED });
  assert.equal(f.calls, 0);
  assert.deepEqual(f.rows.ProjectVersion.design_state, { seats: 4 });
});

test("protection is read from the live record, not only from a stale baseline", async () => {
  const f = fixture(), b = f.baseline();
  assert.equal(isProtectedBaseline(b), false);
  f.rows.ProjectVersion.controlled_save = true;
  await assert.rejects(saveDesignConditionally(b, { seats: 9 }, () => {}, f.client), { code: PROTECTED_SAVE_BLOCKED });
  assert.equal(f.calls, 0);
});

test("a blocked protected save keeps the baseline and is not reported as a conflict", async () => {
  const f = fixture({ protectedRows: true }), b = f.baseline();
  await assert.rejects(saveDesignConditionally(b, { seats: 9 }, () => {}, f.client));
  assert.equal(b.conflict, undefined);
  const tracked = trackSaveEvidence(b);
  const error = Object.assign(new Error(PROTECTED_SAVE_MESSAGE), { code: PROTECTED_SAVE_BLOCKED });
  assert.equal(classifySaveReason(error), "editing_control");
  const diagnosis = diagnoseSave(tracked.evidence, error, false);
  assert.equal(diagnosis.failureClass, "not_attempted");
  assert.equal(diagnosis.writeAttempted, false);
  tracked.stop();
});

test("zero records updated with an unchanged record is not 'changed while saving'", async () => {
  const f = fixture({ refuseWrites: true }), b = f.baseline();
  const tracked = (await import("../src/components/state/saveReliabilityEvidence.js")).trackSaveEvidence(b);
  let caught;
  try { await saveDesignConditionally(b, { seats: 9 }, () => {}, f.client); } catch (e) { caught = e; }
  assert.equal(caught?.code, SAVE_NOT_ACCEPTED);
  assert.doesNotMatch(caught.message, /changed while saving/i);
  assert.equal(classifySaveReason(caught), "rejected_by_server");
  const diagnosis = diagnoseSave(tracked.evidence, caught, false);
  assert.equal(diagnosis.failureClass, "write_failed");
  assert.equal(diagnosis.outcome, "failed");
  assert.deepEqual(f.rows.ProjectVersion.design_state, { seats: 4 });
  tracked.stop();
});

test("a genuine concurrent change is still reported as a conflict", async () => {
  const f = fixture(), b = f.baseline();
  f.race((row) => { row.updated_date = "2"; row.design_state = { seats: 6 }; });
  await assert.rejects(saveDesignConditionally(b, { seats: 9 }, () => {}, f.client), { code: DESIGN_CONFLICT });
  assert.deepEqual(f.rows.ProjectVersion.design_state, { seats: 6 });
});

test("a metadata-only change during the write keeps the original retry wording", async () => {
  const f = fixture(), b = f.baseline();
  f.race((row) => { row.updated_date = "2"; row.version_name = "Renamed"; });
  await assert.rejects(saveDesignConditionally(b, { seats: 9 }, () => {}, f.client), /record changed while saving/i);
  assert.equal(classifySaveReason(new Error("The record changed while saving. Your edits remain open; retry the save.")), "record_changed_while_saving");
});

test("an unprotected project still saves directly", async () => {
  const f = fixture(), b = f.baseline();
  await saveDesignConditionally(b, { seats: 9 }, () => {}, f.client);
  assert.deepEqual(f.rows.ProjectVersion.design_state, { seats: 9 });
  assert.equal(f.calls, 1);
});

test("the designer gates autosave and manual save on the protected baseline and keeps edits", async () => {
  const loader = await fs.readFile(new URL("../src/components/hooks/useProjectLoader.jsx", import.meta.url), "utf8");
  const gates = loader.match(/getSaveMode\(effectiveProjectId\) !== "server" && isProtectedBaseline|saveMode !== "server" && isProtectedBaseline/g) || [];
  assert.equal(gates.length, 2);
  // The autosave gate returns before the in-flight lock and leaves the queue dirty.
  const gate = loader.slice(loader.indexOf('getSaveMode(effectiveProjectId) !== "server" && isProtectedBaseline'));
  assert.match(gate.slice(0, 400), /setAutosaveStatus\("protected"\);\s*return;/);
  assert.doesNotMatch(gate.slice(0, 400), /r\.dirty = false/);
});