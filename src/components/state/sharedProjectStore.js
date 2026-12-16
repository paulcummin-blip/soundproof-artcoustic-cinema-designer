// sharedProjectStore.js
// ----------------------
// Session-scoped store for SHARE-01 / SHARE-03 shared-project context.
//
// Tracks which project IDs are shared with the current authenticated user
// (the Artcoustic recipient), their summaries (for the Projects grid), and
// the full cached Project + ProjectVersion records returned by the
// `read_shared` backend action (for canonical System Designer hydration).
//
// The store mirrors the backend's registered collaboration projects and the one
// Artcoustic recipient seat so the frontend can recognise them without a
// round-trip. Dealer eligibility is not listed here: every Full Access dealer seat
// may share its own projects and the server decides each request.

import { base44 } from "@/api/base44Client";
import { newCorrelationId } from "@/components/state/correlationId";
import { invokePilotRequest } from "@/components/state/pilotRequestCoordination";
import { retryAfterMs } from "@/lib/rateLimitCoordination";

// --- Pilot participant identity (mirrors the backend handler) ---
// Each pair binds a project, owner and recipient. Pair 0 is the existing
// SHARE-01 internal pilot; pair 1 is SHARE-03 (Cinema Rooms → Paul).
const PILOT_PAIRS = [
  {
    projectId: "6b0eaa28633190ecc40e3f2d",
    owner: { user: "6a1166c68ddc81e5ea2cdf6c", account: "6a2690efdfb8492ee7facc01" },
    recipient: { user: "6a830b2bf5c2a90e258e4ba5", account: "6a82f6d2eab0f206c223f012" },
  },
  {
    projectId: "6b103e348fe13e01d3ceeb65",
    owner: { user: "6b103d3c574489d675628ed6", account: "6afeca03dd5d3a51b1bf7d1b" },
    recipient: { user: "6a830b2bf5c2a90e258e4ba5", account: "6a82f6d2eab0f206c223f012" },
  },
  {
    projectId: "6b12c45c7f5ab82cda166a8b",
    owner: { user: "6b103d3c574489d675628ed6", account: "6afeca03dd5d3a51b1bf7d1b" },
    recipient: { user: "6a830b2bf5c2a90e258e4ba5", account: "6a82f6d2eab0f206c223f012" },
  },
];

const PILOT_PROJECT_IDS = new Set(PILOT_PAIRS.map(p => p.projectId));

// --- Store state ---
// sharedSummaries: Map<projectId, { id, name, originating_account, active_version_id, read_only }>
const sharedSummaries = new Map();
// sharedRecords: Map<projectId, { project, version }>
const sharedRecords = new Map();
// sharedProjectByVersionId: Map<versionId, projectId>
const sharedProjectByVersionId = new Map();
// pendingReadShared: Map<projectId, { requestedVersion, promise }>
const pendingReadShared = new Map();
const engineeringScopes = new Map();
const deniedEngineeringScopes = new Set();

export function getEngineeringReadScope(projectId) {
  const id = String(projectId);
  return JSON.stringify([readContext.generation, readContext.identity, isSharedProject(id),
    engineeringScopes.get(id) || null, deniedEngineeringScopes.has(id)]);
}

export function isEngineeringReadDenied(projectId) {
  return deniedEngineeringScopes.has(String(projectId));
}

export function invalidateEngineeringReadAccess(projectId) {
  const id = String(projectId);
  if (deniedEngineeringScopes.has(id)) return;
  deniedEngineeringScopes.add(id);
  sharedRecords.delete(id);
  pendingReadShared.delete(id);
  emit();
}


let readContext = { identity: null, navigation: null, generation: 0 };

export function setSharedReadContext(identity, navigation) {
  if (identity === readContext.identity && navigation === readContext.navigation) return;
  readContext = { identity, navigation, generation: readContext.generation + 1 };
  sharedRecords.clear();
  pendingReadShared.clear();
  engineeringScopes.clear();
  deniedEngineeringScopes.clear();
  emit();
}

export function getSharedReadContext() {
  return readContext;
}

let loaded = false;
let loadingPromise = null;

const listeners = new Set();
function emit() { listeners.forEach((l) => l()); }

// --- Pilot participant checks ---

// Sharing with Artcoustic is a standard feature for every dealer seat with Full
// Access (the same seat level the server requires). This only decides whether the
// Share action is offered; the server re-verifies account, seat and project
// ownership on every request.
export function isShareEnabledDealer(user) {
  const capabilities = user?.access_context?.capabilities;
  return !!user?.account_id && capabilities?.commercial === true &&
    capabilities?.masterAdmin !== true && !isPilotRecipient(user);
}

