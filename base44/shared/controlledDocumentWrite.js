import { admitEngineeringWrite, settleEngineeringWrite } from './sharedEngineeringWriteAdmission.js';
import { DOCUMENT_WRITE, digestOf } from './engineeringWriteOutcome.mjs';
import { resolveDesignContextAccess } from './designContext/designContextAccess.js';
import { contextRevision, readContextRecord } from './designContext/designContextPersistence.js';

export function documentError(status, message) {
  return Object.assign(new Error(message), { status });
}

export async function resolveDocumentAccess(base44, user, body, write = false) {
  const scope = await resolveDesignContextAccess(base44, user, {
    projectId: body.project_id, versionId: body.version_id, write,
    editingEnabled: globalThis.Deno?.env.get('SOUND_PROOF_SHARED_EDITING_ENABLED'),
    editSession: body.editing_session, fence: body.editing_fence,
  });
  if (scope.status) throw documentError(scope.status, scope.error);
  return scope;
}

export async function requireDocumentContext(scope, expected) {
  if (expected == null) return;
  const record = await readContextRecord(scope.entities, scope.project.id, scope.version.id, scope.project.account_id);
  if (contextRevision(record) !== expected) {
    throw documentError(409, 'The saved Design Context changed. Review it before generating again.');
  }
}

// The admission is recorded on the same grant that protects design and engineering
// saves. Ambiguous writes remain pending until the stamped record is read back.
export function writeSharedReportSnapshot(input) {
  return writeSharedDocument({ ...input, entity: 'ReportSnapshot', type: { report_type: 'project' } });
}

export function writeSharedIssuedDocument(input) {
  return writeSharedDocument({ ...input, entity: 'ProjectAssetExport', type: { document_type: input.record.document_type } });
}

export async function writeSharedDocument({ scope, user, body, record, previous, entity, type }) {
  const { shared, entities, project, version } = scope;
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
    await requireDocumentContext(scope, body.context_revision);
  } catch (error) {
    if ((await settleEngineeringWrite(entities, { ...authority, saveId, definitiveNoop: true })).status !== 'settled') {
      throw documentError(409, 'Document write admission needs verification.');
    }
    throw error;
  }
  if (previous) {
    const update = await entities[entity].updateMany(
      { ...identity, id: previous.id, updated_date: previous.updated_date }, { $set: row },
    );
    if (update?.updated === 0) {
      await settleEngineeringWrite(entities, { ...authority, saveId, definitiveNoop: true });
      throw documentError(409, 'The saved report changed. Reopen it before retrying.');
    }
  } else {
    await entities[entity].create(row);
  }
  if ((await settleEngineeringWrite(entities, { ...authority, saveId })).status !== 'settled') {
    throw documentError(409, 'The report write needs verification before another save.');
  }
  const stored = await entities[entity].filter({ ...identity, document_operation_id: saveId }, '-updated_date', 2);
  if (!Array.isArray(stored) || stored.length !== 1) throw documentError(409, 'The saved report could not be read back.');
  return stored[0];
}
