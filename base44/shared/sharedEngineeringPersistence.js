// SHARE-02Q3 + SECURITY-01 — engineering cache persistence.
// One authorised, fenced path for the engineering caches that the Stage 1/2
// optimisers, ADI optimisation run history and the completed bass authority read
// and write.
//
// Access:
//   * Stage 1 / Stage 2 placement caches are service-only entities (no direct
//     user access). The OWNING dealer reaches them here: ownership is read from the
//     stored Project and ProjectVersion, never from a caller-supplied account.
//   * A collaborator on an actively shared project reaches every entity here under
//     the project-level grant (SHARE-02Q1 authority).
//   * Writes to a shared or controlled-save version additionally need current
//     editing control (session + fence + live lease) on the exact project/version.
// Engineering publication stays exclusively in publishEngineering.

import { authoriseSharedEngineeringRead, one } from './sharedProjectAuthority.js';
import { readGrant } from './editingGrantStore.js';

export const SHARED_ENGINEERING_ENTITIES = {
  ProjectAnalysisCache: { account: true, deny: ['engineering_publications'], queryKeys: [] },
  Stage1PlacementCache: { account: true, deny: [], queryKeys: [], ownerAccess: true, updatableMany: true },
  Stage2PlacementCache: { account: true, deny: [], queryKeys: [], ownerAccess: true, updatableMany: true },
  OptimiserRunHistory: { account: true, deny: [], queryKeys: ['run_id'], deletable: true },
};

const SYSTEM_FIELDS = ['id', 'created_date', 'updated_date', 'created_by_id', 'created_by', 'is_sample'];
const MAX_LIMIT = 100;
const MAX_DELETE = 50;
const str = (v) => (typeof v === 'string' ? v.trim() : '');
const fail = (status, error, extra = {}) => ({ status, body: { error, ...extra } });

// A guarded update_many may only set a result bucket or its
// completed_by_fingerprint mirror.
const RESULT_FIELD = /^(one|two|three|four)_sub_result$/;
const MIRROR_FIELD = /^completed_by_fingerprint\..+\.(one|two|three|four)_sub_result$/;
const SAFE_SET_KEY = (k) => RESULT_FIELD.test(k) || (MIRROR_FIELD.test(k) && !k.includes('$'));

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

// SECURITY-01: ownership comes from the stored Project and ProjectVersion. The
// caller's server-resolved account must be the project's account, and the
// version must belong to that project and account. Unresolvable -> null (denied).
export async function resolveOwnerContext(entities, { ownerAccountId, isMasterAdmin }, projectId, versionId) {
  const project = await one(entities.Project, { id: projectId });
  const version = project ? await one(entities.ProjectVersion, { id: versionId, project_id: projectId }) : null;
  if (!project || !version) return null;
  const accountId = str(project.account_id);
  if (!accountId) return null;
  if (str(version.account_id) && str(version.account_id) !== accountId) return null;
  if (!isMasterAdmin && str(ownerAccountId) !== accountId) return null;
  return {
    via: 'owner', project, version, accountId,
    controlled: project.controlled_save === true || version.controlled_save === true,
  };
}

