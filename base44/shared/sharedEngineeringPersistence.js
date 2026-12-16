import { unpackPlacement } from './placementPacking.js';
import { canonicalStage2Payload, rawStage2Record } from "./stage2SelectedPayload.js";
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
import { admitEngineeringWrite, settleEngineeringWrite, verifyEditingLease } from './sharedEngineeringWriteAdmission.js';
import { ENGINEERING_WRITE, digestOf, pickFields } from './engineeringWriteOutcome.mjs';
import { singleCacheMutation, markCacheReplay, rejectionCode, rejectionReceipt, settleRejectedCache } from './rejectedCacheWrite.js';
import { upstreamFailure } from './sharePilotDiagnostics.js';
import { CACHE_OP_FIELD, CACHE_ACCEPT_FIELD, loadQuarantine, filterEligible, isRowEligible } from './engineeringCacheEligibility.mjs';
import { createCachePhaseRecorder, recordCacheWriteEvent } from './systemHealth/engineeringCachePhases.js';
import {
  prepareEvidence, storeEvidence, loadVerifiedEvidence, publicRef, bytesToBase64, definitiveNotCommitted,
  EvidenceIntegrityError,
} from './stage2EvidenceStorage.js';

export const SHARED_ENGINEERING_ENTITIES = {
  ProjectAnalysisCache: { account: true, deny: ['engineering_publications'], queryKeys: [] },
  Stage1PlacementCache: { account: true, deny: [], queryKeys: [], ownerAccess: true, updatableMany: true },
  // ADI-STORAGE-01: Stage 2 raw transfers are held in private file storage (`evidence`).
  Stage2PlacementCache: { account: true, deny: [], queryKeys: [], ownerAccess: true, updatableMany: true, evidence: true },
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
  if (!project || (!isMasterAdmin && str(ownerAccountId) !== str(project.account_id))) return null;
  const version = await one(entities.ProjectVersion, { id: versionId, project_id: projectId });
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

// A stored reference never leaves the server with its private file URI.
const shapeRow = (row) => (row && row.raw_transfers_ref ? { ...row, raw_transfers_ref: publicRef(row.raw_transfers_ref) } : row);

class EngineeringPrerequisiteUnavailable extends Error {}

async function prerequisite(work) {
  try { return await work(); }
  catch (error) { throw new EngineeringPrerequisiteUnavailable("Engineering prerequisite unavailable", { cause: error }); }
}

// Preserve only safe upstream metadata. A failed read is not a revocation.
function dependencyUnavailable(code, upstream = {}) {
  return fail(503, code, {
    ...(upstream.upstream_status ? { upstream_status: upstream.upstream_status } : {}),
    ...(upstream.upstream_status === 429 ? { rate_limited: true, rate_limit_scope: 'project_share_reads' } : {}),
    ...(upstream.retry_after != null ? { retry_after: upstream.retry_after } : {}),
  });
}

export async function performSharedEngineeringOperation(entities, args) {
  try { return await performEngineeringOperation(entities, args); }
  catch (error) {
    if (error instanceof EngineeringPrerequisiteUnavailable) {
      const upstream = upstreamFailure(error.cause);
      return dependencyUnavailable('ENGINEERING_PREREQUISITE_UNAVAILABLE', upstream);
    }
    throw error;
  }
}

async function performEngineeringOperation(entities, {
  session, body, sharedEditingEnabled, sharePilotEnabled = true, sharePilotUnavailable = false, sharePilotFailure, ownerAccountId, isMasterAdmin = false, storage = null,
  // Optional System Health reporter for failed and recovered controlled writes. It receives
  // verified evidence only and can never change the write or its response.
  onIncident = null,
}) {
  const name = str(body?.entity);
  const spec = SHARED_ENGINEERING_ENTITIES[name];
  const op = str(body?.op);
  const projectId = str(body?.project_id);
  const versionId = str(body?.version_id);
  if (!spec || !['filter', 'create', 'update', 'update_many', 'delete_many', 'read_evidence'].includes(op) || !projectId || !versionId) {
    return fail(400, 'INVALID_REQUEST');
  }
  if (op === 'update_many' && !spec.updatableMany) return fail(400, 'INVALID_REQUEST');
  if (op === 'read_evidence' && !spec.evidence) return fail(400, 'INVALID_REQUEST');

  let ctx = null;
  if (spec.ownerAccess) {
    ctx = await prerequisite(() => resolveOwnerContext(
      entities, { ownerAccountId: ownerAccountId ?? session?.account_id, isMasterAdmin }, projectId, versionId,
    ));
  }
  if (!ctx) {
    if (sharePilotUnavailable) return dependencyUnavailable('EVIDENCE_UNAVAILABLE', sharePilotFailure);
    if (sharePilotEnabled !== true) return fail(403, 'FORBIDDEN');
    let shared;
    try {
      shared = await authoriseSharedEngineeringRead(entities, session, projectId, versionId, { strict: true });
    } catch (error) {
      return dependencyUnavailable('EVIDENCE_UNAVAILABLE', upstreamFailure(error));
    }
    if (!shared) return fail(403, 'FORBIDDEN');
    ctx = { via: 'shared', shared, accountId: shared.pair.owner.account, controlled: true };
  }
  if (ctx.controlled && sharePilotUnavailable) return dependencyUnavailable('ENGINEERING_PREREQUISITE_UNAVAILABLE', sharePilotFailure);
  const scope = { projectId, versionId, accountId: ctx.accountId };
  const identity = { project_id: projectId, version_id: versionId };
  const table = entities[name];
  const foreign = (row) => spec.ownerAccess && str(row?.account_id) && str(row.account_id) !== ctx.accountId;

  // STEP-3: placement caches are replaceable and no longer pass through the grant's
  // pending admission, so reads need no grant lookup. Only historical quarantine
  // markers (and unaccepted historical stamps) still bar a row.
  const eligibilityContext = async () => ({ pendingId: null, quarantines: await loadQuarantine(entities, identity, name) });

  // ADI-STORAGE-01: restore the complete accepted raw-transfer evidence of ONE
  // eligible row. Same owner/collaborator authority as every read above; a revoked
  // collaborator never reaches this line. The private file is re-verified end to end.
  if (op === 'read_evidence') {
    const id = str(body?.id);
    if (!id) return fail(400, 'INVALID_REQUEST');
    const row = (await table.filter({ id, ...identity }, '-updated_date', 1))?.[0];
    if (!row || foreign(row)) return fail(404, 'NOT_FOUND');
    const { pendingId, quarantines } = await eligibilityContext();
    if (!(await isRowEligible(row, quarantines, pendingId))) return fail(409, 'CACHE_RECORD_INELIGIBLE');
    const includeRecord = body?.include_record === true;
    if (includeRecord && (typeof body?.expected_revision !== 'string' || row.updated_date !== body.expected_revision))
      return fail(409, 'CACHE_RECORD_CHANGED');
    const variant = includeRecord ? body?.variant : undefined;
    if (variant !== undefined && variant !== 'canonical' && variant !== 'raw') return fail(400, 'INVALID_REQUEST');
    try {
      const needsFile = !!row.raw_transfers_ref && !(includeRecord && row.raw_transfers);
      const bytes = needsFile ? await loadVerifiedEvidence(storage, row, scope) : null;
      if (variant === 'canonical') return { status: 200, body: await canonicalStage2Payload(await unpackPlacement(row), bytes) };
      const record = variant === 'raw' ? rawStage2Record(row) : shapeRow(includeRecord ? await unpackPlacement(row) : row);
      if (!bytes) return includeRecord ? { status: 200, body: { record } } : fail(404, 'NO_EVIDENCE');
      const ref = row.raw_transfers_ref;
      return { status: 200, body: {
        encoding: 'gzip+base64', payload: bytesToBase64(bytes), sha256: ref.sha256, raw_bytes: ref.raw_bytes,
        entry_count: ref.entry_count, placement_fingerprint: ref.placement_fingerprint, schema_version: ref.schema_version,
        ...(includeRecord ? { record } : {}),
      } };
    } catch (error) {
      if (error instanceof EvidenceIntegrityError && error.code !== 'FILE_UNAVAILABLE') {
        return fail(422, 'EVIDENCE_INVALID', { reason: error.code });
      }
      return fail(503, 'EVIDENCE_UNAVAILABLE');
    }
  }

  if (op === 'filter') {
    // The shared publisher already needs the controlled version, room and
    // live holder. Reuse this request's authorised rows for its read-only check.
    const probe = body.publication_probe === true && ctx.shared?.project.active_version_id === versionId &&
      ctx.shared?.pair.recipient.user === session.id;
    if (probe && (name !== 'ProjectAnalysisCache' || !ctx.shared ||
        sharedEditingEnabled !== true || ctx.shared.pair.editable !== true ||
        ctx.shared.project.controlled_save !== true || ctx.shared.version.controlled_save !== true ||
        !Number.isFinite(Date.parse(ctx.shared.version.updated_date)) ||
        !Number.isFinite(Date.parse(ctx.shared.project.updated_date)))) return fail(409, 'CONTROLLED_SAVE_NOT_READY');
    const query = { ...identity };
    for (const key of spec.queryKeys) if (str(body?.query?.[key])) query[key] = str(body.query[key]);
    const limit = Math.min(Math.max(Number(body?.limit) || 1, 1), MAX_LIMIT);
    const sort = typeof body?.sort === 'string' && /^-?[a-z_]+$/.test(body.sort) ? body.sort : '-updated_date';
    const fields = Array.isArray(body?.fields) && body.fields.length && body.fields.length <= 20
      && body.fields.every((f) => typeof f === 'string' && /^[a-z_][a-z_0-9]*$/.test(f)) ? body.fields : null;
    // SHARE-02R2: a placement-cache row is eligible only when it is not
    // quarantined. Matching project/version/fingerprint is never enough.
    const placement = spec.ownerAccess === true;
    const { pendingId, quarantines } = placement ? await eligibilityContext() : { pendingId: null, quarantines: [] };
    // Ineligible rows (unaccepted, pending, quarantined) are screened out below, so
    // fetch a few extra candidates so they cannot crowd out an eligible one.
    const fetchLimit = placement ? Math.min(limit + quarantines.length + 10, MAX_LIMIT) : limit;
    // A projection still carries account_id (and the op id) so the screens below hold.
    const found = fields
      ? await table.filter(query, sort, fetchLimit, 0, [...new Set([...fields, 'account_id', ...(placement ? [CACHE_OP_FIELD, CACHE_ACCEPT_FIELD, ...(quarantines.some((q) => q.stamped !== true) ? ['project_id', 'version_id', ...quarantines.flatMap((q) => (Array.isArray(q.plan_fields) ? q.plan_fields.map((p) => String(p).split('.')[0]) : []))] : [])] : [])])])
      : await table.filter(query, sort, fetchLimit);
    if (!Array.isArray(found)) return fail(503, 'EVIDENCE_UNAVAILABLE');
    const rows = found;
    // A row stamped with another account is never returned; legacy rows without a
    // stamp are owned through their verified project/version identity.
    const owned = rows.filter((r) => !foreign(r));
    const eligible = await filterEligible(owned, quarantines, pendingId);
    const metadataOnly = name === 'Stage2PlacementCache' && body?.candidate_metadata === true && fields;
    const kept = [];
    for (const row of eligible.slice(0, limit)) {
      const shaped = shapeRow(row);
      kept.push(metadataOnly ? Object.fromEntries(fields.filter(key => Object.hasOwn(shaped, key)).map(key => [key, shaped[key]])) : spec.evidence ? await unpackPlacement(shaped) : shaped);
    }
    let publicationCheck;
    if (probe) {
      const {project, version, grant} = ctx.shared;
      const proof = await prerequisite(() => verifyEditingLease(entities,{
        shared:ctx.shared, actor:session.id, editSession:body.editing_session, fence:body.editing_fence,
      }));
      if (proof.status !== 'ok' || proof.grant.pending || proof.grant.revision !== grant.revision ||
          grant.closing_holder?.expiresAt > Date.now() || grant.awaiting_selection ||
          kept.some(row => row.project_id !== projectId || row.version_id !== versionId ||
            (row.account_id && row.account_id !== ctx.accountId))) return fail(409, 'EDITING_CONTROL_REQUIRED');
      const ds = version.design_state;
      if (!ds || typeof ds !== 'object' || Array.isArray(ds)) return fail(409,'CONTROLLED_SAVE_NOT_READY');
      // Return only the geometry already visible to the authorised designer.
      const {room_width,room_length,room_height} = project;
      const keys = ['seating_positions','screen_front_plane_m','screen_size','rsp_mode',
        'designated_rsp_seat_id','manual_rsp_x_m','manual_rsp_y_m'];
      publicationCheck = {
        project:{id:projectId,room_width,room_length,room_height},
        version:{id:versionId,project_id:projectId,controlled_save:true,updated_date:version.updated_date,
          design_state:Object.fromEntries(keys.filter(k=>Object.hasOwn(ds,k)).map(k=>[k,ds[k]]))},
        active:true,editing_enabled:true,pending:null,
        holder:{fence:proof.grant.holder.fence,expiresAt:proof.grant.holder.expiresAt},
      };
    }
    return { status: 200, body: {
      ...(publicationCheck ? {publication_check:publicationCheck} : {}),
      records: kept, withheld: rows.length - kept.length,
      ...(metadataOnly ? { selection_incomplete: eligible.length > limit || rows.length >= fetchLimit } : {}),
    } };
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
  let priorRow = null;
  let perform = null;
  // STEP-3: Stage 1/2 placement caches are replaceable calculation caches. They need the
  // project authority and the live editing lease, but no admission, pending operation,
  // readback, settlement or acceptance stamp. Authoritative entities keep admission.
  const placement = spec.ownerAccess === true;

  // ADI-STORAGE-01: the evidence file is uploaded and verified INSIDE perform, before
  // the row is written, so the row only ever references a stored, verified file. The
  // plan digest covers `raw_transfers_sha256`, so readback still proves the exact
  // evidence. A new file never overwrites an older one: each write has its own.
  let evidence = null;
  let evidenceFingerprint = null;
  // STEP-3: only a row that references a stored evidence file carries the identity of the
  // write that stored it (cache_op_id, accepted in the same write). That is the binding
  // between the row and its file, not an admission or settlement step.
  const withEvidence = async (data, opId) => {
    if (!evidence) return data;
    return {
      ...data, raw_transfers_ref: await storeEvidence(storage, evidence, { scope, placementFingerprint: evidenceFingerprint, opId }),
      [CACHE_OP_FIELD]: opId, [CACHE_ACCEPT_FIELD]: opId,
    };
  };
  const planFields = (data) => Object.keys(data).filter((k) => k !== 'raw_transfers_ref');

  if (op === 'create') {
    const data = sanitise(body?.data, spec, scope);
    if (!data) return fail(400, 'INVALID_REQUEST');
    if (spec.evidence) {
      // Validate bounded expansion before accepting an encoded bucket.
      try { await unpackPlacement(data); } catch { return fail(400, 'INVALID_EVIDENCE'); }
      const prepared = await prepareEvidence(data);
      if (prepared.error) return fail(400, prepared.error);
      evidence = prepared.evidence;
      evidenceFingerprint = str(data.placement_fingerprint);
      if (evidence && !storage) return fail(503, 'EVIDENCE_STORAGE_UNAVAILABLE');
    }
    const fields = planFields(data);
    write = { entity: ENGINEERING_WRITE, cacheEntity: name, op, ...planScope(scope), fields, digest: await digestOf(pickFields(data, fields)) };
    perform = async (opId, guard) => {
      const record = await withEvidence(data, opId);
      const denied = guard && await guard();
      if (denied) return { denied };
      const created = await table.create(record);
      return { body: { record: shapeRow(created) }, acknowledgement: { record: created } };
    };
  } else if (op === 'update') {
    const id = str(body?.id);
    const data = sanitise(body?.data, spec, scope);
    if (!id || !data) return fail(400, 'INVALID_REQUEST');
    const existing = (await prerequisite(() => table.filter({ id, ...identity }, '-updated_date', 1)))?.[0];
    if (!existing) return fail(404, 'NOT_FOUND');
    if (foreign(existing)) return fail(403, 'FORBIDDEN');
    if (placement && !(await isRowEligible(existing, await prerequisite(() => loadQuarantine(entities, identity, name)), null, { requireAcceptance: false }))) return fail(409, 'CACHE_RECORD_QUARANTINED');
    priorRow = existing;
    delete data.project_id; delete data.version_id; delete data.account_id;
    if (spec.evidence) {
      // The reference must bind to the fingerprint the row will carry after this write.
      if ((data.raw_transfers_gz || data.raw_transfers) && !str(data.placement_fingerprint) && str(existing.placement_fingerprint)) data.placement_fingerprint = existing.placement_fingerprint;
      // Validate bounded expansion before accepting an encoded bucket.
      try { await unpackPlacement(data); } catch { return fail(400, 'INVALID_EVIDENCE'); }
      const prepared = await prepareEvidence(data);
      if (prepared.error) return fail(400, prepared.error);
      evidence = prepared.evidence;
      evidenceFingerprint = str(data.placement_fingerprint);
      if (evidence && !storage) return fail(503, 'EVIDENCE_STORAGE_UNAVAILABLE');
    }
    const fields = planFields(data);
    write = { entity: ENGINEERING_WRITE, cacheEntity: name, op, ...planScope(scope), recordId: id, fields, digest: await digestOf(pickFields(data, fields)) };
    // A full replacement of a historically stamped row clears the old stamp, so the
    // fresh content is not held ineligible by an unaccepted historical operation id.
    const clearStamp = existing[CACHE_OP_FIELD] || existing[CACHE_ACCEPT_FIELD] ? { [CACHE_OP_FIELD]: null, [CACHE_ACCEPT_FIELD]: null } : {};
    perform = async (opId, guard) => {
      const record = await withEvidence(data, opId);
      const denied = guard && await guard();
      if (denied) return { denied };
      // STEP-3: on a controlled project a replacement lands only on the row it was
      // based on. If another session has written it since (handover), the newer
      // evidence is kept and this stale replacement is refused.
      if (placement && controlled) {
        const current = (await table.filter({ id, ...identity }, '-updated_date', 1))?.[0];
        if (!current || current.updated_date !== existing.updated_date) return { denied: { code: 'CACHE_SUPERSEDED' } };
      }
      const updated = await table.update(id, placement && !evidence ? { ...record, ...clearStamp } : record);
      return { body: { record: shapeRow(updated) }, acknowledgement: { record: updated } };
    };
  } else if (op === 'update_many') {
    const q = body?.query;
    const set = body?.update?.$set;
    if (!q || typeof q !== 'object' || !str(q.id) || Object.keys(q).some((k) => k.startsWith('$')) ||
        Object.keys(body?.update || {}).join() !== '$set' ||
        !set || typeof set !== 'object' || !Object.keys(set).length || !Object.keys(set).every(SAFE_SET_KEY)) {
      return fail(400, 'INVALID_REQUEST');
    }
    const existing = (await prerequisite(() => table.filter({ id: str(q.id), ...identity }, '-updated_date', 1)))?.[0];
    if (!existing) return fail(404, 'NOT_FOUND');
    if (foreign(existing)) return fail(403, 'FORBIDDEN');
    if (placement && !(await isRowEligible(existing, await prerequisite(() => loadQuarantine(entities, identity, name)), null, { requireAcceptance: false }))) return fail(409, 'CACHE_RECORD_QUARANTINED');
    const fields = Object.keys(set);
    write = { entity: ENGINEERING_WRITE, cacheEntity: name, op, ...planScope(scope), recordId: str(q.id), fields, digest: await digestOf(pickFields(set, fields)) };
    // The caller's own comparison predicate (record id, fingerprint, current bucket) is
    // preserved, so a superseded cache write matches nothing; only identity is added.
    perform = async (_opId, guard) => {
      const denied = guard && await guard();
      if (denied) return { denied };
      const result = await table.updateMany({ ...q, id: str(q.id), ...identity }, { $set: set });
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

  // Controlled projects: every write, cache or authoritative, needs the shared-editing
  // switch and the project's common authority.
  let shared = null;
  if (controlled) {
    if (sharedEditingEnabled !== true) return fail(403, 'EDITING_DISABLED');
    shared = ctx.shared;
    if (!shared && sharePilotEnabled === true) {
      shared = await prerequisite(() => authoriseSharedEngineeringRead(entities, session, projectId, versionId, { strict: true }));
    }
    if (!shared) return fail(403, 'EDITING_CONTROL_REQUIRED');
  }
  const actor = session.id;
  const control = { editSession: body?.editing_session, fence: body?.editing_fence };
  // The originating dealer owns the project (scope.accountId, stored); the acting account and
  // user come from the verified session. A collaborator's write therefore reports both.
  const report = typeof onIncident === 'function'
    ? (event) => { try { onIncident({ ...event, projectId, versionId, originatingAccountId: scope.accountId || null, actingAccountId: session?.account_id || null, actingUserId: session?.id || null }); } catch { /* reporting only */ } }
    : null;

  // STEP-3: a replaceable placement-cache write is one conditional write. A controlled
  // project additionally needs the current session + fence + live lease (so a stale or
  // superseded session cannot write); it never takes, waits on or leaves a pending
  // operation, so it cannot block design saving or ADI result persistence.
  if (placement) {
    // The lease is verified now and again immediately before the row is mutated (after
    // any evidence upload), so handover, expiry or revocation in between is honoured.
    const guard = async () => {
      if (!controlled) return null;
      const lease = await verifyEditingLease(entities, { shared, actor, ...control });
      return lease.status === 'ok' ? null : lease;
    };
    const refusal = (denied) => fail(['IN_USE', 'RECOVERY_REQUIRED', 'EDITING_CONFLICT', 'CACHE_SUPERSEDED'].includes(denied.code) ? 409 : 403, denied.code);
    const early = await guard();
    if (early) return refusal(early);
    try {
      const result = await perform(newSaveId(), guard);
      if (result.denied) return refusal(result.denied);
      return { status: 200, ...result };
    } catch (error) {
      // Only a failure is recorded (one bounded System Health record, never the payload).
      // A refusal that is certain not to have committed is a clear error; anything else
      // is uncertain, and the replaceable cache is simply rebuilt.
      const refused = definitiveNotCommitted(error);
      const recorder = createCachePhaseRecorder(entities, { accountId: scope.accountId, projectId, versionId, cacheEntity: name, op, digest: write.digest, operationId: newSaveId(), report, replaceable: true });
      recorder.phase('write_rejected');
      await recorder.close('failed', { errorCode: refused || 'WRITE_UNCERTAIN', committed: refused ? false : null, upstream: upstreamFailure(error) });
      if (!refused) return fail(409, 'WRITE_UNCERTAIN');
      return fail(refused === 'RECORD_TOO_LARGE' ? 413 : 502, refused);
    }
  }

  // Authoritative engineering writes (completed bass evidence, run history) keep the
  // full admission, readback and settlement.
  const admission = await admitEngineeringWrite(entities, { shared, actor, ...control, write, newSaveId: newSaveId() });
  const diag = { accountId: scope.accountId, projectId, versionId, cacheEntity: name, op, digest: write.digest };
  if (admission.status !== 'ok') {
    const code = admission.code;
    if (['RECOVERY_REQUIRED', 'EDITING_CONFLICT'].includes(code)) {
      await recordCacheWriteEvent(entities, { ...diag, operationId: newSaveId() }, 'admission_denied', { errorCode: code }).catch(() => {});
    }
    return fail(['IN_USE', 'RECOVERY_REQUIRED', 'EDITING_CONFLICT'].includes(code) ? 409 : 403, code);
  }

  const recording = { ...diag, operationId: admission.saveId, report, replaceable: false };
  const recorder = createCachePhaseRecorder(entities, recording);
  recorder.phase('admitted');
  await recorder.open();

  // Resuming an interrupted identical write: if it already landed, settle it and
  // do not write twice.
  if (admission.resumed) {
    const prior = await settleEngineeringWrite(entities, { shared, actor, ...control, saveId: admission.saveId, write, onPhase: (p) => recorder.phase(p) });
    if (prior.status !== 'unverified') {
      await recorder.close(prior.status === 'settled' ? 'completed' : 'failed', { committed: true, errorCode: prior.status === 'settled' ? null : 'SETTLEMENT_UNCERTAIN', recovered: prior.status === 'settled' });
      return { status: 200, body: { resumed: true, editing_settled: prior.status === 'settled' } };
    }
  }

  if (admission.resumed && singleCacheMutation(write) &&
      !await markCacheReplay(entities, shared.grant.id, admission.saveId, actor, control.editSession, control.fence)) {
    await recorder.close('failed', { errorCode: 'RECOVERY_REQUIRED' });
    return fail(409, 'RECOVERY_REQUIRED');
  }

  let outcome;
  recorder.phase('write_started');
  try {
    outcome = await perform(admission.saveId);
    recorder.phase('write_returned');
  } catch (error) {
    recorder.phase('write_rejected');
    const upstream = upstreamFailure(error);
    const refusal = !admission.resumed && singleCacheMutation(write) && rejectionCode(error, upstream);
    if (refusal) {
      // The single mutation was explicitly refused. Check update targets
      // against the server's pre-write snapshot before ending admission.
      let settled = false;
      recording.rejectionReceipt = rejectionReceipt(write, refusal);
      await recorder.close('failed', { errorCode:refusal, committed:false, upstream });
      try {
        let unchanged = op === 'create';
        if (op === 'update') {
          const rows = await table.filter({ id:write.recordId, ...identity, account_id:scope.accountId }, '-updated_date', 2);
          const row = rows?.[0];
          unchanged = Array.isArray(rows) && rows.length === 1 && row?.id === write.recordId && row.account_id === scope.accountId &&
            row.project_id === projectId && row.version_id === versionId &&
            Number.isFinite(Date.parse(row.updated_date)) && row.updated_date === priorRow.updated_date &&
            await digestOf(pickFields(row, write.fields)) === await digestOf(pickFields(priorRow, write.fields));
        }
        if (unchanged) settled = await settleRejectedCache(entities, shared.grant.id, admission.saveId,
          actor, control.editSession, control.fence, write);
      } catch { /* Leave admission protected for the exact on-demand verifier. */ }
      return fail(refusal === 'CACHE_RATE_LIMITED' ? 429 : 413, refusal,
        { save_id:admission.saveId, editing_settled:settled, upstream });
    }
    await recorder.close('failed', { errorCode: 'WRITE_UNCERTAIN', upstream });
    return fail(409, 'WRITE_UNCERTAIN', { save_id: admission.saveId });
  }
  const settled = await settleEngineeringWrite(entities, { shared, actor, ...control, saveId: admission.saveId, write, definitiveNoop: outcome.noop === true, acknowledgement: outcome.acknowledgement, onPhase: (p) => recorder.phase(p) });
  if (settled.status === 'unverified') {
    await recorder.close('failed', { errorCode: 'OUTCOME_UNCERTAIN' });
    return fail(409, 'WRITE_UNVERIFIED', { save_id: admission.saveId });
  }
  await recorder.close(settled.status === 'settled' ? 'completed' : 'failed', { committed: true, errorCode: settled.status === 'settled' ? null : 'SETTLEMENT_UNCERTAIN' });
  return { status: 200, body: { ...outcome.body, editing_settled: settled.status === 'settled' } };
}

const planScope = (scope) => ({ projectId: scope.projectId, versionId: scope.versionId, accountId: scope.accountId });
const newSaveId = () => (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : `eng-${Date.now()}-${Math.random().toString(36).slice(2)}`);