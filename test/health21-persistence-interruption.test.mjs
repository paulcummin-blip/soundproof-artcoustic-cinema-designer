// HEALTH-21 — engineering persistence interruption, 23 December 2026.
// The real Stage 1/2 hooks and entity adapter talk to the real server authority over
// disposable in-memory tables that validate record ids as the platform does.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { build } from "esbuild";
import React from "react";
import Renderer, { act } from "react-test-renderer";
import { performSharedEngineeringOperation } from "../base44/shared/sharedEngineeringPersistence.js";
import { describeRejection, installGlobalExperienceMonitoring, configureExperienceTransport, setExperienceContext, flushExperienceIncidents } from "../src/components/systemHealth/clientExperienceMonitor.js";

const require = createRequire(import.meta.url);
const P = "aaaaaaaaaaaaaaaaaaaaaaaa", V = "bbbbbbbbbbbbbbbbbbbbbbbb", ACC = "cccccccccccccccccccccccc";
const unhandled = [];
process.on("unhandledRejection", (reason) => unhandled.push(reason));

const { outputFiles } = await build({
  stdin: { resolveDir: process.cwd(), contents: `
    export { useStage1PlacementOptimiser } from "@/components/room/bass/stage1/useStage1PlacementOptimiser";
    export { useStage2PlacementOptimiser } from "@/components/room/bass/stage2/useStage2PlacementOptimiser";
    export { stage1PlacementController, publishHydratedStage1 } from "@/components/room/bass/stage1/stage1PlacementStore";
    export { stage2PlacementController } from "@/components/room/bass/stage2/stage2PlacementStore";
    export { hydrateStage1PlacementCache, syncStage1PlacementCache } from "@/components/room/bass/stage1/stage1PlacementPersistence";` },
  alias: { "@": process.cwd() + "/src" }, platform: "node", format: "cjs", bundle: true, write: false,
  logLevel: "silent", external: ["react"], loader: { ".js": "jsx" },
  define: { "import.meta.env": "{}", "import.meta.url": JSON.stringify(import.meta.url) },
  plugins: [{ name: "transport", setup(b) {
    b.onResolve({ filter: /^@\/api\/base44Client$/ }, () => ({ path: "transport", namespace: "fixture" }));
    b.onLoad({ filter: /.*/, namespace: "fixture" }, () => ({ contents: "export const base44 = globalThis.health21Client;" }));
  } }],
});

const httpError = (status, data) => Object.assign(new Error(`Request failed with status code ${status}`), { response: { status, data } });

function table(rows, stats, faults, name) {
  const pass = (kind) => { stats[kind] = (stats[kind] || 0) + 1; faults[`${name}.${kind}`]?.(); };
  const matches = (row, q) => Object.entries(q || {}).every(([k, v]) => (v && v.$in ? v.$in.includes(row[k]) : row[k] === v));
  return {
    rows,
    async filter(q = {}, _sort, limit = 100) {
      // The platform refuses a malformed record id outright.
      if (typeof q.id === "string" && !/^[0-9a-f]{24}$/.test(q.id)) throw httpError(400, {});
      pass("filter");
      return structuredClone(rows.filter((row) => matches(row, q)).slice(0, limit));
    },
    async create(data) {
      const row = { ...structuredClone(data), id: String(rows.length + 1).padStart(24, "d"), updated_date: "t1" };
      rows.push(row); pass("create"); return structuredClone(row);
    },
    async update(id, data) {
      const row = rows.find((item) => item.id === id);
      Object.assign(row, structuredClone(data)); pass("update"); return structuredClone(row);
    },
  };
}