// STEP-2: whether the signed-in user may be the owner side of a share. Set from the
// authenticated user by ProjectHydrationProvider, so a seat that can never share
// (Sound Proof Only, Price List Only, Artcoustic) makes no sharing request.
let ownerCanShare = false;
export function setOwnerCanShare(value) {
  ownerCanShare = value === true;
}
function ownerMayShare() {
  return ownerCanShare;
}

// STEP-2: is this project under the project-level editing lease? Registered pilot
// projects, projects shared with the collaborator and projects the owner has an
// active grant on. Every answer is re-decided by the server on each request.
export function isSharedEditingProject(projectId) {
  const id = String(projectId);
  return PILOT_PROJECT_IDS.has(id) || isSharedProject(id) || isGrantActive(id);
}

// STEP-2: the owner side learns its grant state from the server (the existing
// `status` action) before opening the designer, so a full reload behaves the same
// as navigating from the Projects page. Never grants anything by itself.
export async function confirmOwnerGrant(projectId, { requireAnswer = false, ownerAccountId = null, registeredOwner = false, ownerUser = null, signal } = {}) {
  const id = String(projectId);
  if (!requireAnswer && isGrantActive(id)) return true;
  if (!(ownerUser ? isShareEnabledDealer(ownerUser) : ownerMayShare()) && !registeredOwner) return false;
  try {
    const context = readContext;
    const isCurrent = () => !signal?.aborted && (!requireAnswer || readContext === context);
    const read = () => invokePilotRequest(base44, {
      action: requireAnswer ? "designer_status" : "status", project_id: id, correlation_id: newCorrelationId(),
    }, { priority: 0, isCurrent });
    let res;
    try {
      res = await read();
    } catch (error) {
      // No lease exists yet. A rate-limited opening check may outlast the
      // ordinary queue. Wait once outside it and cancel on navigation.
      const data = error?.response?.data ?? error?.data;
      const delay = retryAfterMs(error);
      if (!requireAnswer || !isCurrent() || ![429, 503].includes(httpStatus(error)) ||
          data?.rate_limited !== true || data.rate_limit_scope !== "project_share_reads" ||
          delay == null || delay > 60000) throw error;
      await new Promise(resolve => {
        const finish = () => {
          clearTimeout(timer);
          signal?.removeEventListener("abort", finish);
          resolve();
        };
        const timer = setTimeout(finish, delay);
        signal?.addEventListener("abort", finish, { once:true });
      });
      if (!isCurrent()) throw error;
      res = await read();
    }
    if (!isCurrent()) throw new Error("Project selection changed.");
    if (requireAnswer && typeof res?.data?.active !== "boolean") throw new Error("Sharing status unavailable.");
    const active = res?.data?.active === true;
    setGrantActiveProject(id, active);
    if (active && requireAnswer && res?.data?.controlled_entry === true) return "controlled";
    return !active && requireAnswer && res?.data?.owner_session === true ? "owner" : active;
  } catch (error) {
    if (!requireAnswer) return false;
    // Older personal projects without a dealer identity are outside dealer
    // sharing. Confirm that through the account-scoped read before opening.
    if (!registeredOwner && ownerAccountId && (error?.response?.status ?? error?.status) === 403) {
      const rows = await base44.entities.Project.filter({ id, account_id: ownerAccountId }, "-updated_date", 1);
      const own = rows?.[0];
      if (own?.id === id && own.account_id === ownerAccountId && !own.dealer_account_id && !own.controlled_save) return false;
    }
    throw error;
  }
}

export function isPilotOwner(user) {
  return isShareEnabledDealer(user) || PILOT_PAIRS.some(p => p.owner.user === user?.id);
}

// The Artcoustic recipient seat (same seat the server resolves and re-verifies on
// every request). It sees "Shared with Me"; no dealer is ever named here.
const ARTCOUSTIC_RECIPIENT_USER = "6a830b2bf5c2a90e258e4ba5";

export function isPilotRecipient(user) {
  return !!user?.id && user.id === ARTCOUSTIC_RECIPIENT_USER;
}

export function isPilotParticipant(user) {
  return isPilotOwner(user) || isPilotRecipient(user);
}

// Backward-compat: returns the first pilot project ID. Used by tests and
// legacy callers. New callers should use isPilotProject / isPilotOwnerProject.
export function pilotProjectId() {
  return PILOT_PAIRS[0]?.projectId || null;
}

