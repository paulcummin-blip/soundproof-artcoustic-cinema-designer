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
//   error      — acquire/renew failed (saves blocked)

import { base44 } from "@/api/base44Client";

let state = {
  projectId: null,
  session: null,
  fence: null,
  status: "idle",
  holderInfo: null,
  error: null,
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
  set({ projectId: null, session: null, fence: null, status: "idle", holderInfo: null, error: null });
}

function genSession() {
  try { return crypto?.randomUUID?.() || `s-${Date.now()}-${Math.random().toString(36).slice(2)}`; }
  catch { return `s-${Date.now()}-${Math.random().toString(36).slice(2)}`; }
}

// --- Server calls ---

// Retry unavailable responses once with the exact original request. Acquire
// is idempotent for this actor/session while its lease remains live.
async function invokeWithUnavailableRetry(payload, isCurrent) {
  try {
    return await base44.functions.invoke("projectSharePilot", payload);
  } catch (err) {
    if ((err?.response?.status ?? err?.status) !== 503) throw err;
    await new Promise(resolve => setTimeout(resolve, 300));
    if (!isCurrent()) throw err;
    return base44.functions.invoke("projectSharePilot", payload);
  }
}

// beforeEditing: awaited after the server grants control and before status
// becomes "editing". The designer uses it to load the latest saved design, so
// a new editor never edits a design that predates the previous editor's save.
export async function acquireEditingControl(projectId, { beforeEditing } = {}) {
  const session = genSession();
  set({ projectId: String(projectId), session, status: "acquiring", fence: null, holderInfo: null, error: null });
  try {
    // Non-mutating probe: never attempt to acquire for a project where the
    // server reports collaborative editing as disabled (separate server switch).
    const isCurrent = () => state.session === session;
    const probe = await invokeWithUnavailableRetry(
      { action: "holder", project_id: String(projectId) }, isCurrent,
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
    const res = await invokeWithUnavailableRetry({
      action: "acquire",
      project_id: String(projectId),
      session,
    }, isCurrent).catch((err) => {
      const data = err?.response?.data ?? err?.data;
      if (data?.error === "IN_USE" || data?.error === "RECOVERY_REQUIRED") return { data };
      throw err;
    });
    if (state.session !== session) return { acquired: false, superseded: true };
    const data = res?.data || {};
    if (data.acquired) {
      set({ status: "syncing", fence: data.fence });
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

export async function renewEditingControl(projectId) {
  if (state.projectId !== String(projectId) || !state.session || state.fence === null || state.status === "releasing") return;
  const { session, fence } = state;
  const isCurrent = () => state.session === session && state.fence === fence && state.status !== "releasing";
  try {
    const res = await base44.functions.invoke("projectSharePilot", {
      action: "renew",
      project_id: String(projectId),
      session,
      fence,
    });
    if (!isCurrent()) return;
    const data = res?.data || {};
    if (data.renewed) return { renewed: true };
    if (data.error === "EXPIRED") {
      set({ status: "expired", fence: null });
      return { expired: true };
    }
    // Any other failure: mark as error so saves stop.
    set({ status: "error", error: data.error || "Could not renew editing control." });
    return { error: data.error };
  } catch (err) {
    if (!isCurrent()) return;
    set({ status: "error", error: err?.message || "Could not renew editing control." });
    return { error: err?.message };
  }
}

export async function releaseEditingControl(projectId) {
  if (state.projectId !== String(projectId) || !state.session || state.fence === null) return;
  const session = state.session;
  const fence = state.fence;
  // Let any in-flight save settle before releasing; the server also refuses
  // to release while a save is pending.
  set({ status: "releasing" });
  await Promise.allSettled([...inFlightSaves]);
  try {
    await base44.functions.invoke("projectSharePilot", {
      action: "release",
      project_id: String(projectId),
      session,
      fence,
    });
  } catch { /* best-effort release */ }
  if (state.session === session) clearEditingControl();
}

// Save a shared-project design through the server's authorised save operation.
// The server admits, writes conditionally (fenced against updated_date + scope),
// and settles. The client does NOT need to assertDesignUnchanged — the server
// handles fencing internally.
const inFlightSaves = new Set();

export function saveSharedProject(projectId, changes, revision) {
  const run = saveSharedProjectNow(projectId, changes, revision);
  inFlightSaves.add(run);
  const settled = () => inFlightSaves.delete(run);
  run.then(settled, settled);
  return run;
}

async function saveSharedProjectNow(projectId, changes, revision) {
  if (state.projectId !== String(projectId) || !state.session || state.fence === null || state.status !== "editing") {
    return { saved: false, error: "Editing control is not held. Reload the project to acquire editing control." };
  }
  try {
    const res = await base44.functions.invoke("projectSharePilot", {
      action: "save",
      project_id: String(projectId),
      session: state.session,
      fence: state.fence,
      changes,
      revision: revision || null,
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
    return { saved: false, error: data.error || "Save failed." };
  } catch (err) {
    const data = err?.response?.data ?? err?.data;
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
    case "acquiring": return "Acquiring editing control…";
    case "syncing": return "Loading the latest saved design…";
    case "in_use": return "Another editor is currently working on this project.";
    case "expired": return "Editing control has expired. Reload the project to reacquire editing control.";
    case "error": return `Editing control error: ${s.error || "unknown"}`;
    default: return "Editing control is not available.";
  }
}

export function formatSaveError(result) {
  if (!result) return "Save failed.";
  if (result.inUse) return "Another editor is currently working on this project. Your edits are preserved.";
  if (result.recoveryRequired) return "A previous save is being recovered. Your edits are preserved. Try again in a moment.";
  if (result.staleRevision) return "The saved design changed since you last loaded it. Your edits are preserved. Reload the saved design before retrying.";
  if (result.conflict) return "A save conflict occurred. Your edits are preserved. Review them before retrying.";
  return result.error || "Save failed.";
}