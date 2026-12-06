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
import { admitEngineeringWrite, settleEngineeringWrite } from './sharedEngineeringWriteAdmission.js';
import { ENGINEERING_WRITE, digestOf, pickFields } from './engineeringWriteOutcome.mjs';
import { readGrant } from './editingGrantStore.js';
import { upstreamFailure } from './sharePilotDiagnostics.js';
import { CACHE_OP_FIELD, CACHE_ACCEPT_FIELD, loadQuarantine, filterEligible, isRowEligible } from './engineeringCacheEligibility.mjs';
import { quarantineAndRelease } from './engineeringCacheQuarantine.js';
import { createCachePhaseRecorder, recordCacheWriteEvent } from './systemHealth/engineeringCachePhases.js';

export const SHARED_ENGINEERING_ENTITIES = {
  ProjectAnalysisCache: { account: true, deny: ['engineering_publications'], queryKeys: [] },
  Stage1PlacementCache: { account: true, deny: [], queryKeys: [], ownerAccess: true, updatableMany: true },
  Stage2PlacementCache: { account: true, deny: [], queryKeys: [], ownerAccess: true, updatableMany: true },
  OptimiserRunHistory: { account: true, deny: [], queryKeys: ['run_id'], deletable: true },
};

// cache_op_id / cache_accepted_op_id are server-owned: a caller can never forge
// an operation identity or acceptance evidence.
const SYSTEM_FIELDS = ['id', 'created_date', 'updated_date', 'created_by_id', 'created_by', 'is_sample', 'cache_op_id', 'cache_accepted_op_id'];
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
    const fields = Array.isArray(body?.fields) && body.fields.length && body.fields.length <= 20
      && body.fields.every((f) => typeof f === 'string' && /^[a-z_]+$/.test(f)) ? body.fields : null;
    // SHARE-02R2: a placement-cache row is eligible only when it is not
    // quarantined. Matching project/version/fingerprint is never enough.
    const placement = spec.ownerAccess === true;
    const pending = placement ? await pendingOperation(entities, ctx, session, projectId, versionId, sharePilotEnabled) : null;
    const pendingId = pending?.id ?? null;
    const pw = pending?.plan?.writes?.length === 1 ? pending.plan.writes[0] : null;
    // A historical (unstamped) unresolved plan is treated like a marker until resolved.
    const implicit = pw && pw.entity === ENGINEERING_WRITE && pw.cacheEntity === name && pw.stamped !== true && pw.digest
      ? [{ operation_id: pending.id, stamped: false, plan_op: pw.op, plan_fields: pw.fields, plan_digest: pw.digest }] : [];
    const quarantines = placement ? [...(await loadQuarantine(entities, identity, name)), ...implicit] : [];
    // Ineligible rows (unaccepted, pending, quarantined) are screened out below, so
    // fetch a few extra candidates so they cannot crowd out an eligible one.
    const fetchLimit = placement ? Math.min(limit + quarantines.length + 10, MAX_LIMIT) : limit;
    // A projection still carries account_id (and the op id) so the screens below hold.
    const found = fields
      ? await table.filter(query, sort, fetchLimit, 0, [...new Set([...fields, 'account_id', ...(placement ? [CACHE_OP_FIELD, CACHE_ACCEPT_FIELD, ...(quarantines.some((q) => q.stamped !== true) ? ['project_id', 'version_id', ...quarantines.flatMap((q) => (Array.isArray(q.plan_fields) ? q.plan_fields.map((p) => String(p).split('.')[0]) : []))] : [])] : [])])])
      : await table.filter(query, sort, fetchLimit);
    const rows = Array.isArray(found) ? found : [];
    // A row stamped with another account is never returned; legacy rows without a
    // stamp are owned through their verified project/version identity.
    const owned = rows.filter((r) => !foreign(r));
    const eligible = await filterEligible(owned, quarantines, pendingId);
    const kept = eligible.slice(0, limit);
    return { status: 200, body: { records: kept, withheld: rows.length - kept.length } };
  }

  // ── Writes ────────────────────────────────────────────────────────────────
  // Validation and scope checks come first, so a refusal never admits anything.
  // SHARE-02Q4A: on a shared or controlled-save version every mutation is admitted
  // through the editing authority (session + fence + live lease + active grant, no
  // other pending operation), performed with its existing conditional predicate,
  // verified from the stored record, then settled. Release and revocation cannot
  // complete while it is unresolved. An ordinary dealer-owned project is untouched.
  const controlled = ctx.via === 'shared' || ctx.controlled;
  // `write` is the admission plan; `perform` runs the mutation and returns
  // { body, noop } where noop means a conditional update matched nothing.
  let write = null;
  let perform = null;
  // SHARE-02R2: placement-cache writes stamp the admitted operation id on the row.
  const stamp = spec.ownerAccess === true;
  const stampPlan = stamp ? { stamped: true } : {};

  if (op === 'create') {
    const data = sanitise(body?.data, spec, scope);
    if (!data) return fail(400, 'INVALID_REQUEST');
    const fields = Object.keys(data);
    write = { entity: ENGINEERING_WRITE, cacheEntity: name, op, ...planScope(scope), fields, digest: await digestOf(pickFields(data, fields)), ...stampPlan };
    perform = async (opId, accept = false) => ({ body: { record: await table.create(stamp ? { ...data, ...stampOf(opId, accept) } : data) } });
  } else if (op === 'update') {
    const id = str(body?.id);
    const data = sanitise(body?.data, spec, scope);
    if (!id || !data) return fail(400, 'INVALID_REQUEST');
    const existing = (await table.filter({ id, ...identity }, '-updated_date', 1))?.[0];
    if (!existing) return fail(404, 'NOT_FOUND');
    if (foreign(existing)) return fail(403, 'FORBIDDEN');
    if (stamp && !(await isRowEligible(existing, await loadQuarantine(entities, identity, name), null, { requireAcceptance: false }))) return fail(409, 'CACHE_RECORD_QUARANTINED');
    delete data.project_id; delete data.version_id; delete data.account_id;
    const fields = Object.keys(data);
    write = { entity: ENGINEERING_WRITE, cacheEntity: name, op, ...planScope(scope), recordId: id, fields, digest: await digestOf(pickFields(data, fields)), ...stampPlan };
    perform = async (opId, accept = false) => ({ body: { record: await table.update(id, stamp ? { ...data, ...stampOf(opId, accept) } : data) } });
  } else if (op === 'update_many') {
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
    if (stamp && !(await isRowEligible(existing, await loadQuarantine(entities, identity, name), null, { requireAcceptance: false }))) return fail(409, 'CACHE_RECORD_QUARANTINED');
    const fields = Object.keys(set);
    write = { entity: ENGINEERING_WRITE, cacheEntity: name, op, ...planScope(scope), recordId: str(q.id), fields, digest: await digestOf(pickFields(set, fields)), ...stampPlan };
    // The caller's own comparison predicate is preserved; only identity is added.
    perform = async (opId, accept = false) => {
      const result = await table.updateMany({ ...q, id: str(q.id), ...identity }, { $set: stamp ? { ...set, ...stampOf(opId, accept) } : set });
      return { body: { result }, noop: result?.updated === 0 };
    };
  } else {
    if (!spec.deletable) return fail(400, 'INVALID_REQUEST');
    const ids = Array.isArray(body?.ids) ? body.ids.map(str).filter(Boolean).slice(0, MAX_DELETE) : [];
    if (!ids.length) return fail(400, 'INVALID_REQUEST');
    const owned = await table.filter({ id: { $in: ids }, ...identity }, '-updated_date', MAX_DELETE);
    const ownedIds = (Array.isArray(owned) ? owned : []).map((r) => r.id);
    if (!ownedIds.length) return { status: 200, body: { deleted: 0 } };
    write = { entity: ENGINEERING_WRITE, cacheEntity: name, op, ...planScope(scope), ids: ownedIds };
    perform = async () => {
      await table.deleteMany({ id: { $in: ownedIds }, ...identity });
      return { body: { deleted: ownedIds.length } };
    };
  }

  // An ordinary uncontrolled write has no settlement step: it is accepted in the same write.
  if (!controlled) return { status: 200, ...(await perform(newSaveId(), true)) };

  if (sharedEditingEnabled !== true) return fail(403, 'EDITING_DISABLED');
  let shared = ctx.shared;
  if (!shared && sharePilotEnabled === true) shared = await authoriseSharedEngineeringRead(entities, session, projectId, versionId);
  if (!shared) return fail(403, 'EDITING_CONTROL_REQUIRED');
  const actor = session.id;
  const control = { editSession: body?.editing_session, fence: body?.editing_fence };
  let admission = await admitEngineeringWrite(entities, { shared, actor, ...control, write, newSaveId: newSaveId() });
  // SHARE-02R2: an unresolved PLACEMENT-CACHE write by this same actor must not
  // block design work. It is made permanently ineligible (durable marker, verified)
  // and only then released. Authoritative saves/publications are never released here.
  if (admission.status !== 'ok' && admission.code === 'RECOVERY_REQUIRED' && stamp) {
    const released = await quarantineAndRelease(entities, { grantId: shared.grant.id, actor });
    if (released.status === 'quarantined') {
      admission = await admitEngineeringWrite(entities, { shared, actor, ...control, write, newSaveId: newSaveId() });
    }
  }
  const diag = { accountId: scope.accountId, projectId, versionId, cacheEntity: name, op, digest: write.digest };
  if (admission.status !== 'ok') {
    const code = admission.code;
    if (['RECOVERY_REQUIRED', 'EDITING_CONFLICT'].includes(code)) {
      await recordCacheWriteEvent(entities, { ...diag, operationId: newSaveId() }, 'admission_denied', { errorCode: code }).catch(() => {});
    }
    return fail(['IN_USE', 'RECOVERY_REQUIRED', 'EDITING_CONFLICT'].includes(code) ? 409 : 403, code);
  }

  const recorder = createCachePhaseRecorder(entities, { ...diag, operationId: admission.saveId });
  recorder.phase('admitted');
  await recorder.open();

  // Resuming an interrupted identical write: if it already landed, settle it and
  // do not write twice.
  if (admission.resumed) {
    const prior = await settleEngineeringWrite(entities, { shared, actor, ...control, saveId: admission.saveId, write, onPhase: (p) => recorder.phase(p) });
    if (prior.status !== 'unverified') {
      if (prior.status === 'settled' && stamp) await acceptCacheOperation(table, identity, admission.saveId);
      await recorder.close(prior.status === 'settled' ? 'completed' : 'failed', { committed: true, errorCode: prior.status === 'settled' ? null : 'SETTLEMENT_UNCERTAIN' });
      return { status: 200, body: { resumed: true, editing_settled: prior.status === 'settled' } };
    }
  }

  let outcome;
  recorder.phase('write_started');
  try {
    outcome = await perform(admission.saveId);
    recorder.phase('write_returned');
  } catch (error) {
    // The mutation may or may not have committed: the admission stays in place.
    recorder.phase('write_rejected');
    await recorder.close('failed', { errorCode: 'WRITE_UNCERTAIN', upstream: upstreamFailure(error) });
    return fail(409, 'WRITE_UNCERTAIN', { save_id: admission.saveId });
  }
  const settled = await settleEngineeringWrite(entities, { shared, actor, ...control, saveId: admission.saveId, write, definitiveNoop: outcome.noop === true, onPhase: (p) => recorder.phase(p) });
  if (settled.status === 'unverified') {
    await recorder.close('failed', { errorCode: 'OUTCOME_UNCERTAIN' });
    return fail(409, 'WRITE_UNVERIFIED', { save_id: admission.saveId });
  }
  if (settled.status === 'settled' && stamp) await acceptCacheOperation(table, identity, admission.saveId);
  await recorder.close(settled.status === 'settled' ? 'completed' : 'failed', { committed: true, errorCode: settled.status === 'settled' ? null : 'SETTLEMENT_UNCERTAIN' });
  return { status: 200, body: { ...outcome.body, editing_settled: settled.status === 'settled' } };
}