// Is this project ID any pilot project (owner or recipient side)?
export function isPilotProject(projectId) {
  return PILOT_PROJECT_IDS.has(String(projectId));
}

// The pilot project ID(s) owned by the given user.
export function pilotProjectIdsForOwner(user) {
  return PILOT_PAIRS.filter(p => p.owner.user === user?.id).map(p => p.projectId);
}

// Is this project a pilot project owned by the given user?
// A project owned by the user's own (eligible) dealer account also qualifies; the
// server re-validates ownership, version and dealer identity on every request.
export function isPilotOwnerProject(user, projectId, projectAccountId = null) {
  if (PILOT_PAIRS.some(p => p.owner.user === user?.id && p.projectId === String(projectId))) return true;
  return isShareEnabledDealer(user) && !!projectAccountId && String(projectAccountId) === String(user.account_id);
}

// --- Shared summary management ---

export function setSharedSummaries(summaries) {
  const previousSharedIds = [...sharedSummaries.keys()];
  sharedSummaries.clear();
  sharedProjectByVersionId.clear();
  for (const s of summaries || []) {
    if (s && s.id) {
      sharedSummaries.set(String(s.id), s);
      if (s.active_version_id) {
        sharedProjectByVersionId.set(String(s.active_version_id), String(s.id));
      }
      // SHARE-02K: sharing is project-level, so every version of the project
      // (existing and later-created) resolves to its shared project.
      for (const v of Array.isArray(s.versions) ? s.versions : []) {
        if (v?.id) sharedProjectByVersionId.set(String(v.id), String(s.id));
      }
    }
  }
  loaded = true;
  // Invalidate any cached full records for projects no longer shared.
  for (const pid of new Set([...previousSharedIds, ...sharedRecords.keys(), ...pendingReadShared.keys()])) {
    if (!sharedSummaries.has(pid)) invalidateEngineeringReadAccess(pid);
  }
  emit();
}

export function getSharedSummary(projectId) {
  return sharedSummaries.get(String(projectId)) || null;
}

export function isSharedProject(projectId) {
  const id = String(projectId);
  if (sharedSummaries.has(id)) return true;
  if (typeof window === "undefined") return false;
  const { pathname, search } = window.location;
  const params = new URLSearchParams(search);
  // Route to the grant-checked read; the hint itself confers no access, so it
  // applies to any project and the server decides.
  return (/^\/RoomDesigner\/?$/i.test(pathname) &&
    params.get("project") === id && params.get("shared") === "1") ||
    sharedReportRequest(id) !== null;
}

// Document generation opens a new page, where the in-memory shared summaries
// are absent. Carry the exact report selection into the existing shared read.
function sharedReportRequest(projectId) {
  if (typeof window === "undefined") return null;
  const { pathname, search } = window.location;
  if (!/^\/(?:RP22(?:Client)?Report|ProposalCentre|ProposalEditor)\/?$/i.test(pathname)) return null;
  const params = new URLSearchParams(search);
  if (params.get("shared") !== "1" || params.get("projectId") !== projectId) return null;
  const versionId = params.get("versionId");
  return versionId ? { versionId } : null;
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
  return String(rec?.version?.id) === String(versionId) ? rec.version : null;
}

// --- Full record fetch (read_shared) ---

// SHARE-02K: the recipient may view any version of a shared project. The chosen
// version is session-only; the server validates it against the exact project.
const viewVersionByProject = new Map();
const savedRevisions = new Map();
export function matchesLatestSave(projectId, versionId, revision) {
  const savedAt = savedRevisions.get(`${projectId}:${versionId}`);
  return Number.isFinite(Date.parse(revision)) && (savedAt === undefined || Date.parse(revision) >= savedAt);
}

export function rememberSharedSaveRevision(projectId, versionId, revision) {
  const savedAt = Date.parse(revision);
  if (!projectId || !versionId || !Number.isFinite(savedAt)) return;
  const key = `${projectId}:${versionId}`;
  savedRevisions.set(key, Math.max(savedAt, savedRevisions.get(key) ?? 0));
}

export function setSharedViewVersion(projectId, versionId) {
  const id = String(projectId);
  const next = versionId ? String(versionId) : null;
  if ((viewVersionByProject.get(id) || null) === next) return;
  engineeringScopes.delete(id);
  if (next) viewVersionByProject.set(id, next);
  else viewVersionByProject.delete(id);
  invalidateSharedRecord(id);
}

export function getSharedViewVersion(projectId) {
  return viewVersionByProject.get(String(projectId)) || null;
}

