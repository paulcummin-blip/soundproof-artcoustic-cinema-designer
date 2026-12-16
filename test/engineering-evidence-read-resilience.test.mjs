import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { build } from "esbuild";
import React from "react";
import Renderer, { act } from "react-test-renderer";

const require = createRequire(import.meta.url);
const { outputFiles } = await build({
  stdin: { resolveDir: process.cwd(), contents: `
    export { useStage2PlacementOptimiser } from "@/components/room/bass/stage2/useStage2PlacementOptimiser";
    export { publishHydratedStage1, stage1PlacementController } from "@/components/room/bass/stage1/stage1PlacementStore";
    export { useStage1PlacementOptimiser } from "@/components/room/bass/stage1/useStage1PlacementOptimiser";
    export { stage2PlacementController, setStage2StateForTest } from "@/components/room/bass/stage2/stage2PlacementStore";
    export * from "@/components/room/bass/stage2/stage2Constants";
    export { encodeEvidence, sha256Hex, base64ToBytes } from "@/components/room/bass/stage2/stage2EvidenceCodec";
    export { resolveBassResponseDisplay } from "@/components/room/bass/previewSeatCurveAuthority";
    export { resolveBassAuthorityState } from "@/components/room/bass/bassAuthorityState";
    export { acquireEditingControl, clearEditingControl, getEditingControlState, renewEditingControl } from "@/components/state/editingControlStore";
    export { sameHydratedDesign } from "@/components/state/conditionalDesignSave";
    export { setSharedReadContext, setSharedViewVersion, setSharedSummaries, getSharedVersionRecord, confirmOwnerGrant } from "@/components/state/sharedProjectStore";
    export { engineeringEntity, readStage2Candidates, readStage2Candidate, sharedPublicationProbe } from "@/components/state/engineeringEntityAccess";
    export { readProjectRecord, readProjectVersionRecord } from "@/components/state/projectReadCache";
    export { saveCompletedPlan, completedPlanFailure } from "@/components/room/bass/optimiserPlan/completedPlanSave";
    export { syncStage1PlacementCache } from "@/components/room/bass/stage1/stage1PlacementPersistence";
    export { syncStage2PlacementCache } from "@/components/room/bass/stage2/stage2PlacementPersistence";
    export { setTargetCacheEntry, flushTargetCachePersistence, getPersistenceFailure } from "@/components/room/bass/p14TargetCache";
    export { publishCachedCompactBassContract, settleCompletedBassPersistence, reconcileBassAuthorityWithPersisted, hydrateCompletedBassAuthority, syncCachedCompactBassAuthority, retryBassAuthorityPersistence } from "@/components/room/bass/completedBassResultStore";
    export { readBassReconciliationStatus } from "@/components/room/bass/bassReconciliationStatus";
    export { publishRecommendation } from "@/components/recommendationEngine/recommendationPersistence";
    export { readProjectAnalysisCacheRecord } from "@/components/state/projectReadCache";
    export { buildCanonicalBassResult } from "@/components/room/bass/canonicalBassResult";
    export * from "@/lib/bassAuthorityVersion";` },
  alias: { "@": process.cwd() + "/src" },
  platform: "node", format: "cjs", bundle: true, write: false, logLevel: "silent", external: ["react"],
  loader: { ".js": "jsx" }, define: { "import.meta.env": "{}", "import.meta.url": JSON.stringify(import.meta.url) },
  plugins: [{ name: "evidence-transport", setup(b) {
    b.onResolve({ filter: /^@\/api\/base44Client$/ }, () => ({ path: "transport", namespace: "fixture" }));
    b.onLoad({ filter: /.*/, namespace: "fixture" }, () => ({
      contents: "export const base44 = globalThis.engineeringEvidenceTestClient;",
    }));
  } }],
});

function app(client) {
  globalThis.engineeringEvidenceTestClient = client;
  const module = { exports: {} };
  new Function("require", "module", "exports", outputFiles[0].text)(require, module, module.exports);
  return module.exports;
}

const rateLimit = (status = 429) => Object.assign(new Error("entity_list throttled"), {
  response: { status, headers: { "retry-after": "3" }, data: { error: "SHARED_ENGINEERING_PERSISTENCE_FAILED" } },
});

