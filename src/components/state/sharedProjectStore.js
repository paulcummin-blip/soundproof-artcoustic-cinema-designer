// sharedProjectStore.js
// ----------------------
// Session-scoped store for SHARE-01 shared-project context.
//
// Tracks which project IDs are shared with the current authenticated user
// (the Artcoustic recipient), their summaries (for the Projects grid), and
// the full cached Project + ProjectVersion records returned by the
// `read_shared` backend action (for canonical System Designer hydration).
//
// The store is populated by the Projects page (via the `list` action) and
// by projectReadCache (via the `read_shared` action). It is the single
// frontend authority for "is this project a shared project?" so that the
// read-only Room Designer, the project card, and the Projects filters all
// agree.

import { base44 } from "@/api/base44Client";

// --- Pilot participant identity (mirrors the backend handler) ---
const PILOT_PROJECT_ID = "6b0ff86fd92c4be615ed8710";
const PILOT_OWNER_ID = "6b08826467dcc0a46e0305e5";
const PILOT_RECIPIENT_ID = "6a830b2bf5c2a90e258e4ba5";

// --- Store state ---
// sharedSummaries: Map<projectId, { id, name, originating_account, active_version_id, read_only }>
const sharedSummaries = new Map();
// sharedRecords: Map<projectId, { project, version }>
const sharedRecords = new Map();
// sharedProjectByVersionId: Map<versionId, projectId>
const sharedProjectByVersionId = new Map();
// pendingReadShared: Map<projectId, Promise<{project, version}>>
const pendingReadShared = new Map();

let loaded = false;
let loadingPromise = null;

const listeners = new Set();
function emit() { listeners.forEach((l) => l()); }

// --- Pilot participant checks ---

export function isPilotOwner(user) {
  return user?.id === PILOT_OWNER_ID;
}

export function isPilotRecipient(user) {
  return user?.id === PILOT_RECIPIENT_ID;
}

export function isPilotParticipant(user) {
  return isPilotOwner(user) || isPilotRecipient(user);
}

export function pilotProjectId() {
  return PILOT_PROJECT_ID;
}

// --- Shared summary management ---

export function setSharedSummaries(summaries) {
  sharedSummaries.clear();
  sharedProjectByVersionId.clear();
  for (const s of summaries || []) {
    if (s && s.id) {
      sharedSummaries.set(String(s.id), s);
      if (s.active_version_id) {
        sharedProjectByVersionId.set(String(s.active_version_id), String(s.id));
      }
    }
  }
  loaded = true;
  // Invalidate any cached full records for projects no longer shared.
  for (const pid of [...sharedRecords.keys()]) {
    if (!sharedSummaries.has(pid)) sharedRecords.delete(pid);
  }
  emit();
}

export function getSharedSummary(projectId) {
  return sharedSummaries.get(String(projectId)) || null;
}

export function isSharedProject(projectId) {
  const id = String(projectId);
  if (sharedSummaries.has(id)) return true;
  if (id !== PILOT_PROJECT_ID || typeof window === "undefined") return false;
  const { pathname, search } = window.location;
  const params = new URLSearchParams(search);
  // Route to the grant-checked read; the hint itself confers no access.
  return /^\/RoomDesigner\/?$/i.test(pathname) &&
    params.get("project") === id && params.get("shared") === "1";
}

export function isSharedVersion(versionId) {
  return sharedProjectByVersionId.has(String(versionId));
}

export function getSharedProjectIdByVersion(versionId) {
  return sharedProjectByVersionId.get(String(versionId)) || null;
}

export function getSharedProjectRecord(projectId) {
  const rec = sharedRecords.get(String(projectId));
  return rec?.project || null;
}

export function getSharedVersionRecord(versionId) {
  const pid = sharedProjectByVersionId.get(String(versionId));
  if (!pid) return null;
  const rec = sharedRecords.get(pid);
  return rec?.version || null;
}

// --- Full record fetch (read_shared) ---

export function fetchSharedRecord(projectId) {
  const id = String(projectId);
  const cached = sharedRecords.get(id);
  if (cached) return Promise.resolve(cached);
  const existing = pendingReadShared.get(id);
  if (existing) return existing;
  const promise = base44.functions
    .invoke("projectSharePilot", { action: "read_shared", project_id: id })
    .then((res) => {
      const data = res?.data;
      const design = data?.version?.design_state;
      if (String(data?.project?.id) !== id || String(data?.version?.project_id) !== id ||
          !data?.project?.active_version_id || data.version?.id !== data.project.active_version_id ||
          !design || typeof design !== "object" || Array.isArray(design) || !Object.keys(design).length) {
        throw new Error("Shared project record unavailable.");
      }
      sharedRecords.set(id, { project: data.project, version: data.version });
      sharedProjectByVersionId.set(String(data.version.id), id);
      emit();
      return data;
    })
    .finally(() => {
      pendingReadShared.delete(id);
    });
  pendingReadShared.set(id, promise);
  return promise;
}

export function invalidateSharedRecord(projectId) {
  sharedRecords.delete(String(projectId));
}

// --- List loading (for Projects page) ---

export function loadSharedSummaries() {
  if (loadingPromise) return loadingPromise;
  loadingPromise = base44.functions
    .invoke("projectSharePilot", { action: "list" })
    .then((res) => {
      const projects = res?.data?.projects || [];
      setSharedSummaries(projects);
      return projects;
    })
    .catch(() => {
      // Fail closed: no shared projects on error.
      setSharedSummaries([]);
      return [];
    })
    .finally(() => {
      loadingPromise = null;
    });
  return loadingPromise;
}

export function isSharedListLoaded() {
  return loaded;
}

export function resetSharedListLoaded() {
  loaded = false;
  loadingPromise = null;
  sharedSummaries.clear();
  sharedRecords.clear();
  sharedProjectByVersionId.clear();
  pendingReadShared.clear();
  emit();
}

export function subscribeSharedProjects(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// --- Owner grant status (for the Projects page "Shared with Artcoustic" filter)
// The pilot owner's active sharing grant, shared between ShareControl (which
// checks/sets it) and the Projects page (which filters on it). null = unknown,
// true = grant active, false = grant inactive/revoked.

let grantActive = null;
const grantListeners = new Set();

export function getGrantActive() {
  return grantActive;
}

export function setGrantActive(active) {
  grantActive = active;
  grantListeners.forEach((l) => l());
}

export function subscribeGrantActive(listener) {
  grantListeners.add(listener);
  return () => grantListeners.delete(listener);
}

export function resetGrantActive() {
  grantActive = null;
  grantListeners.forEach((l) => l());
}