export function fetchSharedRecord(projectId, { refresh = false, onRead } = {}) {
  const id = String(projectId);
  const requestedVersion = sharedReportRequest(id)?.versionId || viewVersionByProject.get(id) || null;
  const existing = pendingReadShared.get(id);
  if (existing && existing.requestedVersion === requestedVersion) {
    if (!refresh || existing.refresh) return existing.promise;
    // A before-edit reload must begin after any already running passive read.
    const context = readContext;
    return existing.promise.catch(() => null).then(() => {
      if (context !== readContext || requestedVersion !== (sharedReportRequest(id)?.versionId || viewVersionByProject.get(id) || null)) {
        throw new Error("The project selection changed before the refresh.");
      }
      return fetchSharedRecord(id, { refresh: true, onRead });
    });
  }
  if (existing) pendingReadShared.delete(id);
  const cached = sharedRecords.get(id);
  if (!refresh && cached && (!requestedVersion || cached.version?.id === requestedVersion)) return Promise.resolve(cached);
  if (cached) sharedRecords.delete(id);
  const payload = {
    action: "read_shared", project_id: id, correlation_id: newCorrelationId(),
    ...(requestedVersion ? { version_id: requestedVersion } : {}),
  };
  const promise = Promise.resolve()
    .then(async () => {
      onRead?.();
      const isCurrent = () => pendingReadShared.get(id)?.promise === promise;
      try {
        return await invokePilotRequest(base44, payload, { isCurrent });
      } catch (error) {
        const status = httpStatus(error);
        const data = error?.response?.data ?? error?.data;
        if (status !== 503 || (data?.error !== "PILOT_CONFIG_UNAVAILABLE" && data?.rate_limit_scope !== "project_share_reads")) throw error;
        await new Promise((resolve) => setTimeout(resolve, 300));
        if (!isCurrent()) throw error;
        return invokePilotRequest(base44, payload, { isCurrent });
      }
    })
    .then((res) => {
      if (pendingReadShared.get(id)?.promise !== promise) {
        throw new Error("The project selection changed while its saved design was loading.");
      }
      const data = res?.data;
      const design = data?.version?.design_state;
      if (String(data?.project?.id) !== id || String(data?.version?.project_id) !== id ||
          !data?.project?.active_version_id ||
          (requestedVersion ? data.version?.id !== requestedVersion : data.version?.id !== data.project.active_version_id) ||
          !design || typeof design !== "object" || Array.isArray(design) || !Object.keys(design).length) {
        throw new Error("Shared project record unavailable.");
      }
      const savedAt = savedRevisions.get(`${id}:${data.version.id}`);
      if (savedAt !== undefined && !(Date.parse(data.version.updated_date) >= savedAt)) {
        throw new Error("The latest saved design is temporarily unavailable. Retry opening the project.");
      }
      // The viewed version is presented as the project's working version so the
      // normal hydration path loads it; the owner's own active pointer is untouched.
      const project = { ...data.project, active_version_id: data.version.id };
      data.project = project;
      sharedRecords.set(id, { project, version: data.version });
      engineeringScopes.set(id, JSON.stringify([project.account_id, data.version.id, data.version.updated_date]));
      deniedEngineeringScopes.delete(id);
      sharedProjectByVersionId.set(String(data.version.id), id);
      emit();
      return data;
    })
    .catch(error => {
      if ([401, 403].includes(httpStatus(error)) && pendingReadShared.get(id)?.promise === promise) {
        invalidateEngineeringReadAccess(id);
      }
      throw error;
    })
    .finally(() => {
      if (pendingReadShared.get(id)?.promise === promise) pendingReadShared.delete(id);
    });
  pendingReadShared.set(id, { requestedVersion, promise, refresh });
  return promise;
}

export function invalidateSharedRecord(projectId) {
  const id = String(projectId);
  sharedRecords.delete(id);
  pendingReadShared.delete(id);
  engineeringScopes.delete(id);
  emit();
}

// --- List loading (for Projects page) ---

// HEALTH-13A: the list outcome is one of four distinct states, never conflated:
//   ok           - verified retrieval (the list may legitimately be empty)
//   unavailable  - temporary retrieval or access-verification failure; any projects
//                  still held are PREVIOUSLY verified (stale), not newly verified
//   denied       - confirmed access denial: the list is cleared (fail closed)
//   idle         - not yet requested
let listEpoch = 0;
let listState = { status: "idle", stale: false, correlationId: null, epoch: listEpoch, projects: [] };
const LIST_RETRY_DELAYS_MS = [500, 1500];
const LIST_DENIED_STATUSES = new Set([401, 403, 404]);