// A disposable project: fresh tables, transport and module state for each case.
function disposable() {
  const faults = {}, requests = [], stats = { cache: {} };
  const make = (name, rows = [], target = {}) => table(rows, target, faults, name);
  const entities = {
    Project: make("Project", [{ id: P, account_id: ACC }]),
    ProjectVersion: make("ProjectVersion", [{ id: V, project_id: P, account_id: ACC }]),
    Stage1PlacementCache: make("Stage1PlacementCache", [], stats.cache),
    Stage2PlacementCache: make("Stage2PlacementCache"), ProjectAnalysisCache: make("ProjectAnalysisCache"),
    OptimiserRunHistory: make("OptimiserRunHistory"), EngineeringCacheQuarantine: make("EngineeringCacheQuarantine"),
    ProjectSharePilotGrant: make("ProjectSharePilotGrant"), MonitoredOperation: make("MonitoredOperation"),
  };
  globalThis.health21Client = { entities: {}, functions: { invoke: async (_name, body) => {
    const request = { entity: body.entity, op: body.op, version: body.version_id };
    requests.push(request);
    let result;
    // As entry.ts: an error the authority did not classify is a 503 without an outcome.
    try {
      result = await performSharedEngineeringOperation(entities, {
        session: { id: "user", account_id: ACC }, ownerAccountId: ACC, body, sharedEditingEnabled: true,
      });
    } catch { result = { status: 503, body: { error: "SHARED_ENGINEERING_PERSISTENCE_FAILED" } }; }
    request.status = result.status;
    if (result.status !== 200) throw httpError(result.status, result.body);
    return { data: result.body };
  } } };
  const module = { exports: {} };
  new Function("require", "module", "exports", outputFiles[0].text)(require, module, module.exports);
  const app = module.exports, searches = [];
  app.stage1PlacementController.schedule = (request) => searches.push(request);
  app.stage2PlacementController.schedule = (request) => searches.push(request);
  return { app, entities, requests, faults, stats, searches };
}

const design = {
  roomDims: { widthM: 4.5, lengthM: 6, heightM: 2.4 }, rspPosition: { x: 2.25, y: 3, z: 1.2 },
  seatingPositions: [{ id: "s1", x: 2.25, y: 3, z: 1.2, priority: "primary" }],
};
const temporary = () => { throw httpError(503, {}); };
const results = { one_sub_result: { quantity: 1, finalists: [], aProhibitionValidation: "PASS" } };

test("the recorded 503 is reproduced by the placeholder version, not by an outage", async () => {
  const { app, requests, stats } = disposable();
  await assert.rejects(app.hydrateStage1PlacementCache(P, "free", undefined, { throwOnFailure: true }), (error) => {
    assert.equal(error.response.status, 503);
    assert.deepEqual(error.response.data, { error: "ENGINEERING_PREREQUISITE_UNAVAILABLE", upstream_status: 400 });
    return true;
  });
  assert.equal(requests.length, 1);
  assert.deepEqual(stats.cache, {}, "refused before the cache was read or written");
});

test("a new project waits for its version, then reads each cache once and searches once", async () => {
  const { app, requests, searches } = disposable();
  const finalists = [{ id: "one", familyId: "RP22_F", sources: [{ xNorm: 0.5, yNorm: 0.1 }] }];
  for (const version of ["free", V]) app.publishHydratedStage1(P, version, "stage1:verified", { one_sub_result: { finalists } });
  let stage2;
  function Designer({ versionId }) {
    app.useStage1PlacementOptimiser({ ...design, projectId: P, versionId, enabled: true, requestId: "bda-rec:h21", recommendationQuantities: [1, 2, 4] });
    stage2 = app.useStage2PlacementOptimiser({
      ...design, projectId: P, versionId, expectedStage1Fingerprint: "stage1:verified", enabled: false, requestId: null,
      recommendationQuantities: [1, 2, 4], selectedSubModel: "SUB2-12", currentQuantity: 1, subwooferBottomHeightM: 0,
      splConfig: { selectedP14TargetBasis: "minimum", selectedP14Level: 2 },
    });
    return null;
  }
  let tree;
  await act(async () => { tree = Renderer.create(React.createElement(Designer, { versionId: "free" })); });
  assert.ok(stage2.computedFingerprint, "Stage 2 had everything it needed to read");
  assert.deepEqual(requests, []);
  assert.deepEqual(searches, [], "nothing is calculated under a placeholder version");
  await act(async () => { tree.update(React.createElement(Designer, { versionId: V })); });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
  assert.deepEqual(requests.map((r) => [r.entity, r.op, r.version, r.status]).sort(), [
    ["Stage1PlacementCache", "filter", V, 200], ["Stage2PlacementCache", "filter", V, 200],
  ]);
  assert.equal(searches.length, 1);
  assert.equal(searches[0].versionId, V);
  await act(async () => tree.unmount());
});

