/**
 * Shared project reads
 * --------------------
 * One session-scoped read per identity. Every caller receives the same promise,
 * value until invalidation. Failed lookups are released after settlement. This prevents React
 * mounts and route transitions from multiplying entity reads.
 */
import { base44 } from "@/api/base44Client";
import { decodeTargetBank } from "../room/bass/targetBankStorage.js";
import { engineeringEntity } from "@/components/state/engineeringEntityAccess";
import {
  isSharedProject,
  isSharedVersion,
  getSharedVersionRecord,
  getSharedProjectIdByVersion,
  getSharedReadContext,
  fetchSharedRecord,
  invalidateSharedRecord,
} from "@/components/state/sharedProjectStore";

const projectReads = new Map();
const versionReads = new Map();
const analysisReads = new Map();
const sharedAnalysisReads = new Map();
let sharedAnalysisContext = null;
const analysisInvalidationListeners = new Map();
export function subscribeProjectAnalysisCacheInvalidation(projectId, versionId, listener) {
  const key = pairKey(projectId, versionId);
  const listeners = analysisInvalidationListeners.get(key) || new Set();
  listeners.add(listener); analysisInvalidationListeners.set(key, listeners);
  return () => { listeners.delete(listener); if (!listeners.size) analysisInvalidationListeners.delete(key); };
}

const counters = {
  Project: 0,
  ProjectVersion: 0,
  ProjectAnalysisCache: 0,
};
const readHistory = [];

const normalise = (value) => String(value || "").trim();
const pairKey = (projectId, versionId) => `${normalise(projectId)}::${normalise(versionId)}`;

function publishCounters() {
  if (typeof window !== "undefined") {
    window.__SP_SHARED_READ_DIAGNOSTICS__ = { ...counters, history: [...readHistory] };
    document.documentElement.dataset.spSharedReads = JSON.stringify({ ...counters, history: readHistory });
  }
}

function singleFlight(map, key, loader, { force = false, forgetFailure = false } = {}) {
  if (!key) return Promise.resolve(null);
  if (force) map.delete(key);
  const existing = map.get(key);
  if (existing) return existing;
  const promise = Promise.resolve().then(loader);
  map.set(key, promise);
  if (forgetFailure || map===projectReads || map===versionReads) {
    promise.catch(() => { if (map.get(key) === promise) map.delete(key); });
  }
  return promise;
}

export function readProjectRecord(projectId, options) {
  const id = normalise(projectId);
  // Shared-project read path: route through the grant-authorised backend
  // function instead of direct entity access (which is account-scoped by
  // RLS and would deny the recipient). The backend revalidates the grant,
  // participant, project identity and version on every call.
  //
  if (isSharedProject(id)) {
    return fetchSharedRecord(id, {
      refresh: options?.forceSharedRefresh === true,
      onRead: () => {
        counters.Project += 1;
        readHistory.push({ entity: "Project", key: id });
        publishCounters();
      },
    }).then(({ project }) => project);
  }
  return singleFlight(projectReads, id, async () => {
    counters.Project += 1;
    readHistory.push({ entity: "Project", key: id });
    publishCounters();
    const rows = await base44.entities.Project.filter({ id }, "-updated_date", 1);
    return Array.isArray(rows) && rows.length ? rows[0] : null;
  }, options);
}

export function readProjectVersionRecord(versionId, options) {
  const id = normalise(versionId);
  // Shared-version read path: return the cached version from the shared
  // record (loaded alongside the project via read_shared). If the version
  // is shared but not yet cached, trigger the full shared record fetch.
  if (isSharedVersion(id)) {
    const force = options?.force === true;
    const cached = getSharedVersionRecord(id);
    if (!force && cached?.id === id) return Promise.resolve(cached);
    const pid = getSharedProjectIdByVersion(id);
    if (pid) {
      return fetchSharedRecord(pid, {
        refresh: force,
        onRead: () => {
          counters.ProjectVersion += 1;
          readHistory.push({ entity: "ProjectVersion", key: id });
          publishCounters();
        },
      }).then(({ version }) => version?.id === id ? version : null);
    }
  }
  return singleFlight(versionReads, id, async () => {
    counters.ProjectVersion += 1;
    readHistory.push({ entity: "ProjectVersion", key: id });
    publishCounters();
    const rows = await base44.entities.ProjectVersion.filter({ id });
    return Array.isArray(rows) && rows.length ? rows[0] : null;
  }, options);
}