function setListState(next) {
  listState = { ...listState, availableCards: [], ...next, projects: heldSummaries() };
  emit();
}

export function getSharedListState() {
  return listState;
}

const httpStatus = (err) => err?.response?.status ?? err?.status ?? null;
const heldSummaries = () => [...sharedSummaries.values()];

async function runListLoad(epoch) {
  for (let attempt = 0; ; attempt++) {
    const correlationId = newCorrelationId();
    try {
      const res = await invokePilotRequest(base44, { action: "list", correlation_id: correlationId }, { isCurrent: () => epoch === listEpoch });
      if (epoch !== listEpoch) return;
      const projects = res?.data?.projects;
      if (!Array.isArray(projects)) {
        setListState({ status: "unavailable", stale: sharedSummaries.size > 0, correlationId });
        return heldSummaries();
      }
      setSharedSummaries(projects);
      const cardIds = new Set(Array.isArray(res.data.available_cards) ? res.data.available_cards : []);
      setListState({ status: "ok", stale: false, correlationId,
        availableCards: projects.map(p => p?.id).filter(id => id && cardIds.has(id)) });
      return projects;
    } catch (err) {
      if (epoch !== listEpoch) return;
      const status = httpStatus(err);
      if (LIST_DENIED_STATUSES.has(status)) {
        // Confirmed denial or revocation: nothing previously held may remain.
        setSharedSummaries([]);
        setListState({ status: "denied", stale: false, correlationId });
        return [];
      }
      // Bounded automatic retry for transport failures and 5xx only. A 429 is never
      // retried automatically so the existing rate-limit protections stay in force.
      const retryable = err?.code !== "RATE_LIMIT_WAIT" && err?.name !== "AbortError" && (!status || status >= 500);
      if (retryable && attempt < LIST_RETRY_DELAYS_MS.length) {
        await new Promise((resolve) => setTimeout(resolve, LIST_RETRY_DELAYS_MS[attempt]));
        if (epoch !== listEpoch) return;
        continue;
      }
      setListState({ status: "unavailable", stale: sharedSummaries.size > 0, correlationId });
      return heldSummaries();
    }
  }
}

export function loadSharedSummaries() {
  if (loadingPromise) return loadingPromise;
  const epoch = listEpoch;
  loadingPromise = runListLoad(epoch).finally(() => {
    if (epoch === listEpoch) loadingPromise = null;
  });
  return loadingPromise;
}

export function isSharedListLoaded() {
  return loaded;
}

export function resetSharedListLoaded() {
  loaded = false;
  loadingPromise = null;
  listEpoch++;
  listState = { status: "idle", stale: false, correlationId: null, epoch: listEpoch, projects: [] };
  sharedSummaries.clear();
  sharedRecords.clear();
  sharedProjectByVersionId.clear();
  pendingReadShared.clear();
  viewVersionByProject.clear();
  savedRevisions.clear();
  emit();
}

export function subscribeSharedProjects(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// --- Owner grant status (per-project) ---
// The pilot owner's active sharing grants, shared between ShareControl (which
// checks/sets them per project) and the Projects page (which filters on them).
// A Set tracks project IDs with active grants; a version counter gives
// useSyncExternalStore a stable snapshot that changes when the set changes.

let grantActiveProjects = new Set();
let grantVersion = 0;
const grantListeners = new Set();

export function getGrantActiveVersion() {
  return grantVersion;
}

export function isGrantActive(projectId) {
  return grantActiveProjects.has(String(projectId));
}

export function getGrantActiveProjects() {
  return [...grantActiveProjects];
}

// Projects whose grant state the server has answered for. The Projects page makes
// one status request per owned project and every card reads the answer from here.
let grantKnownProjects = new Set();

export function isGrantKnown(projectId) {
  return grantKnownProjects.has(String(projectId));
}

export function setGrantActiveProject(projectId, active) {
  const id = String(projectId);
  const had = grantActiveProjects.has(id);
  const wasKnown = grantKnownProjects.has(id);
  grantKnownProjects.add(id);
  if (active) grantActiveProjects.add(id);
  else grantActiveProjects.delete(id);
  if (had !== grantActiveProjects.has(id) || !wasKnown) {
    grantVersion++;
    grantListeners.forEach((l) => l());
  }
}

export function subscribeGrantActive(listener) {
  grantListeners.add(listener);
  return () => grantListeners.delete(listener);
}

export function resetGrantActive() {
  grantActiveProjects = new Set();
  grantKnownProjects = new Set();
  grantVersion++;
  grantListeners.forEach((l) => l());
}