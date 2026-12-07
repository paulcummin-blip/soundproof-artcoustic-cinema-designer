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
import { getSaveMode } from "@/components/state/sharedProjectSave";
import { getSharedReadContext } from "@/components/state/sharedProjectStore";
import { getEditingControlState } from "@/components/state/editingControlStore";

// SHARE-02Q4A: a controlled project admits one engineering write at a time, so a
// session's writes are sent in order, and a write that meets another admitted
// operation (RECOVERY_REQUIRED) is retried briefly rather than silently dropped.
const writeQueues = new Map();
const WRITE_OPS = new Set(["create", "update", "update_many", "delete_many"]);
const errorCode = (e) => e?.response?.data?.error ?? e?.data?.error ?? null;

async function call(entity, op, projectId, versionId, extra) {
  if (!WRITE_OPS.has(op)) return invoke(entity, op, projectId, versionId, extra);
  const send = async () => {
    for (let attempt = 0; ; attempt += 1) {
      try {
        return await invoke(entity, op, projectId, versionId, extra);
      } catch (e) {
        if (errorCode(e) !== "RECOVERY_REQUIRED" || attempt >= 2) throw e;
        await new Promise((resolve) => setTimeout(resolve, 400));
      }
    }
  };
  const key = String(projectId);
  const next = (writeQueues.get(key) || Promise.resolve()).catch(() => {}).then(send);
  writeQueues.set(key, next);
  return next;
}

async function invoke(entity, op, projectId, versionId, extra) {
  const ec = getEditingControlState();
  const holding = ec.status === "editing" && String(ec.projectId) === String(projectId);
  const res = await base44.functions.invoke("sharedEngineeringPersistence", {
    entity, op, project_id: String(projectId), version_id: String(versionId), ...extra,
    ...(holding ? { editing_session: ec.session, editing_fence: ec.fence } : {}),
  });
  const data = res?.data ?? res;
  if (WRITE_OPS.has(op) && data?.editing_settled === false) {
    throw Object.assign(new Error("Engineering write settlement could not be verified."), { code: "WRITE_UNVERIFIED" });
  }
  return data;
}

/**
 * ADI-STORAGE-01: restore the complete accepted evidence file of one eligible cache
 * record through the authorised server operation (owner or active collaborator).
 * The server re-verifies binding and digest; the file URI never reaches the browser.
 */
export async function readEngineeringEvidence(entity, projectId, versionId, recordId) {
  return invoke(entity, "read_evidence", projectId, versionId, { id: recordId });
}

const pendingEvidenceReads = new Map();

// Join only in-flight reads under the same authenticated browser context and
// request authority. The server authorises every new request independently.
function readEngineeringOnce(entity, op, projectId, versionId, extra) {
  const context = getSharedReadContext();
  const control = getEditingControlState();
  const holding = control.status === "editing" && String(control.projectId) === String(projectId);
  const key = JSON.stringify([context, getSaveMode(projectId), projectId, versionId,
    holding ? [control.session, control.fence] : null, entity, op, extra]);
  const existing = context.identity && pendingEvidenceReads.get(key);
  if (existing) return existing;
  const pending = invoke(entity, op, projectId, versionId, extra).then(result => {
    if (getSharedReadContext() !== context) throw new Error("The evidence access context changed.");
    return result;
  }).finally(() => {
    if (pendingEvidenceReads.get(key) === pending) pendingEvidenceReads.delete(key);
  });
  if (context.identity) pendingEvidenceReads.set(key, pending);
  return pending;
}

export function readStage2Candidates(projectId, versionId, fields) {
  return readEngineeringOnce("Stage2PlacementCache", "filter", projectId, versionId, {
    sort: "-updated_date", limit: 5, fields, candidate_metadata: true,
  });
}

export function readStage2Candidate(projectId, versionId, id, revision) {
  return readEngineeringOnce("Stage2PlacementCache", "read_evidence", projectId, versionId, {
    id, include_record: true, expected_revision: revision,
  });
}

function sharedEntity(entity, projectId, defaultVersionId) {
  const scopeOf = (obj) => String(obj?.version_id || defaultVersionId || "");
  return {
    // filter(query, sort|{sort,limit}, limit, skip, fields) -> rows (or {items} for the options form)
    async filter(query = {}, sortOrOptions, limit, _skip, fields) {
      const options = sortOrOptions && typeof sortOrOptions === "object" ? sortOrOptions : null;
      const sort = options ? options.sort : sortOrOptions;
      const max = options ? options.limit : limit;
      const projection = options ? options.fields : fields;
      const read = entity === "Stage1PlacementCache" && Number(max) === 5 && sort === "-updated_date"
        ? readEngineeringOnce : call;
      const data = await read(entity, "filter", projectId, scopeOf(query), {
        query, sort, limit: max, ...(Array.isArray(projection) ? { fields: projection } : {}),
      });
      if (!Array.isArray(data?.records)) throw new Error("Engineering evidence response could not be verified.");
      return options ? { items: data.records } : data.records;
    },
    async create(record) {
      return (await call(entity, "create", projectId, scopeOf(record), { data: record })).record;
    },
    async update(id, record) {
      return (await call(entity, "update", projectId, scopeOf(record), { id, data: record })).record;
    },
    // updateMany(match, {$set}) — the match must name the record id; the server
    // only accepts result-bucket $set keys. Returns the entity's {updated} shape.
    async updateMany(query, update) {
      return (await call(entity, "update_many", projectId, scopeOf(query), { query, update })).result;
    },
    async deleteMany(query) {
      return call(entity, "delete_many", projectId, scopeOf(query), { ids: query?.id?.$in || [] });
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