// SHARE-02R2: the grant's unresolved operation id, so a row written by an
// operation that is still pending is not used until it settles.
async function pendingOperation(entities, ctx, session, projectId, versionId, sharePilotEnabled) {
  let sh = ctx.shared;
  if (!sh && ctx.controlled && sharePilotEnabled === true) sh = await authoriseSharedEngineeringRead(entities, session, projectId, versionId);
  if (!sh?.grant?.id) return null;
  const grant = await readGrant(entities, sh.grant.id);
  return grant?.pending ?? null;
}

const stampOf = (opId, accept) => (accept ? { [CACHE_OP_FIELD]: opId, [CACHE_ACCEPT_FIELD]: opId } : { [CACHE_OP_FIELD]: opId });

// SHARE-02R3: positive evidence of acceptance, written only after the operation's
// result was verified landed and settled. Best effort: if it fails the row simply
// stays ineligible and the cache is rebuilt, which is always safe.
async function acceptCacheOperation(table, identity, opId) {
  try {
    await table.updateMany({ ...identity, [CACHE_OP_FIELD]: opId }, { $set: { [CACHE_ACCEPT_FIELD]: opId } });
  } catch {
    // leave unaccepted
  }
}

const planScope = (scope) => ({ projectId: scope.projectId, versionId: scope.versionId, accountId: scope.accountId });
const newSaveId = () => (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : `eng-${Date.now()}-${Math.random().toString(36).slice(2)}`);