test("a cold Stage 2 evidence failure is neither a miss nor permission to replace the accepted row", async () => {
  let mode = "unavailable";
  const requests = [];
  let accepted, encoded;
  const fixture = app({ functions: { invoke: async (_name, request) => {
    requests.push(request.op);
    if (request.op === "filter") {
      if (mode === "list-failure") throw rateLimit(500);
      return { data: { records: mode === "missing" ? [] : [structuredClone(accepted)], selection_incomplete: false } };
    }
    if (request.op === "read_evidence") {
      if (mode === "recovered") return { data: { record: accepted, confirmation_coverage: true } };
      if (mode === "denied") throw Object.assign(new Error("Forbidden"), { status: 403 });
      throw rateLimit(mode === "wrapped-throttle" ? 500 : 429);
    }
    assert.fail("Opening a panel attempted to replace the accepted entity");
  }}});
  const scheduling = [];
  fixture.stage2PlacementController.schedule = (request) => scheduling.push(request);
  const projectId = "p", versionId = "v", expectedStage1Fingerprint = "stage1:verified";
  const finalists = [{ id: "one", familyId: "RP22_F", sources: [{ xNorm: 0.5, yNorm: 0.1 }] }];
  fixture.publishHydratedStage1(projectId, versionId, expectedStage1Fingerprint, { one_sub_result: { finalists } });
  let view;
  function Panel({ enabled }) {
    view = fixture.useStage2PlacementOptimiser({
      projectId, versionId, expectedStage1Fingerprint, enabled, requestId: enabled ? "bda-rec:fixture" : null,
      recommendationQuantities: [1, 2, 4],
      roomDims: { widthM: 4.26, lengthM: 6, heightM: 2.5 },
      rspPosition: { x: 2, y: 3, z: 1.2 }, seatingPositions: [{ id: "seat", x: 2, y: 3, z: 1.2 }],
      selectedSubModel: "SUB2-12", currentQuantity: 4, subwooferBottomHeightM: 0,
      splConfig: { selectedP14TargetBasis: "minimum", selectedP14Level: 2 },
    });
    return null;
  }
  async function mount(enabled) {
    let tree;
    await act(async () => { tree = Renderer.create(React.createElement(Panel, { enabled })); });
    return tree;
  }
  mode = "missing";
  let tree = await mount(false);
  const fingerprint = view.computedFingerprint;
  assert.ok(fingerprint);
  await act(async () => tree.unmount());
  const rawEvidence = { one: { response: [1, 2, 3] } };
  const payload = await fixture.encodeEvidence(rawEvidence);
  encoded = { encoding: "gzip+base64", payload, sha256: await fixture.sha256Hex(fixture.base64ToBytes(payload)),
    raw_bytes: Buffer.byteLength(JSON.stringify(rawEvidence)), entry_count: 1 };
  accepted = {
    id: "accepted", project_id: projectId, version_id: versionId, updated_date: "2026-12-07T10:00:00Z", current_fingerprint: fingerprint, placement_fingerprint: "placement:verified", status: "complete",
    stage2_cache_version: fixture.STAGE2_CACHE_VERSION, stage2_ranking_version: fixture.STAGE2_RANKING_VERSION,
    stage2_canonical_version: fixture.STAGE2_CANONICAL_VERSION,
    cache_op_id: "settled", cache_accepted_op_id: "settled", raw_transfers_ref: { sha256: encoded.sha256 },
  };
  const original = structuredClone(accepted);
  for (mode of ["unavailable", "wrapped-throttle", "list-failure", "denied"]) {
    // An independent throttle fixture below asks the read coordinator to
    // wait three seconds. Exercise the actual delay before the next mount.
    if (mode === "wrapped-throttle") await new Promise(resolve => setTimeout(resolve, 3050));
    tree = await mount(true);
    assert.equal(view.evidenceUnavailable, true, mode);
    assert.equal(scheduling.length, 0, mode);
    assert.deepEqual(accepted, original);
    await act(async () => tree.unmount());
  }
  assert.ok(requests.includes("read_evidence"));
  mode = "recovered";
  fixture.setSharedReadContext("account", "reverified");
  tree = await mount(true);
  for (let attempt = 0; view.status !== "complete" && attempt < 50; attempt++) {
    await act(async () => new Promise(resolve => setTimeout(resolve, 5)));
  }
  assert.equal(view.status, "complete", "verified private evidence restores on the next read");
  assert.equal(view.evidenceUnavailable, false);
  assert.equal(scheduling.length, 0);
  await act(async () => tree.unmount());
  mode = "list-failure";
  tree = await mount(true);
  assert.equal(view.status, "complete", "same-fingerprint verified evidence remains available");
  assert.equal(view.evidenceUnavailable, false);
  assert.equal(scheduling.length, 0);
  await act(async () => tree.unmount());
  fixture.setStage2StateForTest(projectId, versionId, { status: "idle", fingerprint: null, ownerRequestId: null });
  mode = "missing";
  tree = await mount(true);
  assert.equal(scheduling.length, 1, "a successful empty list can schedule");
  await act(async () => tree.unmount());
  mode = "unavailable";
  accepted = { ...original, current_fingerprint: "different", raw_transfers_ref: null };
  tree = await mount(true);
  assert.equal(scheduling.length, 2, "confirmed stale fingerprint can schedule");
  await act(async () => tree.unmount());
});

