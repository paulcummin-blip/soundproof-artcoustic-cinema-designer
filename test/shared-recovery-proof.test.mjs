/**
 * shared-recovery-proof.test.mjs
 * -------------------------------
 * Focused tests for the SHARED-recovery verification gap fix in the
 * landed-plan recovery (bd5b408dbc10db7136a7ebdea2ff145e14ec2845).
 *
 * Gap fixed: the recovery previously passed conflictingPending: !!bucket.inFlight
 * and took shared fields from bucket.lastSavedSharedSig — both browser-local,
 * neither able to prove server admission settlement or stored shared input
 * identity after the observed pending-cache collision. For SHARED recovery,
 * proof now comes from existing authorised APIs (the `holder` action for
 * grant/fence + settlement, and a fresh Project read for shared fields); if
 * any proof is absent or unresolved, the blocked result is retained.
 *
 * The wired call site is covered through the pure-over-injected-readers
 * helper `assembleSharedRecoveryProof` plus the `sharedProof` gate in
 * `resolveLandedPlanRecovery`. Owned recovery is unchanged.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveLandedPlanRecovery } from '../src/components/room/bass/optimiserPlan/resolveLandedPlanRecovery.js';
import { assembleSharedRecoveryProof, createSharedRecoveryProjectReader, SHARED_RECOVERY_READ_OPTIONS } from '../src/components/room/bass/optimiserPlan/assembleSharedRecoveryProof.js';
import { hydratedEngineeringProjection } from '../src/components/room/bass/optimiserPlan/hydratedEngineeringProjection.js';
import { checkPlanDesignCompatibility } from '../src/components/room/bass/optimiserPlan/planDesignCompatibility.js';
import { OPTIMISER_FAILURE_STATUS } from '../src/components/room/bass/optimiserPlan/optimiserPlanConstants.js';

// Minimal completed-plan fixture: a plan_save_blocked record whose exact run
// also landed in the stored version (sameCompletedPlan is true when a and b
// share runId + stable equality).
function completedPlan(runId = "run-1") {
  return {
    run: { runId, startedAt: "2026-12-08T10:00:00.000Z" },
    completion: { complete: true },
    failure: { status: OPTIMISER_FAILURE_STATUS.PLAN_SAVE_BLOCKED },
    terminalTrace: { planSave: "requested" },
  };
}

const FENCE = 7;
const SESSION = "s-1";
const NOW = 1_700_000_000_000;
const LIVE_IDENTITY = "live-identity-A";

function holderOk(fence = FENCE, expiresAt = NOW + 60000) {
  return {
    active: true,
    editing_enabled: true,
    holder: { actor: "a", fence, expiresAt, label: "the dealer" },
    pending: null,
  };
}

// ---------------------------------------------------------------------------
// assembleSharedRecoveryProof — server-authorised proof assembly
// ---------------------------------------------------------------------------

test("idle browser plus server pending: holder.pending non-null fails closed", async () => {
  // Browser is idle (no inFlight concept here), but the server reports a
  // pending admitted write. The old code passed conflictingPending: !!bucket.inFlight
  // (false) and could recover; the new proof fails closed.
  const proof = await assembleSharedRecoveryProof({
    localFence: FENCE, localSession: SESSION, now: NOW,
    readHolder: async () => ({ ...holderOk(), pending: { id: "save-9", actor: "a" } }),
    readProject: async () => ({ roomDims: "{}", room_width: 4, room_length: 6, room_height: 2.4, screen_wall: "front" }),
  });
  assert.equal(proof.established, false);
  assert.equal(proof.reason, "server_pending_admitted_write");
  assert.equal(proof.editingAuthorised, false);
  assert.equal(proof.conflictingPending, true);
  assert.equal(proof.sharedFields, null);
});

test("stale local shared fields: fresh server fields that DO match live establish proof (preserve exact landed write)", async () => {
  // The browser-local lastSavedSharedSig is stale, but the fresh authoritative
  // Project read shows the stored shared fields. When proof actually exists,
  // the independently verified exact landed write is preserved.
  const proof = await assembleSharedRecoveryProof({
    localFence: FENCE, localSession: SESSION, now: NOW,
    readHolder: async () => holderOk(),
    readProject: async () => ({ roomDims: '{"widthM":4,"lengthM":6,"heightM":2.4}', room_width: 4, room_length: 6, room_height: 2.4, screen_wall: "front" }),
  });
  assert.equal(proof.established, true);
  assert.equal(proof.reason, "established");
  assert.equal(proof.editingAuthorised, true);
  assert.equal(proof.conflictingPending, false);
  assert.deepEqual(proof.sharedFields, {
    roomDims: '{"widthM":4,"lengthM":6,"heightM":2.4}',
    room_width: 4, room_length: 6, room_height: 2.4, screen_wall: "front",
  });
});

test("holder read unavailable (network/503) fails closed", async () => {
  const proof = await assembleSharedRecoveryProof({
    localFence: FENCE, localSession: SESSION, now: NOW,
    readHolder: async () => { throw new Error("503"); },
    readProject: async () => ({ room_width: 4 }),
  });
  assert.equal(proof.established, false);
  assert.equal(proof.reason, "holder_read_unavailable");
});

test("holder returns null/empty fails closed", async () => {
  const proof = await assembleSharedRecoveryProof({
    localFence: FENCE, localSession: SESSION, now: NOW,
    readHolder: async () => null,
    readProject: async () => ({ room_width: 4 }),
  });
  assert.equal(proof.established, false);
  assert.equal(proof.reason, "holder_read_unavailable");
});

test("holder fence mismatch (another session holds) fails closed", async () => {
  const proof = await assembleSharedRecoveryProof({
    localFence: FENCE, localSession: SESSION, now: NOW,
    readHolder: async () => holderOk(99),
    readProject: async () => ({ room_width: 4 }),
  });
  assert.equal(proof.established, false);
  assert.equal(proof.reason, "holder_fence_mismatch");
});

test("holder lease expired fails closed", async () => {
  const proof = await assembleSharedRecoveryProof({
    localFence: FENCE, localSession: SESSION, now: NOW,
    readHolder: async () => holderOk(FENCE, NOW - 1000),
    readProject: async () => ({ room_width: 4 }),
  });
  assert.equal(proof.established, false);
  assert.equal(proof.reason, "holder_expired");
});

test("fresh project read unavailable fails closed", async () => {
  const proof = await assembleSharedRecoveryProof({
    localFence: FENCE, localSession: SESSION, now: NOW,
    readHolder: async () => holderOk(),
    readProject: async () => { throw new Error("network"); },
  });
  assert.equal(proof.established, false);
  assert.equal(proof.reason, "project_read_unavailable");
});

test("no local editing session fails closed", async () => {
  const proof = await assembleSharedRecoveryProof({
    localFence: null, localSession: null, now: NOW,
    readHolder: async () => holderOk(),
    readProject: async () => ({ room_width: 4 }),
  });
  assert.equal(proof.established, false);
  assert.equal(proof.reason, "no_local_editing_session");
});

test("readers not provided fails closed", async () => {
  const proof = await assembleSharedRecoveryProof({ localFence: FENCE, localSession: SESSION });
  assert.equal(proof.established, false);
  assert.equal(proof.reason, "readers_not_provided");
});

test("grant not active fails closed", async () => {
  const proof = await assembleSharedRecoveryProof({
    localFence: FENCE, localSession: SESSION, now: NOW,
    readHolder: async () => ({ ...holderOk(), active: false }),
    readProject: async () => ({ room_width: 4 }),
  });
  assert.equal(proof.established, false);
  assert.equal(proof.reason, "grant_not_active");
});

test("editing not enabled fails closed", async () => {
  const proof = await assembleSharedRecoveryProof({
    localFence: FENCE, localSession: SESSION, now: NOW,
    readHolder: async () => ({ ...holderOk(), editing_enabled: false }),
    readProject: async () => ({ room_width: 4 }),
  });
  assert.equal(proof.established, false);
  assert.equal(proof.reason, "editing_not_enabled");
});

test("pending field absent (undefined) fails closed", async () => {
  // The `pending` field must be present and exactly null. An older/incomplete
  // holder response that omits pending is not accepted as settled.
  const proof = await assembleSharedRecoveryProof({
    localFence: FENCE, localSession: SESSION, now: NOW,
    readHolder: async () => {
      const { pending, ...rest } = holderOk();
      return rest; // pending field absent
    },
    readProject: async () => ({ room_width: 4 }),
  });
  assert.equal(proof.established, false);
  assert.equal(proof.reason, "server_pending_admitted_write");
});

// ---------------------------------------------------------------------------
// resolveLandedPlanRecovery — sharedProof gate (wired call site behavior)
// ---------------------------------------------------------------------------

function okCompat() { return { ok: true, reason: null }; }
function badCompat() { return { ok: false, reason: "The saved design does not yet contain the engineering inputs this ADI result was calculated for. The result has been retained." }; }

test("shared required but not established fails closed before compatibility", () => {
  // The wired call site passes sharedProof.established=false when the server
  // proof is absent/unresolved. The pure function fails closed with a distinct
  // reason, never reaching the (null-stored) compatibility guard.
  const r = resolveLandedPlanRecovery({
    currentPlan: completedPlan(), storedPlan: completedPlan(),
    compatibility: { ok: false, reason: "stored null" },
    editingAuthorised: true, conflictingPending: false,
    sharedProof: { required: true, established: false },
  });
  assert.equal(r.recover, false);
  assert.equal(r.reason, "shared_proof_unavailable");
});

test("shared established + matching identity acknowledges (preserve exact landed write)", () => {
  const r = resolveLandedPlanRecovery({
    currentPlan: completedPlan(), storedPlan: completedPlan(),
    compatibility: okCompat(),
    editingAuthorised: true, conflictingPending: false,
    sharedProof: { required: true, established: true },
    at: "2026-12-08T10:15:00.000Z",
  });
  assert.equal(r.recover, true);
  assert.equal(r.reason, "landed_plan_acknowledged");
  assert.equal(r.acknowledgedPlan.failure, null);
  assert.equal(r.acknowledgedPlan.terminalTrace.planSave, "acknowledged");
  assert.ok(r.acknowledgedPlan.saveRecovery.verifiedBy.includes("sharedServerProof"),
    "verifiedBy must record the server-authorised proof for shared recovery");
});

test("shared established but engineering identity mismatch retains blocked", () => {
  // Stale local shared fields scenario where the fresh server shared fields do
  // NOT match the live identity: proof is established, but compatibility fails.
  const r = resolveLandedPlanRecovery({
    currentPlan: completedPlan(), storedPlan: completedPlan(),
    compatibility: badCompat(),
    editingAuthorised: true, conflictingPending: false,
    sharedProof: { required: true, established: true },
  });
  assert.equal(r.recover, false);
  assert.equal(r.reason, badCompat().reason);
});

test("shared established but a newer/different run is never overwritten", () => {
  const stored = completedPlan("run-newer");
  const current = completedPlan("run-1");
  const r = resolveLandedPlanRecovery({
    currentPlan: current, storedPlan: stored,
    compatibility: okCompat(),
    editingAuthorised: true, conflictingPending: false,
    sharedProof: { required: true, established: true },
  });
  assert.equal(r.recover, false);
  assert.equal(r.reason, "stored_plan_is_not_the_completed_run");
});

test("owned recovery (no sharedProof) is unchanged and still recovers", () => {
  // Owned path passes no sharedProof — the gate is skipped, browser-local proof
  // drives the decision exactly as before.
  const r = resolveLandedPlanRecovery({
    currentPlan: completedPlan(), storedPlan: completedPlan(),
    compatibility: okCompat(),
    editingAuthorised: true, conflictingPending: false,
    at: "2026-12-08T10:15:00.000Z",
  });
  assert.equal(r.recover, true);
  assert.equal(r.reason, "landed_plan_acknowledged");
  assert.ok(!r.acknowledgedPlan.saveRecovery.verifiedBy.includes("sharedServerProof"),
    "owned recovery must not claim server-authorised proof");
});

test("owned recovery still rejects a conflicting browser-local pending write", () => {
  const r = resolveLandedPlanRecovery({
    currentPlan: completedPlan(), storedPlan: completedPlan(),
    compatibility: okCompat(),
    editingAuthorised: true, conflictingPending: true,
  });
  assert.equal(r.recover, false);
  assert.equal(r.reason, "conflicting_pending_write");
});

// ---------------------------------------------------------------------------
// Wired regression: the shared Project read must use forceSharedRefresh (not
// force), so stale cached shared fields are never accepted as proof.
// ---------------------------------------------------------------------------

test("wired regression: shared Project read uses forceSharedRefresh, not force; stale cached shared fields are not accepted", async () => {
  // The option constant pins forceSharedRefresh: true — the key projectReadCache
  // honors for the shared path. `force: true` is NOT set; that key is ignored for
  // shared projects and would return a stale cached Project.
  assert.equal(SHARED_RECOVERY_READ_OPTIONS.forceSharedRefresh, true);
  assert.notEqual(SHARED_RECOVERY_READ_OPTIONS.force, true);

  const liveShared = { roomDims: '{"widthM":4,"lengthM":6,"heightM":2.4}', room_width: 4, room_length: 6, room_height: 2.4, screen_wall: "front" };
  const staleShared = { roomDims: '{"widthM":5,"lengthM":7,"heightM":2.5}', room_width: 5, room_length: 7, room_height: 2.5, screen_wall: "front" };
  const designState = {}; // shared keys drive the identity here

  // Fake readProjectRecord models projectReadCache's shared-path behavior:
  // forceSharedRefresh -> fresh authoritative fields; any other option (the
  // incorrect {force:true}) -> the stale cached Project.
  let lastOptions = null;
  const fakeReadProjectRecord = (_id, opts) => {
    lastOptions = opts;
    if (opts && opts.forceSharedRefresh === true) return Promise.resolve({ ...liveShared });
    return Promise.resolve({ ...staleShared });
  };

  // The wired call site's reader factory uses the correct option.
  const reader = createSharedRecoveryProjectReader(fakeReadProjectRecord, "p1");
  const proof = await assembleSharedRecoveryProof({
    localFence: FENCE, localSession: SESSION, now: NOW,
    readHolder: async () => holderOk(),
    readProject: reader,
  });
  assert.equal(proof.established, true);
  assert.equal(lastOptions.forceSharedRefresh, true);
  // Fresh (not stale) shared fields are used as the stored identity proof:
  assert.deepEqual(proof.sharedFields, liveShared);

  // Stale cached shared fields (what the incorrect {force:true} would return)
  // do NOT match the live identity, so the landed plan is NOT acknowledged.
  const liveIdentity = hydratedEngineeringProjection(designState, liveShared);
  const staleIdentity = hydratedEngineeringProjection(designState, staleShared);
  assert.notEqual(staleIdentity, liveIdentity);
  const staleCompat = checkPlanDesignCompatibility({ startedWith: liveIdentity, live: liveIdentity, stored: staleIdentity });
  assert.equal(staleCompat.ok, false);
  const staleRecovery = resolveLandedPlanRecovery({
    currentPlan: completedPlan(), storedPlan: completedPlan(),
    compatibility: staleCompat,
    editingAuthorised: true, conflictingPending: false,
    sharedProof: { required: true, established: true },
  });
  assert.equal(staleRecovery.recover, false);
  assert.equal(staleRecovery.reason, staleCompat.reason);

  // And fresh shared fields DO match live, so the independently verified exact
  // landed write is preserved when proof actually exists.
  const freshCompat = checkPlanDesignCompatibility({ startedWith: liveIdentity, live: liveIdentity, stored: liveIdentity });
  assert.equal(freshCompat.ok, true);
  const freshRecovery = resolveLandedPlanRecovery({
    currentPlan: completedPlan(), storedPlan: completedPlan(),
    compatibility: freshCompat,
    editingAuthorised: true, conflictingPending: false,
    sharedProof: { required: true, established: true },
  });
  assert.equal(freshRecovery.recover, true);
});