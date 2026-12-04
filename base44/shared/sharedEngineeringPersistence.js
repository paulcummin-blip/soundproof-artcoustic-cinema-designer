// SHARE-02Q3 — shared engineering persistence.
// One authorised, fenced path for the engineering caches that the Stage 2
// optimiser, ADI optimisation run history and the completed bass authority read
// and write. Reads need an active project-level grant; writes additionally need
// current editing control (session + fence + live lease) on the exact project and
// version. It reuses the SHARE-02Q1 authority and the existing grant store and
// never widens entity permissions. Engineering publication stays exclusively in
// publishEngineering (admission, settlement, recovery).

import { authoriseSharedEngineeringRead } from './sharedProjectAuthority.js';
import { readGrant } from './editingGrantStore.js';

export const SHARED_ENGINEERING_ENTITIES = {
  ProjectAnalysisCache: { account: true, deny: ['engineering_publications'], queryKeys: [] },
  Stage1PlacementCache: { account: false, deny: [], queryKeys: [] },
  Stage2PlacementCache: { account: false, deny: [], queryKeys: [] },
  OptimiserRunHistory: { account: true, deny: [], queryKeys: ['run_id'], deletable: true },
};

const SYSTEM_FIELDS = ['id', 'created_date', 'updated_date', 'created_by_id', 'created_by', 'is_sample'];
const MAX_LIMIT = 100;
const MAX_DELETE = 50;
const str = (v) => (typeof v === 'string' ? v.trim() : '');
const fail = (status, error, extra = {}) => ({ status, body: { error, ...extra } });

function sanitise(data, spec, scope) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  for (const field of spec.deny) if (field in data) return null;
  const out = {};
  for (const [k, v] of Object.entries(data)) if (!SYSTEM_FIELDS.includes(k)) out[k] = v;
  // Identity is always the authorised one, never the request's.
  out.project_id = scope.projectId;
  out.version_id = scope.versionId;
  if (spec.account) out.account_id = scope.accountId;
  return out;
}

// Editing control: the grant record is read fresh; the caller must be the live holder.
async function holdsEditingControl(entities, shared, actor, editSession, fence) {
  if (shared?.pair?.editable !== true) return 'EDITING_DISABLED';
  if (typeof editSession !== 'string' || !editSession || !Number.isInteger(fence)) return 'EDITING_CONTROL_REQUIRED';
  const grant = await readGrant(entities, shared.grant.id);
  if (!grant || !grant.active) return 'EDITING_CONTROL_REQUIRED';
  const h = grant.holder;
  if (!h || h.actor !== actor || h.session !== editSession || h.fence !== fence) {
    return h && h.expiresAt > Date.now() ? 'IN_USE' : 'EDITING_CONTROL_REQUIRED';
  }
  return h.expiresAt > Date.now() ? null : 'EXPIRED';
}

export async function performSharedEngineeringOperation(entities, { session, body, sharedEditingEnabled }) {
  const name = str(body?.entity);
  const spec = SHARED_ENGINEERING_ENTITIES[name];
  const op = str(body?.op);
  const projectId = str(body?.project_id);
  const versionId = str(body?.version_id);
  if (!spec || !['filter', 'create', 'update', 'delete_many'].includes(op) || !projectId || !versionId) {
    return fail(400, 'INVALID_REQUEST');
  }
  const shared = await authoriseSharedEngineeringRead(entities, session, projectId, versionId);
  if (!shared) return fail(403, 'FORBIDDEN');
  const scope = { projectId, versionId, accountId: shared.pair.owner.account };
  const identity = { project_id: projectId, version_id: versionId };
  const table = entities[name];

  if (op === 'filter') {
    const query = { ...identity };
    for (const key of spec.queryKeys) if (str(body?.query?.[key])) query[key] = str(body.query[key]);
    const limit = Math.min(Math.max(Number(body?.limit) || 1, 1), MAX_LIMIT);
    const sort = typeof body?.sort === 'string' && /^-?[a-z_]+$/.test(body.sort) ? body.sort : '-updated_date';
    const rows = await table.filter(query, sort, limit);
    return { status: 200, body: { records: Array.isArray(rows) ? rows : [] } };
  }

  if (sharedEditingEnabled !== true) return fail(403, 'EDITING_DISABLED');
  const denied = await holdsEditingControl(entities, shared, session.id, body?.editing_session, body?.editing_fence);
  if (denied) return fail(denied === 'IN_USE' ? 409 : 403, denied);

  if (op === 'create') {
    const data = sanitise(body?.data, spec, scope);
    if (!data) return fail(400, 'INVALID_REQUEST');
    return { status: 200, body: { record: await table.create(data) } };
  }

  if (op === 'update') {
    const id = str(body?.id);
    const data = sanitise(body?.data, spec, scope);
    if (!id || !data) return fail(400, 'INVALID_REQUEST');
    const existing = (await table.filter({ id, ...identity }, '-updated_date', 1))?.[0];
    if (!existing) return fail(404, 'NOT_FOUND');
    delete data.project_id; delete data.version_id; delete data.account_id;
    return { status: 200, body: { record: await table.update(id, data) } };
  }

  if (!spec.deletable) return fail(400, 'INVALID_REQUEST');
  const ids = Array.isArray(body?.ids) ? body.ids.map(str).filter(Boolean).slice(0, MAX_DELETE) : [];
  if (!ids.length) return fail(400, 'INVALID_REQUEST');
  const owned = await table.filter({ id: { $in: ids }, ...identity }, '-updated_date', MAX_DELETE);
  const ownedIds = (Array.isArray(owned) ? owned : []).map((r) => r.id);
  if (ownedIds.length) await table.deleteMany({ id: { $in: ownedIds }, ...identity });
  return { status: 200, body: { deleted: ownedIds.length } };
}