test("a Stage 1 lookup failure does not start placement work", async () => {
  const fixture = app({ functions: { invoke: async () => { throw rateLimit(); } } });
  let scheduled = 0;
  fixture.stage1PlacementController.schedule = () => { scheduled++; };
  let state;
  function Panel() {
    state = fixture.useStage1PlacementOptimiser({
      projectId: "p", versionId: "v", requestId: "bda-rec:fixture", recommendationQuantities: [1, 2, 4],
      roomDims: { widthM: 4.26, lengthM: 6, heightM: 2.5 },
      rspPosition: { x: 2, y: 3, z: 1.2 }, seatingPositions: [{ id: "s", x: 2, y: 3, z: 1.2 }],
    });
    return null;
  }
  let tree;
  await act(async () => { tree = Renderer.create(React.createElement(Panel)); });
  assert.equal(state.evidenceUnavailable, true);
  assert.equal(scheduled, 0);
  await act(async () => tree.unmount());
});

test("bass hydration retains the exact verified contract and does not label a failed read a failed write", async () => {
  let unavailable = false, writes = 0, reads = 0;
  const fixture = app({ entities: { ProjectAnalysisCache: {
    filter: async () => { reads++; if (unavailable) throw rateLimit(500); return [row]; },
    create: async () => { writes++; }, update: async () => { writes++; },
  }}});
  const fingerprint = "bass:fixture";
  const contract = {
    version: fixture.BASS_ANALYSIS_CONTRACT_VERSION, instanceAuthorityVersion: fixture.INSTANCE_AUTHORITY_VERSION,
    metricSchemaVersion: fixture.RP22_BASS_METRIC_SCHEMA_VERSION, selectedCandidateId: "candidate",
    job: { status: "complete", resultFingerprint: fingerprint, currentJobFingerprint: fingerprint,
      metricSchemaVersion: fixture.RP22_BASS_METRIC_SCHEMA_VERSION },
    selectedCandidate: { id: "candidate", achievedP18FrequencyHz: 20, perSeatP20Results: [{ seatId: "seat", variationDbRaw: 1, level: 4 }] },
    productAnalysis: { parameters: { p18: { value: 20 }, p19: { status: "complete", value: 1, level: 4 }, p20: { status: "complete", value: 1, level: 4 } } },
    provenance: { realSeatCount: 1, primarySeatIds: ["seat"] },
    graphPayload: { postEqRspCurve: [{ frequency: 20, spl: 100 }], referenceEq: [{ frequency: 20, spl: 100 }], canonicalTargetCurve: [{ frequency: 20, spl: 100 }], correctionCurve: [] },
    assessmentEnvelope: { achievedP18FrequencyHz: 20, assessmentStartHz: 20, assessmentEndHz: 120, p19TargetIdentity: "house-curve-target" },
    metricPublication: { canonicalMetricPublicationValid: true },
  };
  contract.bassResult = fixture.buildCanonicalBassResult(contract);
  const row = { id: "cache", status: "complete", current_fingerprint: fingerprint,
    completed_cache_version: fixture.COMPLETED_BASS_CACHE_VERSION, instance_authority_version: fixture.INSTANCE_AUTHORITY_VERSION,
    metric_schema_version: fixture.RP22_BASS_METRIC_SCHEMA_VERSION, completed_by_fingerprint: { [fingerprint]: contract } };
  const first = await fixture.hydrateCompletedBassAuthority("p", "v");
  assert.equal(first.authoritative, true);
  assert.equal(fixture.publishCachedCompactBassContract("p", "v", first.contract, fingerprint), true);
  await fixture.settleCompletedBassPersistence("p", "v");
  assert.equal(reads, 1, "passive completed-bass restore makes no save preflight");
  assert.equal(writes, 0);
  unavailable = true;
  const held = await fixture.hydrateCompletedBassAuthority("p", "v", { force: true });
  assert.equal(held.contract, first.contract);
  await fixture.syncCachedCompactBassAuthority("p", "v", first.contract);
  const observation = fixture.readBassReconciliationStatus("p", "v");
  assert.equal(observation.readStatus, "unavailable");
  assert.notEqual(observation.writeSucceeded, false);
  const retry = await fixture.retryBassAuthorityPersistence("p", "v");
  assert.equal(retry.persisted, false);
  assert.notEqual(fixture.readBassReconciliationStatus("p", "v").writeSucceeded, false);
  assert.equal(fixture.resolveBassAuthorityState({ completedBassAuthority: held, durableWrite: observation }).code, "read_unavailable");
  assert.equal(fixture.setTargetCacheEntry("p", "v", "design-a", "minimum-L2", contract, { persist: false }), true);
  const beforePassiveBank = reads;
  await fixture.flushTargetCachePersistence("p", "v");
  assert.equal(reads, beforePassiveBank);
  assert.equal(fixture.setTargetCacheEntry("p", "v", "design-a", "minimum-L2", contract, { immediate: true }), true);
  await fixture.flushTargetCachePersistence("p", "v");
  assert.equal(fixture.getPersistenceFailure("p", "v").outcome, "verification_unavailable");
  assert.equal(writes, 0);
  unavailable = false;
  assert.equal((await fixture.readProjectAnalysisCacheRecord("p", "v")).id, "cache", "the failed lookup does not poison the next read");
  await fixture.syncCachedCompactBassAuthority("p", "v", first.contract);
  assert.equal(writes, 0, "the exact verified existing contract requires no write");
});