test("a temporary 503 on a read blocks replacement and is recovered by a later read", async () => {
  const { app, faults, requests } = disposable();
  await app.syncStage1PlacementCache(P, V, "fp", results, null);
  faults["Stage1PlacementCache.filter"] = temporary;
  await assert.rejects(app.hydrateStage1PlacementCache(P, V, undefined, { throwOnFailure: true }));
  delete faults["Stage1PlacementCache.filter"];
  const saved = await app.hydrateStage1PlacementCache(P, V, undefined, { throwOnFailure: true });
  assert.equal(saved.current_fingerprint, "fp");
  assert.equal(requests.filter((r) => r.op === "create").length, 1);
});

test("a temporary 503 while verifying the write target attempts no write", async () => {
  const { app, faults, stats } = disposable();
  faults["Project.filter"] = temporary;
  await assert.rejects(app.syncStage1PlacementCache(P, V, "fp", results, null),
    (error) => error.persistenceOutcome === "verification_unavailable");
  assert.equal(stats.cache.create, undefined);
  delete faults["Project.filter"];
  await app.syncStage1PlacementCache(P, V, "fp", results, null);
  assert.equal(stats.cache.create, 1);
});

test("an ambiguous write is not repeated; saved state is checked first and no duplicate is made", async () => {
  const { app, faults, stats, entities, requests } = disposable();
  // The row commits, then the acknowledgement is lost.
  faults["Stage1PlacementCache.create"] = temporary;
  await assert.rejects(app.syncStage1PlacementCache(P, V, "fp", results, null),
    (error) => error.persistenceOutcome === "outcome_unverified");
  assert.equal(stats.cache.create, 1, "one attempt only");
  delete faults["Stage1PlacementCache.create"];
  const before = requests.length;
  await app.syncStage1PlacementCache(P, V, "fp", results, null);
  assert.deepEqual(requests.slice(before).map((r) => r.op), ["filter", "update"]);
  assert.equal(entities.Stage1PlacementCache.rows.length, 1);
});

test("a persistent failure stays a failure and never permits a replacement search", async () => {
  const { app, faults, requests, searches } = disposable();
  faults["ProjectVersion.filter"] = temporary;
  function Designer() {
    app.useStage1PlacementOptimiser({ ...design, projectId: P, versionId: V, enabled: true, requestId: "bda-rec:h21", recommendationQuantities: [1, 2, 4] });
    return null;
  }
  let tree;
  await act(async () => { tree = Renderer.create(React.createElement(Designer)); });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
  assert.deepEqual(requests.map((r) => r.status), [503], "reported once, not retried in a loop");
  assert.deepEqual(searches, []);
  await act(async () => tree.unmount());
});

test("a rejection without an Error still alerts and now states what it was", async () => {
  assert.equal(describeRejection(new Error("x")), undefined);
  assert.equal(describeRejection(undefined), "Rejected without an error object. Value type: undefined.");
  assert.equal(describeRejection(null), "Rejected without an error object. Value type: null.");
  assert.equal(describeRejection({ client: "private" }), "Rejected without an error object. Value type: Object.");
  const listeners = {}, sent = [];
  const saved = Object.fromEntries(["window", "document", "location"].map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]));
  const set = (key, value) => Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  set("window", { addEventListener: (type, fn) => { listeners[type] = fn; }, removeEventListener() {} });
  set("document", { visibilityState: "visible", addEventListener() {}, removeEventListener() {} });
  set("location", { pathname: "/Projects", search: "", hostname: "example.test" });
  const interval = globalThis.setInterval;
  globalThis.setInterval = (...args) => { const timer = interval(...args); timer.unref(); return timer; };
  try {
    configureExperienceTransport(async (_name, payload) => { sent.push(payload); return { data: { recorded: true } }; });
    setExperienceContext({ userId: "u", pagePath: "/Projects" });
    const stop = installGlobalExperienceMonitoring();
    listeners.unhandledrejection({ reason: "token=secret failed for a@b.test" });
    await flushExperienceIncidents();
    stop();
  } finally {
    globalThis.setInterval = interval;
    for (const [key, descriptor] of Object.entries(saved)) descriptor ? Object.defineProperty(globalThis, key, descriptor) : delete globalThis[key];
  }
  assert.equal(sent.length, 1);
  assert.equal(sent[0].error_code, "UNHANDLED_REJECTION");
  assert.match(sent[0].error_detail, /^Rejected with text: /);
  assert.doesNotMatch(sent[0].error_detail, /secret|a@b\.test/);
});

test("no path above left an unhandled rejection", async () => {
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(unhandled, []);
});