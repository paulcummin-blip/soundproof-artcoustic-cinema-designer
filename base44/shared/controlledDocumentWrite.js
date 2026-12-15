import { readGrant } from './editingGrantStore.js';
import { selectCanonicalReportSnapshot } from './reportSnapshotCanonical.js';
import { admitEngineeringWrite, settleEngineeringWrite, verifyEditingLease } from './sharedEngineeringWriteAdmission.js';
import { DOCUMENT_WRITE, DOCUMENT_WRITE_ENTITIES, digestOf } from './engineeringWriteOutcome.mjs';
import { resolveDesignContextAccess } from './designContext/designContextAccess.js';
import { contextRevision, readContextRecord } from './designContext/designContextPersistence.js';

export function documentError(status, message) {
  return Object.assign(new Error(message), { status });
}

export async function resolveDocumentAccess(base44, user, body, write = false, { distinguishReadFailure = false } = {}) {
  const scope = await resolveDesignContextAccess(base44, user, {
    projectId: body.project_id, versionId: body.version_id, write,
    editingEnabled: globalThis.Deno?.env.get('SOUND_PROOF_SHARED_EDITING_ENABLED'),
    editSession: body.editing_session, fence: body.editing_fence, distinguishReadFailure,
  });
  if (scope.status) throw Object.assign(documentError(scope.status, scope.error), {upstream_status:scope.upstream_status,retry_after:scope.retry_after,stage:'access'});
  return scope;
}

export async function requireDocumentContext(scope, expected) {
  const record = await readContextRecord(scope.entities, scope.project.id, scope.version.id, scope.project.account_id);
  const revision = contextRevision(record);
  if (expected != null && revision !== expected) {
    throw documentError(409, 'The saved Design Context changed. Review it before generating again.');
  }
  return revision;
}

// The admission is recorded on the same grant that protects design and engineering
// saves. Ambiguous writes remain pending until the stamped record is read back.
export function writeSharedReportSnapshot(input) {
  return writeSharedDocument({ ...input, entity: 'ReportSnapshot', type: { report_type: 'project' } });
}

// STEP-5: an issued-document row is an append-only Project Library record of a PDF that
// is already stored. It is not design or engineering authority, so it takes no admitted
// pending operation: it neither blocks design and ADI saves nor waits for them. It still
// needs the live editing lease (checked now and again immediately before the write), the
// current publication and context checks of the caller, and an unchanged design. The row
// carries its own operation id, so a response lost after the commit is read back by it.
export async function writeSharedIssuedDocument({ scope, user, body, record }) {
  const { shared, entities, project, version } = scope;
  const identity = { project_id: project.id, version_id: version.id, account_id: project.account_id,
    document_type: record.document_type };
  const saveId = crypto.randomUUID();
  const row = { ...record, ...identity, document_operation_id: saveId };
  const lease = { shared, actor: user.id, editSession: body.editing_session, fence: body.editing_fence };
  const requireLease = async () => {
    const live = await verifyEditingLease(entities, lease);
    if (live.status !== 'ok') throw documentError(403, live.code);
  };
  await requireLease();
  const versions = await entities.ProjectVersion.filter({ id: version.id, project_id: project.id,
    account_id: project.account_id }, '-updated_date', 2);
  if (versions.length !== 1 || versions[0].published_fingerprint !== version.published_fingerprint
    || versions[0].updated_date !== version.updated_date) {
    throw documentError(409, 'The design changed before the document write.');
  }
  if (body.context_revision != null) await requireDocumentContext(scope, body.context_revision);
  await requireLease();
  let created = null;
  try {
    created = await entities.ProjectAssetExport.create(row);
  } catch {
    // The SDK may lose the response after committing; the stamped record is the evidence.
  }
  if (created?.id && created.document_operation_id === saveId
    && Object.entries(identity).every(([key, value]) => created[key] === value)) return created;
  const stored = await entities.ProjectAssetExport.filter({ ...identity, document_operation_id: saveId }, '-updated_date', 2);
  if (!Array.isArray(stored) || stored.length !== 1) throw documentError(409, 'The saved document could not be read back.');
  return stored[0];
}