test("calculated graph mode hides the room-preview legend while retaining the room view", () => {
  const { resolveBassResponseDisplay } = app({});
  assert.deepEqual(resolveBassResponseDisplay({
    calculatedAvailable: true, curveDisplayMode: "calculated", roomPreviewActive: true,
  }), { effectiveCurveMode: "calculated", showPreviewLegend: false });
  assert.deepEqual(resolveBassResponseDisplay({
    calculatedAvailable: false, curveDisplayMode: "calculated", roomPreviewActive: true,
  }), { effectiveCurveMode: "room", showPreviewLegend: true });
});


test("parallel private readers join one operation and a changed account starts a new request", async () => {
  const calls = [];
  const fixture = app({ functions: { invoke: (_name, request) => new Promise(resolve => calls.push({ request, resolve })) } });
  fixture.setSharedReadContext("account-a", "open-1");
  const one = fixture.readStage2Candidates("project", "version", ["id"]);
  const two = fixture.readStage2Candidates("project", "version", ["id"]);
  assert.equal(one, two);
  const privateOne = fixture.readStage2Candidate("project", "version", "candidate", "revision");
  const privateTwo = fixture.readStage2Candidate("project", "version", "candidate", "revision");
  assert.equal(privateOne, privateTwo);
  assert.equal(calls.length, 2);
  const staleReads = Promise.allSettled([one, privateOne]);
  fixture.setSharedReadContext("account-b", "open-1");
  const otherAccount = fixture.readStage2Candidate("project", "version", "candidate", "revision");
  const otherVersion = fixture.readStage2Candidate("project", "version-2", "candidate", "revision");
  assert.equal(calls.length, 4);
  calls.forEach(({ resolve }, index) => resolve({ data: index }));
  assert.deepEqual((await staleReads).map(result => result.status), ["rejected", "rejected"]);
  assert.deepEqual(await Promise.all([otherAccount, otherVersion]), [2, 3]);
});

test("passive shared readers reuse one snapshot while before-edit and new opens read fresh", async () => {
  const projectId = "shared-project";
  let reads = 0;
  const fixture = app({ functions: { invoke: async (_name, payload) => {
    reads++;
    const id = payload.version_id || "version";
    return { data: {
      project: { id: projectId, active_version_id: "version" },
      version: { id, project_id: projectId, design_state: { saved: true } },
    } };
  }}});
  fixture.setSharedReadContext("account-a", "open-1");
  fixture.setSharedSummaries([{ id: projectId, active_version_id: "version", versions: [{ id: "version-2" }] }]);
  const [first, passive] = await Promise.all([fixture.readProjectRecord(projectId), fixture.readProjectRecord(projectId)]);
  assert.equal(first, passive);
  assert.equal((await fixture.readProjectVersionRecord("version")).id, "version");
  assert.equal(fixture.getSharedVersionRecord("version-2"), null);
  await fixture.readProjectRecord(projectId);
  assert.equal(reads, 1);
  await fixture.readProjectRecord(projectId, { forceSharedRefresh: true });
  assert.equal(reads, 2);
  fixture.setSharedReadContext("account-a", "open-2");
  await fixture.readProjectRecord(projectId);
  assert.equal(reads, 3);
  fixture.setSharedViewVersion(projectId, "version-2");
  assert.equal((await fixture.readProjectRecord(projectId)).active_version_id, "version-2");
  assert.equal(fixture.getSharedVersionRecord("version"), null);
  fixture.setSharedReadContext("account-b", "open-2");
  assert.equal(fixture.getSharedVersionRecord("version-2"), null);
  await fixture.readProjectRecord(projectId);
  assert.equal(reads, 5);
});

