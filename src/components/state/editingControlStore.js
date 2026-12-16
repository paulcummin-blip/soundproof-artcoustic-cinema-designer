// editingControlStore.js
// ----------------------
// Session-scoped store for SHARE-02 collaborative editing control.
//
// Manages the editing lease lifecycle (acquire, renew, release) and routes
// shared-project design saves through the server's authorised save operation.
// The server's editingAuthority module enforces one editor at a time; this
// store mirrors the state so React components and save paths can react to it.
//
// Status values:
//   idle       — no project open, or pilot grant not active (normal editing)
//   acquiring  — acquire request in flight
//   editing    — editing control held (saves route through the server)
//   in_use     — another editor holds control (saves blocked)
//   expired    — lease expired (saves blocked, reload to reacquire)
//   error      — acquire failed, or editing authority confirmed lost (saves blocked)
//   verifying  — SHARE-02R6: a renewal failed for a temporary reason (transport,
//                429, 5xx). Authority is uncertain: saves blocked, session and
//                fence kept, bounded retry, editing restored only when the server
//                confirms renewal of the same session and fence.

import { base44 } from "@/api/base44Client";
import { invokePilotRequest } from "@/components/state/pilotRequestCoordination";
import { reconcileSharedSave } from "@/components/state/sharedSaveOutcome";
import { hasRateLimit, retryAfterMs } from "@/lib/rateLimitCoordination";
import { newCorrelationId, reportEditingFailure } from "@/components/state/editingControlDiagnostics";

let state = {
  projectId: null,
  session: null,
  fence: null,
  expiresAt: null,
  status: "idle",
  ordinaryOwner: false,
  holderInfo: null,
  error: null,
  saveOutcomeUnverified: false,
};

const listeners = new Set();
function emit() { listeners.forEach((l) => l()); }
function set(patch) { state = { ...state, ...patch }; emit(); }

export function getEditingControlState() { return state; }

