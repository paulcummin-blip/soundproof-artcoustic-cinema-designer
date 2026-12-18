// Browser-reported document issuance failures (Client Proposal issuance and Project
// Library registration, plus any issued document whose browser step failed).
//
// The browser only names what failed (a fixed code and document kind). Identity,
// ownership and whether the document is already issued are all decided here from
// stored server records, so a claim from the browser can only ever reduce reporting
// (a document that is stored is never reported as failed), never inflate it.

import {
  actorEvidence, classifyDocumentFailure, isDocumentIssued, safeDocumentKind,
} from './collaborationFailurePolicy.js';
import { recordCollaborationIncident } from './collaborationIncident.js';
import { actingUserIdentity, ACTING_USER_SOURCE } from './actingUserIdentity.js';

// Fixed browser codes -> the failing stage. Anything else is not a document failure.
export const DOCUMENT_STAGE_FOR_CODE = Object.freeze({
  DOCUMENT_GENERATION_FAILED: 'generation',
  DOCUMENT_ILLUSTRATION_FAILED: 'illustration_preparation',
  DOCUMENT_UPLOAD_FAILED: 'upload',
  DOCUMENT_STORAGE_UNCERTAIN: 'storage_uncertain',
  LIBRARY_REGISTRATION_FAILED: 'library_registration',
});

const OPERATION_ID = /^[a-zA-Z0-9:_-]{8,160}$/;
const rows = (page) => (Array.isArray(page) ? page : page?.items || []);

/** The stored operation record for this export, or null when it cannot be read. */
export async function readExportOperation(service, { operationId, projectId }) {
  if (!OPERATION_ID.test(String(operationId || '')) || !projectId) return null;
  try {
    const found = rows(await service.entities.MonitoredOperation.filter(
      { operation_id: operationId, operation_type: 'report_export', project_id: projectId }, '-started_at', 1,
    ));
    return found[0] || null;
  } catch {
    return null;
  }
}

/** True when the durable receipts show this exact document is stored and registered. */
export async function documentAlreadyIssued(service, { operationId, projectId }) {
  // Unreadable receipts never prove issuance; the failure is still reported.
  return isDocumentIssued(await readExportOperation(service, { operationId, projectId }));
}

// The browser and the server can both report the one failed upload of the same export
// operation, one as "upload failed" and one as "storage uncertain". They describe the same
// stored-file problem, so the later report joins the open incident the first one created
// (same group, one administrator email, both reports kept as evidence). Generation and Library
// registration failures are different problems and always keep their own groups.
const UPLOAD_FAMILY = new Set(['DOCUMENT_UPLOAD_FAILED', 'DOCUMENT_STORAGE_UNCERTAIN']);

export async function joinOpenDocumentIncident(client, operationId, classification) {
  if (!OPERATION_ID.test(String(operationId || '')) || !UPLOAD_FAMILY.has(classification?.error_code)) return classification;
  try {
    const found = rows(await client.asServiceRole.entities.SystemHealthIncident.filter(
      { operation_id: operationId, component: 'document_issuance', incident_status: { $in: ['open', 'investigating'] } },
      '-last_detected_at', 1,
    ));
    const prior = found[0]?.error_code;
    return prior && UPLOAD_FAMILY.has(prior) ? { ...classification, error_code: prior } : classification;
  } catch {
    // An unreadable incident list never hides a failure; it is simply reported on its own.
    return classification;
  }
}

export async function recordClientDocumentFailure(client, user, {
  code, body = {}, projectId = null, versionId = null, originatingAccountId = null, environment = null, detail = null,
}) {
  const stage = DOCUMENT_STAGE_FOR_CODE[code];
  if (!stage) return { recorded: false, reason: 'not_a_document_failure' };
  // Storage that was in fact completed is not a failure: the Library row exists, or the
  // receipts show the file and record are both stored.
  if (body.asset_record_created === true || await documentAlreadyIssued(client.asServiceRole, { operationId: body.operation_id, projectId })) {
    return { recorded: false, reason: 'already_issued' };
  }
  // The identity stored when the operation started wins over anything the browser repeats now.
  const stored = await readExportOperation(client.asServiceRole, { operationId: body.operation_id, projectId });
  const classification = await joinOpenDocumentIncident(client, body.operation_id, classifyDocumentFailure({
    kind: safeDocumentKind(body.document_kind) || 'client_proposal',
    stage,
    permissionRefused: body.classification === 'permission',
    reason: stage === 'illustration_preparation' ? body.classification : null,
  }));
  const actor = actorEvidence({
    originatingAccountId, actingAccountId: user?.account_id, actingUserId: user?.id,
  });
  const result = await recordCollaborationIncident(client, {
    classification, component: 'document_issuance', operation: String(body.operation || 'document-issue').slice(0, 100),
    actor, projectId, versionId, stage, environment,
    operationId: OPERATION_ID.test(String(body.operation_id || '')) ? body.operation_id : null,
    frontendBuildId: stored?.frontend_build_id || body.frontend_build_id || null,
    sourceRevision: stored?.source_revision || null,
    // Only the authenticated session names the acting user; body.user_id and the like are never read.
    actingUser: actingUserIdentity({ userId: user?.id, accountId: user?.account_id, role: user?.role, source: ACTING_USER_SOURCE.SESSION }),
    groupingScope: `document_issuance:${classification.error_code}`,
    detail,
    exportDiagnostics: stored?.export_diagnostics || null,
  });
  return result || { recorded: false, fail_open: true };
}