test("placement prerequisite failure cannot mutate; admission and uncertainty get different receipts", async () => {
  let writes = 0, mode = "read-failed";
  const transport = async (_name, request) => {
    if (request.op === "filter") {
      if (mode === "read-failed") throw rateLimit();
      return { data: { records: [] } };
    }
    writes++;
    if (mode === "blocked") throw Object.assign(new Error("expired"), { status: 403 });
    if (mode === "uncertain") throw new Error("connection lost");
    return { data: { record: { id: "saved" }, editing_settled: true } };
  };
  const fixture = app({ functions: { invoke: transport } });
  for (const save of [fixture.syncStage1PlacementCache, fixture.syncStage2PlacementCache]) {
    const start = writes;
    mode = "read-failed";
    await assert.rejects(save("p", "v", "fp", { one_sub_result: {} }), { persistenceOutcome: "verification_unavailable" });
    assert.equal(writes, start);
    mode = "blocked";
    await assert.rejects(save("p", "v", "fp", { one_sub_result: {} }), { persistenceOutcome: "admission_denied" });
    mode = "uncertain";
    await assert.rejects(save("p", "v", "fp", { one_sub_result: {} }), { persistenceOutcome: "outcome_unverified" });
    mode = "authorised";
    assert.ok(await save("p", "v", "fp", { one_sub_result: {} }));
    assert.equal(writes, start + 3);
  }
});

test("ADI preserves the exact run across failed preflight, unknown write outcome and retry", async () => {
  const fixture = app({});
  const plan = { projectId: "p", versionId: "v", designFingerprint: "fp", run: { runId: "r" } };
  let stored, reads = 0, writes = 0, unavailable = true, failReadback = false;
  const save = () => fixture.saveCompletedPlan({
    projectId: "p", versionId: "v", plan, current: () => true,
    readVersion: async () => {
      reads++;
      if (unavailable || (failReadback && reads === 3)) throw rateLimit();
      return { id: "v", project_id: "p", design_state: { optimiser_plan: stored } };
    },
    writePlan: async next => { writes++; stored = structuredClone(next); throw new Error("acknowledgement lost"); },
  });
  await assert.rejects(save(), { persistenceOutcome: "verification_unavailable" });
  assert.equal(writes, 0);
  unavailable = false;
  failReadback = true;
  await assert.rejects(save(), { persistenceOutcome: "outcome_unverified" });
  assert.equal(writes, 1);
  const recovered = await save();
  assert.equal(recovered.reused, true);
  assert.deepEqual(stored, plan);
  assert.equal(writes, 1);
});


test("publication preflight, blocked admission, uncertain acknowledgement and confirmed failure are distinct", () => {
  const fixture = app({});
  const bassFingerprint = "bass:verified";
  const engineeringFingerprint = "engineering:verified";
  const inputs = {
    projectId: "p", versionId: "v", engineeringFingerprint,
    publicationBassFingerprint: bassFingerprint,
    completedBassAuthority: {
      authorityStatus: "AUTHORITATIVE", currentFingerprint: bassFingerprint,
      contract: { job: { resultFingerprint: bassFingerprint } },
    },
  };
  for (const verificationStage of ["bass_mismatch", "bass_incomplete", "engineering_read", "bass_read"]) {
    const state = fixture.resolveBassAuthorityState({
      ...inputs, publicationAttempt: { status: "failed", fingerprint: engineeringFingerprint,
        failureKind: "verification_unavailable", verificationStage },
    });
    const update = ["bass_mismatch", "bass_incomplete"].includes(verificationStage);
    assert.equal(state.actionLabel, update ? "Update results" : "Try again");
    assert.equal(!!state.retryAssessment, update);
    assert.equal(!!state.retryPublicationOnly, !update);
    assert.equal(state.quietVerification, true);
    assert.notEqual(state.code, "current");
  }
  assert.equal(fixture.resolveBassAuthorityState({
    ...inputs, durable: { readState: "failed" }, publicationAttempt: { status: "queued", fingerprint: engineeringFingerprint },
  }).label, "Checking bass results…");
  for (const [failureKind, publicationRequestSent, label] of [
    ["verification_unavailable", false, "We couldn’t confirm these bass results."],
    ["admission_denied", false, "Engineering publication blocked"],
    ["outcome_unverified", true, "Engineering publication unverified"],
    ["persistence_failed", true, "Engineering publication failed"],
  ]) {
    assert.equal(fixture.resolveBassAuthorityState({
      ...inputs,
      publicationAttempt: { status: "failed", fingerprint: engineeringFingerprint, failureKind, publicationRequestSent },
    }).label, label);
  }
  assert.equal(fixture.resolveBassAuthorityState({
    ...inputs, durable: { readState: "failed" }, preflightReady: true,
  }).label, "We couldn’t confirm these bass results.");
});