export function subscribeEditingControl(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function clearEditingControl() {
  cancelRenewalRetry();
  clearTimeout(expiryTimer);
  set({ projectId: null, session: null, fence: null, expiresAt: null, status: "idle", ordinaryOwner: false, holderInfo: null, error: null, saveOutcomeUnverified: false, retriesExhausted: false });
}

function genSession() {
  try { return crypto?.randomUUID?.() || `s-${Date.now()}-${Math.random().toString(36).slice(2)}`; }
  catch { return `s-${Date.now()}-${Math.random().toString(36).slice(2)}`; }
}

// --- Server calls ---

// Retry unavailable responses once with the exact original request. Acquire
// is idempotent for this actor/session while its lease remains live.
async function invokeWithUnavailableRetry(payload, isCurrent) {
  const options = { isCurrent, priority: 0 };
  try {
    return await invokePilotRequest(base44, payload, options);
  } catch (err) {
    if ((err?.response?.status ?? err?.status) !== 503) throw err;
    await new Promise(resolve => setTimeout(resolve, 300));
    if (!isCurrent()) throw err;
    return invokePilotRequest(base44, payload, options);
  }
}

// beforeEditing: awaited after the server grants control and before status
// becomes "editing". The designer uses it to load the latest saved design, so
// a new editor never edits a design that predates the previous editor's save.
export async function acquireEditingControl(projectId, { beforeEditing, ownerEntry = false, controlledEntry = false } = {}) {
  const session = genSession();
  clearTimeout(expiryTimer);
  set({ projectId: String(projectId), session, status: "acquiring", ordinaryOwner: ownerEntry, fence: null, expiresAt: null, holderInfo: null, error: null, saveOutcomeUnverified: false, retriesExhausted: false });
  try {
    // Non-mutating probe: never attempt to acquire for a project where the
    // server reports collaborative editing as disabled (separate server switch).
    const isCurrent = () => state.session === session;
    // The fresh owner entry decision already verified editing is enabled.
    if (!ownerEntry && !controlledEntry) {
      const probe = await invokeWithUnavailableRetry(
        { action: "holder", project_id: String(projectId), correlation_id: newCorrelationId() }, isCurrent,
      ).catch(err => {
        const status = err?.response?.status ?? err?.status;
        if (status === 403 || status === 404) return null;
        throw err;
      });
      if (!isCurrent()) return { acquired: false, superseded: true };
      if (probe?.data?.editing_enabled !== true) {
        set({ status: "idle", fence: null });
        return { acquired: false, idle: true, editingDisabled: true };
      }
    }
    const request = {
      action: "acquire",
      ...(ownerEntry ? { owner_entry: true } : {}),
      project_id: String(projectId),
      session,
      correlation_id: newCorrelationId(),
    };
    const perform = () => invokeWithUnavailableRetry(request, isCurrent);
    const res = await perform().catch(err => {
      if (isCurrent() && (err?.response?.data ?? err?.data)?.error === "GRANT_CHANGED") return perform();
      throw err;
    }).catch((err) => {
      const data = err?.response?.data ?? err?.data;
      if (data?.error === "IN_USE" || data?.error === "RECOVERY_REQUIRED") return { data };
      throw err;
    });
    if (state.session !== session) return { acquired: false, superseded: true };
    const data = res?.data || {};
    if (data.acquired) {
      if (!Number.isFinite(data.expiresAt) || data.expiresAt <= Date.now()) {
        set({ status: "expired", fence: data.fence });
        return { acquired: false, expired: true };
      }
      set({ status: "syncing", ordinaryOwner: data.ordinary_owner === true, fence: data.fence, expiresAt: data.expiresAt });
      armExpiry(session, data.fence, data.expiresAt);
      if (beforeEditing) {
        try { await beforeEditing(); }
        catch (err) {
          set({ status: "error", error: err?.message || "Could not load the latest saved design." });
          return { acquired: true, syncFailed: true };
        }
      }
      // Control may have been lost (expired/released/switched) while syncing.
      if (state.session !== session || state.status !== "syncing") return { acquired: true, superseded: true };
      set({ status: "editing" });
      return { acquired: true, fence: data.fence };
    }
    if (data.error === "IN_USE") {
      set({ status: "in_use", holderInfo: data.holder || null });
      return { acquired: false, inUse: true, holder: data.holder };
    }
    if (data.error === "RECOVERY_REQUIRED") {
      set({ status: "error", error: "A previous save is being recovered. Try again in a moment." });
      return { acquired: false, recoveryRequired: true };
    }
    // PILOT_DISABLED, denied, or any other failure: fall back to idle so
    // normal editing remains available for the owner when the grant is inactive.
    set({ status: "idle", fence: null });
    return { acquired: false, idle: true };
  } catch (err) {
    if (state.session !== session) return { acquired: false, superseded: true };
    set({ status: "error", error: err?.message || "Could not acquire editing control." });
    return { acquired: false, error: err?.message };
  }
}

// --- Renewal (SHARE-02R6) ---

const RENEW_RETRY_DELAYS_MS = [1000, 2000, 4000]; // bounded fast retries per episode
let renewInFlight = null;
let renewRetryTimer = null;
let expiryTimer = null;

function armExpiry(session, fence, expiresAt) {
  clearTimeout(expiryTimer);
  expiryTimer = setTimeout(() => {
    if (canRenewEditingControl(state.projectId, session, fence) && state.expiresAt === expiresAt) {
      cancelRenewalRetry();
      set({ status: "expired" });
    }
  }, Math.max(0, expiresAt - Date.now()));
  expiryTimer?.unref?.();
}

function cancelRenewalRetry() {
  if (renewRetryTimer) clearTimeout(renewRetryTimer);
  renewRetryTimer = null;
  renewInFlight = null;
}

export function canRenewEditingControl(projectId, session, fence = state.fence) {
  return !!session && fence !== null && state.projectId === String(projectId) &&
    state.session === session && state.fence === fence &&
    (state.status === "syncing" || state.status === "editing" || state.status === "verifying");
}

async function runRenewalAttempt(projectId, session, fence, isCurrent) {
  const attempt = Symbol();
  renewInFlight = attempt;
  try {
    return await attemptRenewal(projectId, session, fence, isCurrent);
  } finally {
    if (renewInFlight === attempt) renewInFlight = null;
  }
}

// Temporary: no response, HTTP 429 or 5xx. Anything else the server answered
// with is authoritative.
export function isRetryableFailure(err) {
  const status = err?.response?.status ?? err?.status;
  if (!status) return true;
  return status === 429 || status >= 500;
}

// The returned authority must name this exact session and fence and carry a
// finite expiry. A bare successful HTTP response is never enough.
export function validateRenewal(data, session, fence) {
  if (data?.renewed !== true) return "rejected";
  if (data.session == null || data.fence == null) return "unverified";
  if (data.session !== session || data.fence !== fence) return "mismatch";
  if (typeof data.expiresAt !== "number" || !Number.isFinite(data.expiresAt)) return "unverified";
  return "valid";
}

// One renewal attempt. Returns "renewed" | "retry" | "lost" | "stale".
async function attemptRenewal(projectId, session, fence, isCurrent) {
  const correlationId = newCorrelationId();
  const report = (stage, authority, status, code) => reportEditingFailure({
    action: "renew", stage, correlationId, status, code, authority, projectId,
  });
  const deadline = state.expiresAt ?? Infinity;
  try {
    const res = await invokePilotRequest(base44, {
      action: "renew", project_id: String(projectId), session, fence, correlation_id: correlationId,
    }, { priority: -1, deadline, isCurrent });
    if (!isCurrent()) return "stale";
    const data = res?.data || {};
    const verdict = validateRenewal(data, session, fence);
    if (verdict === "valid") {
      if (Math.min(deadline, data.expiresAt) <= Date.now()) {
        set({ status: "expired" });
        return "lost";
      }
      set({
        expiresAt: data.expiresAt,
        ...(state.status === "verifying" && !state.saveOutcomeUnverified ? { status: "editing", error: null, retriesExhausted: false } : {}),
      });
      armExpiry(session, fence, data.expiresAt);
      return "renewed";
    }
    if (verdict === "unverified") {
      report("validate_authority", "uncertain", 200, "AUTHORITY_UNVERIFIED");
      return "retry";
    }
    if (data.error === "EXPIRED") {
      report("renew_response", "lost", 200, "EXPIRED");
      set({ status: "expired", fence: null });
      return "lost";
    }
    report("validate_authority", "lost", 200, verdict === "mismatch" ? "SESSION_OR_FENCE_MISMATCH" : data.error);
    set({ status: "error", error: data.error || "Editing session was superseded." });
    return "lost";
  } catch (err) {
    if (!isCurrent()) return "stale";
    if (state.expiresAt !== null && state.expiresAt <= Date.now()) {
      set({ status: "expired" });
      return "lost";
    }
    const status = err?.response?.status ?? err?.status ?? null;
    const data = err?.response?.data ?? err?.data;
    if (isRetryableFailure(err)) {
      if (!hasRateLimit(err)) report("transport", "uncertain", status, data?.error);
      return "retry";
    }
    if (data?.error === "EXPIRED") {
      report("renew_response", "lost", status, "EXPIRED");
      set({ status: "expired", fence: null });
      return "lost";
    }
    report("renew_response", "lost", status, data?.error);
    set({ status: "error", error: data?.error || err?.message || "Could not renew editing control." });
    return "lost";
  }
}

export async function renewEditingControl(projectId, expectedSession = state.session) {
  const { fence } = state;
  if (!canRenewEditingControl(projectId, expectedSession, fence)) return;
  if (renewInFlight || renewRetryTimer) return; // one episode at a time
  const session = expectedSession;
  const isCurrent = () => canRenewEditingControl(projectId, session, fence);
  if (state.expiresAt !== null && state.expiresAt <= Date.now()) {
    set({ status: "expired" });
    return { renewed: false, lost: true };
  }
  if (state.retriesExhausted) set({ retriesExhausted: false });
  const outcome = await runRenewalAttempt(projectId, session, fence, isCurrent);
  if (outcome === "renewed") return { renewed: true };
  if (outcome !== "retry" || !isCurrent()) return { renewed: false, lost: outcome === "lost" };
  // Temporary failure: keep the session and fence, block saving, retry boundedly.
  if (state.status === "editing") set({ status: "verifying", error: null, retriesExhausted: false });
  scheduleRenewalRetry(projectId, session, fence, isCurrent, 0);
  return { renewed: false, verifying: true };
}

function scheduleRenewalRetry(projectId, session, fence, isCurrent, index) {
  if (index >= RENEW_RETRY_DELAYS_MS.length) {
    if (isCurrent()) set({ retriesExhausted: true });
    return;
  }
  renewRetryTimer = setTimeout(async () => {
    renewRetryTimer = null;
    if (!isCurrent() || !["syncing","editing","verifying"].includes(state.status)) return;
    const outcome = await runRenewalAttempt(projectId, session, fence, isCurrent);
    if (outcome === "retry" && isCurrent()) scheduleRenewalRetry(projectId, session, fence, isCurrent, index + 1);
  }, RENEW_RETRY_DELAYS_MS[index]);
}

// --- Release (HEALTH-13A) ---
//
// Release confirms before it reports. A release that fails or whose response is
// lost is reconciled against the authoritative holder (read-only `holder` action)
// using this session's own fence: it is only ever retried while the server still
// shows THIS fence as the holder, so a newer session or fencing generation is
// never released. Local authority is never extended: the local state is cleared
// when the attempt ends, whatever the outcome. An admitted unresolved save keeps
// blocking release server-side and is reported, never overridden.

const RELEASE_RETRY_DELAYS_MS = [400, 1200, 2500];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const statusOf = (err) => err?.response?.status ?? err?.status ?? null;
const codeOf = (err) => (err?.response?.data ?? err?.data)?.error;

// Asks the server who holds control now. Returns:
//   { held: true }                     the server still records THIS fence as holder
//   { held: false, reason }            control is not held under this fence
//   { unknown: true, accessEnded? }    could not establish it
async function reconcileHolder(projectId, fence, correlationId, isCurrent, deadline) {
  try {
    const res = await invokePilotRequest(base44, {
      action: "holder", project_id: String(projectId), correlation_id: correlationId,
    }, { priority: 0, isCurrent, deadline });
    const data = res?.data || {};
    const h = data.holder || null;
    if (!h) return { held: false, reason: "no_holder" };
    if (h.fence !== fence) return { held: false, reason: "superseded" };
    if (typeof h.expiresAt === "number" && h.expiresAt <= Date.now()) return { held: false, reason: "expired" };
    return { held: true, pending: !!data.pending };
  } catch (err) {
    const status = statusOf(err);
    if (status === 403 || status === 404) return { unknown: true, accessEnded: true };
    return { unknown: true, rateLimited: hasRateLimit(err) };
  }
}

export async function releaseEditingControl(projectId, session = state.session) {
  if (state.projectId !== String(projectId) || !session || state.session !== session ||
      state.fence === null || state.status === "releasing") return;
  const fence = state.fence;
  // Let any in-flight save settle before releasing; the server also refuses
  // to release while a save is pending.
  set({ status: "releasing" });
  cancelRenewalRetry();
  await Promise.allSettled([...inFlightSaves]);
  // A long service delay must not abandon a still-live fence at the queue's
  // ordinary 15s limit. Never wait beyond its original verified expiry.
  const deadline = state.expiresAt > Date.now() ? state.expiresAt : Infinity;
  const result = await runRelease(projectId, session, fence, deadline);
  if (state.session === session) clearEditingControl();
  return result;
}

async function runRelease(projectId, session, fence, deadline) {
  let lastStatus = null;
  const reportedFailures = new Set();
  const isCurrent = () => state.session === session && state.fence === fence && state.status === "releasing";
  for (let attempt = 0; attempt <= RELEASE_RETRY_DELAYS_MS.length; attempt++) {
    const correlationId = newCorrelationId();
    try {
      await invokePilotRequest(base44, {
        action: "release", project_id: String(projectId), session, fence, correlation_id: correlationId,
      }, { priority: 0, isCurrent, deadline });
      return { released: true };
    } catch (err) {
      lastStatus = statusOf(err);
      if (!isCurrent() || err?.code === "RATE_LIMIT_WAIT" || err?.name === "AbortError") return { released: false, unresolved: true, status: lastStatus };
      // An unresolved admitted save is never overridden: the server refuses release.
      if (codeOf(err) === "RECOVERY_REQUIRED") return { released: false, recoveryRequired: true };
      const code = codeOf(err);
      const failureKey = JSON.stringify([lastStatus, code]);
      if (!hasRateLimit(err) && !reportedFailures.has(failureKey)) {
        reportedFailures.add(failureKey);
        reportEditingFailure({
          action: "release", stage: "release_request", correlationId, status: lastStatus,
          code, authority: "uncertain", projectId,
        });
      }
      // The response may have been lost after a successful release, or the request
      // may have been refused: establish the real holder before doing anything else.
      const holder = await reconcileHolder(projectId, fence, newCorrelationId(), isCurrent, deadline);
      if (holder.accessEnded) return { released: false, accessEnded: true };
      if (holder.held === false) {
        return holder.reason === "superseded"
          ? { released: false, superseded: true }
          : { released: true, reconciled: true };
      }
      if (holder.held === true && holder.pending) return { released: false, recoveryRequired: true };
      if (holder.unknown && (hasRateLimit(err) || holder.rateLimited)) {
        return { released: false, unresolved: true, status: lastStatus };
      }
      // Still held (or unknown): retry the same release with the same session and fence.
      if (attempt < RELEASE_RETRY_DELAYS_MS.length) await sleep(RELEASE_RETRY_DELAYS_MS[attempt]);
    }
  }
  return { released: false, unresolved: true, status: lastStatus };
}

// Save a shared-project design through the server's authorised save operation.
// The server admits, writes conditionally (fenced against updated_date + scope),
// and settles. The client does NOT need to assertDesignUnchanged — the server
// handles fencing internally.
const inFlightSaves = new Set();

export function saveSharedProject(projectId, changes, revision, versionId, readOwnedDesign) {
  const run = saveSharedProjectNow(projectId, changes, revision, versionId, readOwnedDesign);
  inFlightSaves.add(run);
  const settled = () => inFlightSaves.delete(run);
  run.then(settled, settled);
  return run;
}

async function saveSharedProjectNow(projectId, changes, revision, versionId, readOwnedDesign) {
  if (state.status === "verifying" && state.projectId === String(projectId)) {
    return { saved: false, verifying: true, error: "Editing control is being re-verified. Your edits are preserved; saving resumes automatically." };
  }
  if (state.projectId !== String(projectId) || !state.session || state.fence === null || state.status !== "editing") {
    return { saved: false, error: "Editing control is not held. Reload the project to acquire editing control." };
  }
  const correlationId = newCorrelationId();
  const saveId = correlationId;
  const { session, fence, expiresAt } = state;
  const isCurrent = () => state.session === session && state.fence === fence && state.status === "editing" &&
    state.projectId === String(projectId) && state.expiresAt > Date.now();
  try {
    const request = {
      action: "save",
      project_id: String(projectId),
      session,
      fence,
      save_id: saveId,
      changes,
      revision: revision || null,
      correlation_id: correlationId,
    };
    const send = () => invokePilotRequest(base44, request,
      { priority: 0, isCurrent, deadline: expiresAt ?? Infinity });
    // Only the server can attest that admission was never reached. Reuse
    // the same save id and revision, with the original fence and deadline.
    const res = await send().catch(error => {
      const refusal = error?.response?.data ?? error?.data;
      if (!isCurrent() || !revision || !Number.isFinite(expiresAt) || expiresAt <= Date.now() ||
          refusal?.write_not_started !== true || refusal?.rate_limited !== true ||
          refusal?.rate_limit_scope !== "project_share_reads" || retryAfterMs(error) == null) throw error;
      return send();
    });
    const data = res?.data || {};
    if (data.saved) return { saved: true, saveId: data.save_id, revision: data.revision };
    if (data.error === "IN_USE") {
      set({ status: "in_use", holderInfo: data.holder || null });
      return { saved: false, inUse: true };
    }
    if (data.error === "RECOVERY_REQUIRED") return { saved: false, recoveryRequired: true };
    if (data.error === "STALE_REVISION") return { saved: false, staleRevision: true };
    if (data.error === "EDITING_CONFLICT") return { saved: false, conflict: true };
    reportEditingFailure({ action: "save", stage: "save_response", correlationId, status: 200, code: data.error, authority: "held", projectId });
    return { saved: false, error: data.error || "Save failed." };
  } catch (err) {
    const data = err?.response?.data ?? err?.data;
    if (err?.code === "ACCOUNT_CHECK_PENDING") return { saved:false, accountCheckPending:true };
    if (err?.name === "AbortError") {
      return { saved: false, error: "Editing authority changed or expired before saving. Your edits are preserved." };
    }
    const limited = hasRateLimit(err);
    // A lost response can follow a committed save. Try the same exact receipt
    // check once, keeping the original writer in flight throughout the read.
    if (limited || (versionId && revision && isRetryableFailure(err))) {
      if (isCurrent() && data?.write_not_started !== true && err?.code !== "RATE_LIMIT_WAIT") {
        if (limited) set({ status: "verifying", saveOutcomeUnverified: true, error: null });
        const ownsLiveVerification = limited ? () => state.projectId === String(projectId)
          && state.session === session && state.fence === fence && state.status === "verifying"
          && state.saveOutcomeUnverified && state.expiresAt > Date.now() : isCurrent;
        const verify = async (action, fields = {}) => {
          const response = await invokePilotRequest(base44, {
            action, project_id: String(projectId), correlation_id: newCorrelationId(), ...fields,
          }, { priority: 0, isCurrent: ownsLiveVerification, deadline: state.expiresAt ?? Infinity });
          return response?.data ?? {};
        };
        try {
          const result = await reconcileSharedSave({
            projectId: String(projectId), versionId, fence, saveId, revision, sharedFields: changes?.shared_fields,
            isCurrent: ownsLiveVerification,
            readDesign: readOwnedDesign || (() => verify("read_shared")),
            readHolder: () => verify("holder"),
            settle: async () => (await verify("settle", { session, fence, save_id: saveId })).settled === true,
          });
          if (result && ownsLiveVerification()) {
            if (limited) set({ status: "editing", saveOutcomeUnverified: false, error: null, retriesExhausted: false });
            return result;
          }
        } catch { /* An unavailable receipt never proves success. */ }
        if (limited) return { saved: false, verifying: true, error: "The save outcome is unverified. Your edits are preserved." };
      }
      if (limited) return { saved: false, rateLimited: true, error: "The service is rate limited. Your edits are preserved." };
    }
    reportEditingFailure({
      action: "save", stage: "save_request", correlationId,
      status: err?.response?.status ?? err?.status ?? null, code: data?.error,
      authority: isRetryableFailure(err) ? "uncertain" : "held", projectId,
    });
    if (data?.error === "STALE_REVISION") return { saved: false, staleRevision: true };
    if (data?.error === "INVALID_SHARED_FIELDS") {
      return { saved: false, error: "Unsupported shared project fields. Your edits are preserved." };
    }
    return { saved: false, error: err?.message || "Save failed." };
  }
}

// --- Helpers ---

export function getEditingControlMessage(ecState) {
  const s = ecState || state;
  switch (s.status) {
    case "acquiring": return "Loading";
    case "syncing": return "Loading";
    case "in_use": return "Another editor is currently working on this project.";
    case "verifying": return s.saveOutcomeUnverified
      ? "Checking your last save…"
      : "Reconnecting…";
    case "expired": return "Editing control has expired. Reload the project to reacquire editing control.";
    case "error": return "Editing has stopped. Reopen the project to check the saved design.";
    default: return "Editing control is not available.";
  }
}

export function formatSaveError(result) {
  if (!result) return "Save failed.";
  if (result.verifying) return "Editing control is being re-verified. Your edits are preserved; saving resumes automatically.";
  if (result.inUse) return "Another editor is currently working on this project. Your edits are preserved.";
  if (result.recoveryRequired) return "A previous save is being recovered. Your edits are preserved. Try again in a moment.";
  if (result.staleRevision) return "The saved design changed since you last loaded it. Your edits are preserved. Reload the saved design before retrying.";
  if (result.conflict) return "A save conflict occurred. Your edits are preserved. Review them before retrying.";
  return result.error || "Save failed.";
}