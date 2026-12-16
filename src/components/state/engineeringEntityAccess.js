// engineeringEntityAccess.js
// SHARE-02Q3: the one place engineering caches (completed bass authority,
// Stage 1/2 placement caches, optimiser run history) choose how they are
// reached. Ordinary dealer-owned projects use the entity directly, exactly as
// before. A shared project (collaborator, or owner while sharing is active)
// goes through the server's authorised sharedEngineeringPersistence operation,
// which checks the grant, the exact project/version and current editing
// control. The adapter mirrors the entity methods the callers already use, so
// their logic is unchanged.

import { base44 } from "@/api/base44Client";
import { coordinateEvidenceRead } from "@/components/state/pilotRequestCoordination";
import { retryAfterMs } from "@/lib/rateLimitCoordination";
import { getSaveMode } from "@/components/state/sharedProjectSave";
import { getSharedReadContext, getEngineeringReadScope, invalidateEngineeringReadAccess, isEngineeringReadDenied } from "@/components/state/sharedProjectStore";
import { getEditingControlState, subscribeEditingControl } from "@/components/state/editingControlStore";

// SHARE-02Q4A: a controlled project admits one AUTHORITATIVE engineering write at a
// time, so those writes are sent in order, and one that meets another admitted
// operation (RECOVERY_REQUIRED) is retried briefly rather than silently dropped.
// STEP-3: replaceable placement-cache writes are never admitted, so they use their
// own queue and a slow background cache write cannot hold up ADI result persistence.
const writeQueues = new Map();
const WRITE_OPS = new Set(["create", "update", "update_many", "delete_many"]);
const errorCode = (e) => e?.response?.data?.error ?? e?.data?.error ?? null;
const isPlacementCache = (entity) => entity === "Stage1PlacementCache" || entity === "Stage2PlacementCache";

async function call(entity, op, projectId, versionId, extra, origin) {
  if (!WRITE_OPS.has(op)) return invoke(entity, op, projectId, versionId, extra);
  const placement = isPlacementCache(entity);
  const initial = getEditingControlState();
  // A verification read can finish after release. Never send its pending
  // cache update under a different session, or as a direct owner write.
  if (origin && (initial.projectId !== origin.projectId || initial.status !== "editing" ||
      initial.session !== origin.session || initial.fence !== origin.fence || initial.expiresAt <= Date.now())) {
    throw Object.assign(new Error("Editing has stopped."), {name:"AbortError"});
  }
  if (getSaveMode(projectId, initial) === "blocked") throw new Error("Saving is paused.");
  // An in-flight read begun before a write cannot verify the outcome of that write.
  const invalidate = () => {
    for (const [key, entry] of evidenceReads) if (entry.projectId === String(projectId)) evidenceReads.delete(key);
  };
  invalidate();
  const send = async () => {
    for (let attempt = 0; ; attempt += 1) {
      try {
        const current = getEditingControlState();
        if (getSaveMode(projectId, current) === "blocked" ||
            (initial.projectId === String(projectId) && (current.projectId !== initial.projectId ||
              current.session !== initial.session || current.fence !== initial.fence))) throw new Error("Saving is paused.");
        try { return await invoke(entity, op, projectId, versionId, extra); }
        finally { invalidate(); }
      } catch (e) {
        if (placement || errorCode(e) !== "RECOVERY_REQUIRED" || attempt >= 2) throw e;
        await new Promise((resolve) => setTimeout(resolve, 400));
      }
    }
  };
  const key = `${placement ? "placement:" : ""}${String(projectId)}`;
  const next = (writeQueues.get(key) || Promise.resolve()).catch(() => {}).then(send);
  writeQueues.set(key, next);
  return next;
}

async function invoke(entity, op, projectId, versionId, extra) {
  const ec = getEditingControlState();
  const holding = ec.status === "editing" && String(ec.projectId) === String(projectId);
  const res = await base44.functions.invoke("sharedEngineeringPersistence", {
    entity, op, project_id: String(projectId), version_id: String(versionId), ...extra,
    ...(holding && WRITE_OPS.has(op) ? { editing_session: ec.session, editing_fence: ec.fence } : {}),
  });
  const data = res?.data ?? res;
  if (WRITE_OPS.has(op) && data?.editing_settled === false) {
    throw Object.assign(new Error("Engineering write settlement could not be verified."), { code: "WRITE_UNVERIFIED" });
  }
  return data;
}