test("acquisition and an unchanged fresh read share in-flight and settled evidence", async () => {
  const projectId = "6b12c45c7f5ab82cda166a8b";
  let revision = "r1", authorised = true, saved = true, privateCalls = 0;
  let complete;
  const fixture = app({ functions: { invoke: async (name, request) => {
    if (name === "projectSharePilot") {
      if (request.action === "holder") return { data: { editing_enabled: true } };
      if (request.action === "acquire") return { data: { acquired: true, fence: 12, expiresAt: Date.now() + 60000 } };
      if (request.action === "read_shared") {
        if (!authorised) throw Object.assign(new Error("Grant revoked"), { status: 403 });
        return { data: { project: { id: projectId, active_version_id: "v", account_id: "dealer" },
          version: { id: "v", project_id: projectId, account_id: "dealer", updated_date: revision, design_state: { saved } } } };
      }
    }
    assert.equal(request.op, "read_evidence");
    assert.equal(request.editing_session, undefined);
    assert.equal(request.editing_fence, undefined);
    privateCalls++;
    return new Promise(resolve => { complete = resolve; });
  } } });
  try {
    fixture.setSharedReadContext("Paul@account", "open");
    fixture.setSharedSummaries([{ id: projectId, active_version_id: "v" }]);
    const snapshot = await fixture.readProjectRecord(projectId);
    const priorVersion = await fixture.readProjectVersionRecord("v");
    const read = revision => fixture.readStage2Candidate(projectId, "v", "accepted-row", revision, "canonical");
    const inFlight = read("r1");
    const result = await fixture.acquireEditingControl(projectId, { beforeEditing: async () => {
      const fresh = await fixture.readProjectRecord(projectId, { forceSharedRefresh: true });
      assert.equal(fixture.sameHydratedDesign({ project: snapshot, version: priorVersion },
        { project: fresh, version: await fixture.readProjectVersionRecord("v") }), true);
    } });
    assert.equal(result.acquired, true);
    assert.equal(read("r1"), inFlight);
    complete({ data: { verified: "r1" } });
    assert.deepEqual(await inFlight, { verified: "r1" });
    assert.equal(read("r1"), inFlight, "the exact verified revision remains usable after editing acquisition");
    assert.equal(privateCalls, 1);

    revision = "r2";
    saved = false;
    const changed = await fixture.readProjectRecord(projectId, { forceSharedRefresh: true });
    assert.equal(fixture.sameHydratedDesign({ project: snapshot, version: priorVersion },
      { project: changed, version: await fixture.readProjectVersionRecord("v") }), false);
    const next = read("r2");
    assert.equal(privateCalls, 2);
    complete({ data: { verified: "r2" } });
    await next;
    authorised = false;
    await assert.rejects(fixture.readProjectRecord(projectId, { forceSharedRefresh: true }), /Grant revoked/);
    await assert.rejects(read("r2"), { status: 403 });
    assert.equal(privateCalls, 2, "the previous verified record is unavailable after revocation");
  } finally {
    fixture.clearEditingControl();
  }
});

test("an optional placement read waits through a priority renewal recovery", async () => {
  let renewals = 0;
  const operations = [];
  const fixture = app({ functions: { invoke: async (_name, request) => {
    const action = request.action || request.op;
    operations.push(action);
    if (action === "holder") return { data: { editing_enabled: true } };
    if (action === "acquire") return { data: { acquired: true, fence: 6, expiresAt: Date.now() + 60000 } };
    if (action === "renew") {
      if (++renewals === 1) throw rateLimit(503);
      return { data: { renewed: true, fence: request.fence, session: request.session, expiresAt: Date.now() + 60000 } };
    }
    return { data: { records: [] } };
  } } });
  try {
    fixture.setSharedReadContext("acct", "open");
    await fixture.acquireEditingControl("project");
    assert.equal((await fixture.renewEditingControl("project")).verifying, true);
    const pending = fixture.readStage2Candidates("project", "v", ["id"]);
    assert.deepEqual(operations, ["holder", "acquire", "renew"]);
    await pending;
    assert.deepEqual(operations, ["holder", "acquire", "renew", "renew", "filter"]);
    assert.equal(fixture.getEditingControlState().fence, 6);
  } finally {
    fixture.clearEditingControl();
  }
});

