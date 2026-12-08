// assembleSharedRecoveryProof.js
// ---------------------------------------------------------------------------
// Assembles the server-authorised proof required to acknowledge a landed-but-
// blocked ADI plan for a SHARED (server-routed) project version. Pure over
// injected readers — no direct network, no cache policy, no calculation, no
// new server mechanism. It reuses two EXISTING authorised APIs:
//
//   1. the projectSharePilot `holder` action (grant/fence + settlement read):
//        - grant/fence: confirms THIS session's fence is the current holder
//          and the lease has not expired;
//        - settlement: reports no pending admitted save (pending === null),
//          so no conflicting write is still unresolved;
//   2. a fresh authoritative Project read, supplying the stored shared
//      engineering fields (roomDims/room_width/room_length/room_height/
//      screen_wall) — never the browser-local lastSavedSharedSig.
//
// After the observed pending-cache collision, browser-local values
// (bucket.inFlight, bucket.lastSavedSharedSig) cannot prove server admission
// settlement or stored shared input identity. This helper replaces them with
// fresh server-authorised proof.
//
// If any reader is unavailable or any proof is unresolved, `established` is
// false and the caller retains the blocked result (fail closed). Concrete
// limitation: proof requires a live `holder` call and a fresh Project read;
// when either is unavailable (network / 503 / rate-limit) the recovery fails
// closed and the dealer retries — the landed plan is never acknowledged from
// browser-local state alone.
// ---------------------------------------------------------------------------

const SHARED_FIELD_KEYS = ["roomDims", "room_width", "room_length", "room_height", "screen_wall"];

function failClosed(reason) {
  return {
    established: false,
    reason,
    editingAuthorised: false,
    conflictingPending: true, // treat unresolved as conflicting (fail closed)
    sharedFields: null,
  };
}

/**
 * @param {object} params
 * @param {number|string|null} params.localFence   this session's editing-control fence
 * @param {string|null}        params.localSession  this session's editing-control session id
 * @param {number} [params.now]                     current time (ms); defaults to Date.now()
 * @param {() => Promise<object>} params.readHolder  async () => projectSharePilot `holder` response data
 *   ({ holder: { fence, expiresAt } | null, pending: { id, actor } | null, ... })
 * @param {() => Promise<object>} params.readProject async () => fresh authoritative Project record
 * @returns {Promise<{established:boolean, reason:string, editingAuthorised:boolean, conflictingPending:boolean, sharedFields:?object}>}
 */
export async function assembleSharedRecoveryProof({
  localFence,
  localSession,
  now = Date.now(),
  readHolder,
  readProject,
} = {}) {
  if (typeof readHolder !== "function" || typeof readProject !== "function") {
    return failClosed("readers_not_provided");
  }
  if (localFence === null || localFence === undefined || !localSession) {
    return failClosed("no_local_editing_session");
  }

  // 1 + 2. grant/fence and settlement from the server-authorised `holder` read.
  let holder;
  try { holder = await readHolder(); }
  catch { return failClosed("holder_read_unavailable"); }
  if (!holder || typeof holder !== "object") return failClosed("holder_read_unavailable");

  const h = holder.holder || null;
  if (!h || h.fence !== localFence) return failClosed("holder_fence_mismatch");
  if (typeof h.expiresAt !== "number" || !Number.isFinite(h.expiresAt) || h.expiresAt <= now) {
    return failClosed("holder_expired");
  }
  const pending = holder.pending || null;
  if (pending) return failClosed("server_pending_admitted_write");

  // 3. fresh authoritative saved shared engineering fields.
  let project;
  try { project = await readProject(); }
  catch { return failClosed("project_read_unavailable"); }
  if (!project || typeof project !== "object") return failClosed("project_read_unavailable");

  const sharedFields = {};
  for (const key of SHARED_FIELD_KEYS) {
    sharedFields[key] = key in project ? project[key] : null;
  }

  return {
    established: true,
    reason: "established",
    editingAuthorised: true,
    conflictingPending: false,
    sharedFields,
  };
}