export async function performSharedEngineeringOperation(entities, {
  session, body, sharedEditingEnabled, sharePilotEnabled = true, ownerAccountId, isMasterAdmin = false,
}) {
  const name = str(body?.entity);
  const spec = SHARED_ENGINEERING_ENTITIES[name];
  const op = str(body?.op);
  const projectId = str(body?.project_id);
  const versionId = str(body?.version_id);
  if (!spec || !['filter', 'create', 'update', 'update_many', 'delete_many'].includes(op) || !projectId || !versionId) {
    return fail(400, 'INVALID_REQUEST');
  }
  if (op === 'update_many' && !spec.updatableMany) return fail(400, 'INVALID_REQUEST');

  let ctx = null;
  if (spec.ownerAccess) {
    ctx = await resolveOwnerContext(
      entities, { ownerAccountId: ownerAccountId ?? session?.account_id, isMasterAdmin }, projectId, versionId,
    );
  }
  if (!ctx) {
    if (sharePilotEnabled !== true) return fail(403, 'FORBIDDEN');
    const shared = await authoriseSharedEngineeringRead(entities, session, projectId, versionId);
    if (!shared) return fail(403, 'FORBIDDEN');
    ctx = { via: 'shared', shared, accountId: shared.pair.owner.account, controlled: true };
  }
  const scope = { projectId, versionId, accountId: ctx.accountId };
  const identity = { project_id: projectId, version_id: versionId };
  const table = entities[name];
  const foreign = (row) => spec.ownerAccess && str(row?.account_id) && str(row.account_id) !== ctx.accountId;

  if (op === 'filter') {
    const query = { ...identity };
    for (const key of spec.queryKeys) if (str(body?.query?.[key])) query[key] = str(body.query[key]);
    const limit = Math.min(Math.max(Number(body?.limit) || 1, 1), MAX_LIMIT);
    const sort = typeof body?.sort === 'string' && /^-?[a-z_]+$/.test(body.sort) ? body.sort : '-updated_date';
    const found = await table.filter(query, sort, limit);
    const rows = Array.isArray(found) ? found : [];
    // A row stamped with another account is never returned; legacy rows without a
    // stamp are owned through their verified project/version identity.
    const kept = rows.filter((r) => !foreign(r));
    return { status: 200, body: { records: kept, withheld: rows.length - kept.length } };
  }

  // Writes: a shared collaborator, and the owner of a controlled-save version,
  // must hold live exclusive editing control. Nothing here bypasses it.
  if (ctx.via === 'shared' || ctx.controlled) {
    if (sharedEditingEnabled !== true) return fail(403, 'EDITING_DISABLED');
    let shared = ctx.shared;
    if (!shared && sharePilotEnabled === true) shared = await authoriseSharedEngineeringRead(entities, session, projectId, versionId);
    if (!shared) return fail(403, 'EDITING_CONTROL_REQUIRED');
    const denied = await holdsEditingControl(entities, shared, session.id, body?.editing_session, body?.editing_fence);
    if (denied) return fail(denied === 'IN_USE' ? 409 : 403, denied);
  }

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
    if (foreign(existing)) return fail(403, 'FORBIDDEN');
    delete data.project_id; delete data.version_id; delete data.account_id;
    return { status: 200, body: { record: await table.update(id, data) } };
  }

  if (op === 'update_many') {
    const q = body?.query;
    const set = body?.update?.$set;
    if (!q || typeof q !== 'object' || !str(q.id) || Object.keys(q).some((k) => k.startsWith('$')) ||
        Object.keys(body?.update || {}).join() !== '$set' ||
        !set || typeof set !== 'object' || !Object.keys(set).length || !Object.keys(set).every(SAFE_SET_KEY)) {
      return fail(400, 'INVALID_REQUEST');
    }
    const existing = (await table.filter({ id: str(q.id), ...identity }, '-updated_date', 1))?.[0];
    if (!existing) return fail(404, 'NOT_FOUND');
    if (foreign(existing)) return fail(403, 'FORBIDDEN');
    return { status: 200, body: { result: await table.updateMany({ ...q, id: str(q.id), ...identity }, { $set: set }) } };
  }

  if (!spec.deletable) return fail(400, 'INVALID_REQUEST');
  const ids = Array.isArray(body?.ids) ? body.ids.map(str).filter(Boolean).slice(0, MAX_DELETE) : [];
  if (!ids.length) return fail(400, 'INVALID_REQUEST');
  const owned = await table.filter({ id: { $in: ids }, ...identity }, '-updated_date', MAX_DELETE);
  const ownedIds = (Array.isArray(owned) ? owned : []).map((r) => r.id);
  if (ownedIds.length) await table.deleteMany({ id: { $in: ownedIds }, ...identity });
  return { status: 200, body: { deleted: ownedIds.length } };
}