test("a rapid prepared A → B → A never persists a superseded target or drops the returning contract", async () => {
  const writes = [];
  const fixture = app({ entities: {
    Project: { filter: async () => [{id:"p", account_id:"a"}], get: async () => ({id:"p", account_id:"a"}) },
    ProjectAnalysisCache: {
      filter: async () => [structuredClone(row)],
      update: async (id, update) => { writes.push(update.current_fingerprint); return Object.assign(row,update); },
    }
  }});
  const fingerprint = "bass:fixture";
  const contract = {
    version: fixture.BASS_ANALYSIS_CONTRACT_VERSION, instanceAuthorityVersion: fixture.INSTANCE_AUTHORITY_VERSION,
    metricSchemaVersion: fixture.RP22_BASS_METRIC_SCHEMA_VERSION, selectedCandidateId: "candidate",
    job: { status: "complete", resultFingerprint: fingerprint, currentJobFingerprint: fingerprint,
      metricSchemaVersion: fixture.RP22_BASS_METRIC_SCHEMA_VERSION },
    selectedCandidate: { id: "candidate", achievedP18FrequencyHz: 20, perSeatP20Results: [{ seatId: "seat", variationDbRaw: 1, level: 4 }] },
    productAnalysis: { parameters: { p18: { value: 20 }, p19: { status: "complete", value: 1, level: 4 }, p20: { status: "complete", value: 1, level: 4 } } },
    provenance: { realSeatCount: 1, primarySeatIds: ["seat"] },
    graphPayload: { postEqRspCurve: [{ frequency: 20, spl: 100 }], referenceEq: [{ frequency: 20, spl: 100 }], canonicalTargetCurve: [{ frequency: 20, spl: 100 }], correctionCurve: [] },
    assessmentEnvelope: { achievedP18FrequencyHz: 20, assessmentStartHz: 20, assessmentEndHz: 120, p19TargetIdentity: "house-curve-target" },
    metricPublication: { canonicalMetricPublicationValid: true },
  };
  contract.bassResult = fixture.buildCanonicalBassResult(contract);
  const row = { id: "cache", status: "complete", current_fingerprint: fingerprint,
    completed_cache_version: fixture.COMPLETED_BASS_CACHE_VERSION, instance_authority_version: fixture.INSTANCE_AUTHORITY_VERSION,
    metric_schema_version: fixture.RP22_BASS_METRIC_SCHEMA_VERSION, completed_by_fingerprint: { [fingerprint]: contract } };
  Object.assign(row, {project_id:"p", version_id:"v", account_id:"a"});
  const first = await fixture.hydrateCompletedBassAuthority("p","v");
  const other = structuredClone(first.contract);
  other.job.resultFingerprint = other.job.currentJobFingerprint = "bass:other";
  other.bassResult = fixture.buildCanonicalBassResult(other);
  const switchTo = c => assert.equal(fixture.publishCachedCompactBassContract("p","v",c,c.job.resultFingerprint,null,{persist:true}),true);
  switchTo(other);
  await new Promise(resolve => setImmediate(resolve)); // B is in the coalescing window
  assert.equal(fixture.readBassReconciliationStatus("p","v").writePendingFingerprint, "bass:other");
  switchTo(first.contract);
  assert.notEqual(await fixture.settleCompletedBassPersistence("p","v"),false);
  assert.equal(row.current_fingerprint, fingerprint);
  assert.equal(writes.includes("bass:other"),false);
  assert.deepEqual(row.completed_by_fingerprint[fingerprint].graphPayload, first.contract.graphPayload);
  switchTo(other);
  assert.equal(await fixture.settleCompletedBassPersistence("p","v"),true);
  assert.equal(row.current_fingerprint, "bass:other");
  assert.equal(writes.filter(x=>x==="bass:other").length,1);
});

test("HEALTH-17 a prior acknowledgement cannot overrule a stale or unavailable verification", () => {
  const fixture = app({});
  const inputs = {
    projectId: "p", versionId: "v", engineeringFingerprint: "eng", publicationBassFingerprint: "bass",
    completedBassAuthority: { authorityStatus: "AUTHORITATIVE", currentFingerprint: "bass",
      contract: { job: { resultFingerprint: "bass" } } },
    publicationAttempt: { status: "acknowledged", fingerprint: "eng" },
  };
  for (const durable of [{ status: "stale", readState: "success" }, { status: "read_failed", readState: "failed" }]) {
    assert.notEqual(fixture.resolveBassAuthorityState({ ...inputs, durable }).code, "current");
  }
});

test("HEALTH-17 two passive cache readers share one bounded read recovery", async () => {
  let reads = 0;
  const fixture = app({ entities: { ProjectAnalysisCache: { filter: async () => {
    if (++reads === 1) throw Object.assign(new Error("unavailable"), { response: { status: 503 } });
    return [{ id: "row", project_id: "p", version_id: "v" }];
  } } } });
  const values = await Promise.all([fixture.readProjectAnalysisCacheRecord("p", "v"), fixture.readProjectAnalysisCacheRecord("p", "v")]);
  assert.equal(reads, 2);
  assert.deepEqual(values.map(row => row.id), ["row", "row"]);
});