const evidenceReads = new Map();
let currentEvidenceContext = null;

// Optional evidence may wait while a priority renewal is verifying. It does
// not occupy the lease coordinator or change any renewal deadline or retry.
function waitForEditingVerification(projectId) {
  const verifying = () => {
    const state = getEditingControlState();
    return state.projectId === String(projectId) && state.status === "verifying";
  };
  if (!verifying()) return null;
  return new Promise(resolve => {
    const unsubscribe = subscribeEditingControl(() => {
      if (verifying()) return;
      unsubscribe();
      resolve();
    });
  });
}

function readEngineeringOnce(entity, op, projectId, versionId, extra, { retain = false } = {}) {
  const context = getSharedReadContext();
  if (context !== currentEvidenceContext) {
    evidenceReads.clear();
    currentEvidenceContext = context;
  }
  const id = String(projectId);
  const scope = getEngineeringReadScope(id);
  const current = () => getEngineeringReadScope(id) === scope;
  const deny = () => Object.assign(new Error("Engineering evidence access was denied."), { status: 403 });
  if (isEngineeringReadDenied(id)) return Promise.reject(deny());
  for (const [key, entry] of evidenceReads) {
    if (entry.projectId === id && entry.scope !== scope) evidenceReads.delete(key);
  }
  const key = JSON.stringify([scope, id, String(versionId), entity, op, extra]);
  const existing = context.identity && evidenceReads.get(key);
  if (existing) return existing.promise;
  const wait = waitForEditingVerification(id);
  const send = () => {
    if (!current()) throw new Error("The evidence access context changed.");
    return invoke(entity, op, id, versionId, extra);
  };
  const discard = () => { if (evidenceReads.get(key)?.promise === pending) evidenceReads.delete(key); };
  const read = () => coordinateEvidenceRead(send, current);
  // One retry per shared promise. A temporary evidence read failure is
  // recoverable only in this same open design. Never replay a mutation.
  const editor = getEditingControlState();
  const pending = (wait ? wait.then(read) : read()).catch(async error => {
    const data = error?.response?.data ?? error?.data;
    const hint = retryAfterMs(error);
    const sameRead = () => current() && evidenceReads.get(key)?.promise === pending;
    if (!context.identity || !sameRead() || hint >= 15000) throw error;
    const scopedLimit = data?.rate_limited === true && data.rate_limit_scope === 'project_share_reads' && hint != null;
    const sameEditor = () => {
      const live = getEditingControlState();
      return editor.projectId === id && !!editor.session && live.projectId === id &&
        live.session === editor.session && live.fence === editor.fence &&
        live.status === 'editing' && live.expiresAt > Date.now();
    };
    if (!scopedLimit) {
      const status = error?.response?.status ?? error?.status;
      if (!(op === 'read_evidence' || (op === 'filter' && extra?.publication_probe)) ||
          ![500, 502, 503, 504].includes(status) || data?.rate_limited || !sameEditor()) throw error;
      // Wait outside the coordinator so renewal, saving and release can proceed.
      await new Promise(resolve => setTimeout(resolve, Math.max(1200, hint ?? 0)));
      if (!sameRead() || !sameEditor()) throw error;
    }
    return coordinateEvidenceRead(async () => {
      const control = getEditingControlState();
      if (control.projectId === id && control.status === "verifying") throw error;
      if ((!scopedLimit || extra?.publication_probe) && !sameEditor()) throw error;
      return send();
    }, sameRead);
  }).then(result => {
    if (!current()) throw new Error("The evidence access context changed.");
    if (!retain) discard();
    return result;
  }).catch(error => {
    discard();
    if (current() && [401, 403].includes(error?.response?.status ?? error?.status)) invalidateEngineeringReadAccess(id);
    throw error;
  });
  if (context.identity) evidenceReads.set(key, { projectId: id, scope, promise: pending });
  return pending;
}