export async function writeSharedDocument({ scope, user, body, record, previous, entity, type }) {
  const { shared, entities, project, version } = scope;
  if (!DOCUMENT_WRITE_ENTITIES.includes(entity) || (entity==='ProposalEdit' && previous)) throw documentError(400, 'Unsupported document record.');

  const identity = { project_id: project.id, version_id: version.id, account_id: project.account_id, ...type };
  if (previous && (Object.entries(identity).some(([key, value]) => previous[key] !== value) || !previous.updated_date)) {
    throw documentError(409, 'The saved report could not be verified.');
  }
  const saveId = crypto.randomUUID();
  const row = { ...record, ...identity, document_operation_id: saveId };
  const write = {
    entity: DOCUMENT_WRITE, cacheEntity: entity, op: previous ? 'update' : 'create',
    projectId: project.id, versionId: version.id, accountId: project.account_id,
    recordId: previous?.id, fields: Object.keys(row), digest: await digestOf(row),
  };
  const authority = { shared, actor: user.id, editSession: body.editing_session, fence: body.editing_fence, write };
  const admission = await admitEngineeringWrite(entities, { ...authority, newSaveId: saveId });
  if (admission.status !== 'ok') {
    throw documentError(admission.code === 'RECOVERY_REQUIRED' ? 409 : 403, admission.code);
  }
  try {
    const versions = await entities.ProjectVersion.filter({ id: version.id, project_id: project.id,
      account_id: project.account_id }, '-updated_date', 2);
    if (versions.length !== 1 || versions[0].published_fingerprint !== version.published_fingerprint
      || versions[0].updated_date !== version.updated_date) {
      throw documentError(409, 'The design changed before the document write.');
    }
    if (body.context_revision != null) await requireDocumentContext(scope, body.context_revision);
    if (!previous && entity === 'ReportSnapshot') {
      const reports = await entities.ReportSnapshot.filter(identity, { limit: 50 });
      const rows = Array.isArray(reports) ? reports : reports?.items;
      if (!Array.isArray(rows) || selectCanonicalReportSnapshot(rows, { reportType: 'project' })) {
        throw documentError(409, 'The saved report changed. Reopen it before retrying.');
      }
    }
    if (!previous && entity === 'Proposal' && record.creation_request_id) {
      const existing = await entities.Proposal.filter({
        ...identity, creation_request_id: record.creation_request_id,
      }, '-created_date', 2);
      if (!Array.isArray(existing) || existing.length) throw documentError(409, 'This proposal request already exists.');
    }
    const grant = await readGrant(entities, shared.grant.id);
    if (!grant?.active || grant.pending?.id !== saveId || grant.holder?.session !== body.editing_session
      || grant.holder?.fence !== body.editing_fence || grant.holder?.actor !== user.id
      || !(grant.holder?.expiresAt > Date.now())) throw documentError(403, 'Editing control expired before the document write.');

  } catch (error) {
    if ((await settleEngineeringWrite(entities, { ...authority, saveId, definitiveNoop: true })).status !== 'settled') {
      throw documentError(409, 'Document write admission needs verification.');
    }
    throw error;
  }
  let noWrite = false;
  try {
    if (previous) {
      const update = await entities[entity].updateMany(
        { ...identity, id: previous.id, updated_date: previous.updated_date }, { $set: row },
      );
      noWrite = update?.updated === 0;
    } else {
      await entities[entity].create(row);
    }
  } catch {
    // The SDK may lose the response after committing. The stamped record is
    // the only evidence of success, so do the same readback as an acknowledged write.
  }
  if (noWrite) {
    if ((await settleEngineeringWrite(entities, { ...authority, saveId, definitiveNoop: true })).status !== 'settled') {
      throw documentError(409, 'Document write admission needs verification.');
    }
    throw documentError(409, 'The saved document changed. Reopen it before retrying.');
  }
  if ((await settleEngineeringWrite(entities, { ...authority, saveId })).status !== 'settled') {
    throw documentError(409, 'The report write needs verification before another save.');
  }
  const stored = await entities[entity].filter({ ...identity, document_operation_id: saveId }, '-updated_date', 2);
  if (!Array.isArray(stored) || stored.length !== 1) throw documentError(409, 'The saved report could not be read back.');
  return stored[0];
}