test("shared missing snapshot stops after one projected check and never continues after release", async () => {
  const queries = [];
  const fixture = app({functions:{invoke:async (_name,request)=>{
    if (request.action === 'acquire') return {data:{acquired:true,fence:7,expiresAt:Date.now()+60000}};
    queries.push(request);
    return {data:{records:[]}};
  }}});
  fixture.setSharedReadContext("tester","open");
  fixture.setSharedSummaries([{id:"project",active_version_id:"v"}]);
  const publish = () => fixture.publishRecommendation("project","v",{value:1},"cal:v1:abc");
  try {
    await fixture.acquireEditingControl("project",{controlledEntry:true});
    assert.equal(await publish(),false);
    assert.equal(queries.length,1);
    assert.equal(queries[0].op,'filter');
    assert.ok(queries[0].fields.includes('completed_by_fingerprint'));
    assert.ok(!queries[0].fields.includes('target_cache'));
  } finally { fixture.clearEditingControl(); }
  assert.equal(await publish(),false);
  assert.equal(queries.length,1);
});
test('HEALTH-18 one interrupted publication probe or private read recovers only for the same editor', async () => {
  for (const scenario of ['probe', 'evidence', 'denied', 'released', 'repeat', 'long-delay', 'changed-user']) {
    const calls = [];
    const fixture = app({functions:{invoke:async (_name, request)=>{
      if (request.action === 'acquire') return {data:{acquired:true,fence:7,expiresAt:Date.now()+60000}};
      calls.push(request);
      if (calls.length === 1 || scenario === 'repeat') {
        if (scenario === 'released') setTimeout(()=>fixture.clearEditingControl(), 50);
        if (scenario === 'changed-user') setTimeout(()=>fixture.setSharedReadContext('different','open'), 50);
        throw {response:{status:scenario === 'denied' ? 403 : scenario === 'probe' ? 500 : 503,
          data:scenario === 'long-delay' ? {retry_after:90} : {}}};
      }
      return {data:{records:[{id:'matched'}]}};
    }}});
    fixture.setSharedReadContext('tester','open');
    fixture.setSharedSummaries([{id:'project',active_version_id:'v'}]);
    try {
      await fixture.acquireEditingControl('project',{controlledEntry:true});
      const read = () => scenario === 'evidence'
        ? fixture.readStage2Candidate('project','v','row','r1','canonical')
        : fixture.sharedPublicationProbe('project','v',fixture.getEditingControlState());
      const results = await Promise.allSettled([read(),read()]);
      const recovers = ['probe','evidence'].includes(scenario);
      assert.equal(calls.length,recovers || scenario === 'repeat' ? 2 : 1,scenario);
      assert.ok(results.every(r=>r.status===(recovers?'fulfilled':'rejected')),scenario);
      assert.ok(calls.every(req=>req.op === 'read_evidence' || (req.op === 'filter' && req.publication_probe)),scenario);
      if (calls.length===2) assert.deepEqual(calls[1],calls[0]);
    } finally { fixture.clearEditingControl(); }
  }
});

test("HEALTH-18 an opening limit is retried once, with no late request on departure or denial", async () => {
  for (const scenario of ["recover","leave","deny","again"]) {
    const abort = new AbortController();
    const calls = [];
    const fixture = app({functions:{invoke:async(_name,req)=>{
      calls.push(req.action);
      if (scenario === "deny") throw {response:{status:403}};
      if (scenario === "leave") setTimeout(()=>abort.abort(),30);
      if (calls.length===1 || scenario==="again") throw {response:{status:503,data:{
        rate_limited:true,rate_limit_scope:"project_share_reads",retry_after:scenario==="leave"?23:1,
      }}};
      return {data:{active:true,controlled_entry:true}};
    }}});
    fixture.setSharedReadContext('tester','open');
    const start=Date.now();
    const check=fixture.confirmOwnerGrant('p',{requireAnswer:true, registeredOwner:true,signal:abort.signal});
    if (scenario==="recover") assert.equal(await check,"controlled");
    else await assert.rejects(check);
    if (scenario==="leave"||scenario==="deny") {
      assert.deepEqual(calls,["designer_status"]);
      assert.ok(Date.now()-start<900);
    } else {
      assert.deepEqual(calls,["designer_status","designer_status"]);
      assert.ok(Date.now()-start>=995);
    }
  }
});

test("a scoped engineering read shares a single retry after an upstream limit", async () => {
  let reads=0;
  const fixture=app({functions:{invoke:async ()=>{
    if (++reads===1) throw {response:{status:503,data:{rate_limited:true,rate_limit_scope:'project_share_reads',retry_after:1}}};
    return {data:{records:[]}};
  }}});
  fixture.setSharedReadContext('tester','open');
  const read=()=>fixture.readStage2Candidates('project','v',['id']);
  const start=Date.now();
  await Promise.all([read(),read(),read()]);
  assert.equal(reads,2);
  assert.ok(Date.now()-start>=990);
});

test('a delayed cache writer created during shared editing cannot send after release',async()=>{
  const calls=[];
  const fixture=app({functions:{invoke:async(_fn,req)=>{
    calls.push(req.action||req.op);
    return {data:{acquired:true,fence:1,expiresAt:Date.now()+30000}};
  }}});
  fixture.setSharedReadContext('tester','open');
  fixture.setSharedSummaries([{id:'project',active_version_id:'v'}]);
  await fixture.acquireEditingControl('project',{controlledEntry:true});
  const api=fixture.engineeringEntity('ProjectAnalysisCache','project','v');
  fixture.clearEditingControl();
  await assert.rejects(api.update('row',{current_fingerprint:'old'}),{name:'AbortError'});
  assert.deepEqual(calls,['acquire']);
});