export function readProjectAnalysisCacheRecord(projectId, versionId, options) {
  const project = normalise(projectId);
  const version = normalise(versionId);
  const key = pairKey(project, version);
  if (!project || !version) return Promise.resolve(null);
  // A persisted project briefly renders with the unsaved `free` sentinel while
  // its active version is resolving. Reading project::free is guaranteed to be
  // superseded moments later and doubled every cold-open cache read.
  if (project !== "free" && version === "free") return Promise.resolve(null);
  const context = getSharedReadContext();
  const shared = isSharedProject(project);
  if (shared && sharedAnalysisContext !== context) {
    sharedAnalysisReads.clear();
    sharedAnalysisContext = context;
  }
  // Force-only verification has no use for the full RP22 bank or the
  // engineering publication archive. Never serve a partial row to hydration.
  const narrow = options?.force === true && options.authorityOnly === true;
  const load = async () => {
    counters.ProjectAnalysisCache += 1;
    readHistory.push({ entity: "ProjectAnalysisCache", key });
    publishCounters();
    const read = () => engineeringEntity("ProjectAnalysisCache", project, version).filter(
      { project_id: project, version_id: version },
      "-updated_date", 1,
      ...(narrow ? [0, ["id", "project_id", "version_id", "updated_date", "current_fingerprint", "completed_by_fingerprint"]] : []),
    );
    let rows;
    try { rows=await read(); }
    catch(error){
      const status=Number(error?.response?.data?.upstream_status ?? error?.response?.status ?? error?.status);
      const network=!status && (['ERR_NETWORK','ETIMEDOUT','ECONNABORTED'].includes(error?.code)
        || /^(network error|failed to fetch|load failed)$/i.test(error?.message||''));
      if(options?.force || error?.response?.data?.rate_limited === true || (!network && ![408,500,502,503,504].includes(status)))throw error;
      const active=shared?sharedAnalysisReads:analysisReads;
      const before=active.get(key);
      await new Promise(resolve=>setTimeout(resolve,650));
      if(!before || active.get(key)!==before || getSharedReadContext()!==context || shared!==isSharedProject(project))throw error;
      rows=await read();
    }
    // Decode once in the scoped, single-flight read, before any consumer can
    // see the bank. Keep completed authority and publications independent.
    const row = Array.isArray(rows) ? rows[0] : null;
    const bank = row?.target_cache?.packing ? await decodeTargetBank(row.target_cache) : row?.target_cache;
    const activeContext = getSharedReadContext();
    if (shared!==isSharedProject(project) || activeContext.identity !== context.identity || (shared && activeContext !== context) || !Array.isArray(rows)) {
      throw new Error("Bass evidence response could not be verified in the current account.");
    }
    return row && bank !== row.target_cache ? { ...row, target_cache: bank } : row ?? null;
  };
  if (narrow) return load();
  return singleFlight(shared ? sharedAnalysisReads : analysisReads, key, load, { ...options, forgetFailure: true });
}

export function invalidateProjectRead(projectId, versionId) {
  projectReads.delete(normalise(projectId));
  if (versionId) invalidateProjectVersionRead(versionId);
  invalidateSharedRecord(projectId);
}

export function invalidateProjectVersionRead(versionId) {
  versionReads.delete(normalise(versionId));
}

export function invalidateProjectAnalysisCacheRead(projectId, versionId) {
  const key = pairKey(projectId, versionId);
  analysisReads.delete(key);
  sharedAnalysisReads.delete(key);
  for (const listener of analysisInvalidationListeners.get(key) || []) listener();
}

export function getSharedProjectReadDiagnostics() {
  return { ...counters, history: [...readHistory] };
}

// Explicit owned opens start a new design session, even for the same
// project. Keep the browser document, but never reuse the previous version
// pointer, commercial baseline or in-memory plan as authority on entry.
let ownedOpenSequence = 0;
export function getOwnedOpenSequence() { return ownedOpenSequence; }
export function beginOwnedOpen() {
  clearProjectRecordReads();
  ownedOpenSequence += 1;
}

export function clearProjectRecordReads() {
  projectReads.clear();
  versionReads.clear();
  analysisReads.clear();
  sharedAnalysisReads.clear();
}

export function resetSharedProjectReadsForTest() {
  clearProjectRecordReads();
  counters.Project = 0;
  counters.ProjectVersion = 0;
  counters.ProjectAnalysisCache = 0;
  readHistory.length = 0;
  publishCounters();
}