// Use the same throttled, scope-checked evidence queue as a fresh bass read.
// No results retained. An older server can still return the ordinary filter.
export async function sharedPublicationProbe(projectId, versionId, control) {
  const context = getSharedReadContext();
  const result = await readEngineeringOnce("ProjectAnalysisCache", "filter", projectId, versionId, {
    publication_probe:true, editing_session:control.session, editing_fence:control.fence,
    sort:"-updated_date", limit:1, fields:["id","project_id","version_id","updated_date","current_fingerprint","completed_by_fingerprint"],
  });
  const current = getEditingControlState();
  if (getSharedReadContext() !== context || current.projectId !== String(projectId) ||
      current.session !== control.session || current.fence !== control.fence ||
      current.status !== "editing" || !(current.expiresAt > Date.now()) || !Array.isArray(result.records))
    throw new Error("Shared evidence verification was interrupted.");
  return {record:result.records[0], check:result.publication_check};
}

export function readStage2Candidates(projectId, versionId, fields) {
  return readEngineeringOnce("Stage2PlacementCache", "filter", projectId, versionId, {
    sort: "-updated_date", limit: 5, fields, candidate_metadata: true,
  });
}

export function readStage2Candidate(projectId, versionId, id, revision, variant) {
  return readEngineeringOnce("Stage2PlacementCache", "read_evidence", projectId, versionId, {
    id, include_record: true, expected_revision: revision, variant,
  }, { retain: variant === "canonical" });
}

function sharedEntity(entity, projectId, defaultVersionId) {
  const control = getEditingControlState();
  const origin = control.projectId === String(projectId) && control.status === "editing"
    ? { projectId:control.projectId, session:control.session, fence:control.fence } : null;
  const scopeOf = (obj) => String(obj?.version_id || defaultVersionId || "");
  return {
    // filter(query, sort|{sort,limit}, limit, skip, fields) -> rows (or {items} for the options form)
    async filter(query = {}, sortOrOptions, limit, _skip, fields) {
      const options = sortOrOptions && typeof sortOrOptions === "object" ? sortOrOptions : null;
      const sort = options ? options.sort : sortOrOptions;
      const max = options ? options.limit : limit;
      const projection = options ? options.fields : fields;
      const data = await readEngineeringOnce(entity, "filter", projectId, scopeOf(query), {
        query, sort, limit: max, ...(Array.isArray(projection) ? { fields: projection } : {}),
      });
      if (!Array.isArray(data?.records)) throw new Error("Engineering evidence response could not be verified.");
      return options ? { items: data.records } : data.records;
    },
    async create(record) {
      return (await call(entity, "create", projectId, scopeOf(record), { data: record }, origin)).record;
    },
    async update(id, record) {
      return (await call(entity, "update", projectId, scopeOf(record), { id, data: record }, origin)).record;
    },
    // updateMany(match, {$set}) — the match must name the record id; the server
    // only accepts result-bucket $set keys. Returns the entity's {updated} shape.
    async updateMany(query, update) {
      return (await call(entity, "update_many", projectId, scopeOf(query), { query, update }, origin)).result;
    },
    async deleteMany(query) {
      return call(entity, "delete_many", projectId, scopeOf(query), { ids: query?.id?.$in || [] }, origin);
    },
  };
}

/**
 * @param {string} name  entity name (ProjectAnalysisCache, Stage1PlacementCache,
 *                       Stage2PlacementCache, OptimiserRunHistory)
 * @param {string} projectId
 * @param {string} versionId the exact version; used when a call carries no version_id
 */
export function engineeringEntity(name, projectId, versionId) {
  // SECURITY-01: the placement caches are service-only; every caller, owner or
  // collaborator, goes through the authorised server operation.
  const serviceOnly = name === "Stage1PlacementCache" || name === "Stage2PlacementCache";
  if (!serviceOnly && getSaveMode(projectId) === "direct") return base44.entities[name];
  return sharedEntity(name, projectId, versionId);
}