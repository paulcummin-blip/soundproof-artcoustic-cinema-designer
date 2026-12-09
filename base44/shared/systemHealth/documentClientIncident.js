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

// Fixed browser codes -> the failing stage. Anything else is not a document failure.
export const DOCUMENT_STAGE_FOR_CODE = Object.freeze({
  DOCUMENT_GENERATION_FAILED: 'generation',
  DOCUMENT_UPLOAD_FAILED: 'upload',
  DOCUMENT_STORAGE_UNCERTAIN: 'storage_uncertain',
  LIBRARY_REGISTRATION_FAILED: 'library_registration',
});

const OPERATION_ID = /^[a-zA-Z0-9:_-]{8,160}$/;
const rows = (page) => (Array.isArray(page) ? page : page?.items || []);

/** True when the durable receipts show this exact document is stored and registered. */
export async function documentAlreadyIssued(service, { operationId, projectId }) {
  if (!OPERATION_ID.test(String(operationId || '')) || !projectId) return false;
  try {
    const found = rows(await service.entities.MonitoredOperation.filter(
      { operation_id: operationId, operation_type: 'report_export', project_id: projectId }, '-started_at', 1,
    ));
    return isDocumentIssued(found[0]);
  } catch {
    // Unreadable receipts never prove issuance; the failure is still reported.
    return false;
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
  const classification = classifyDocumentFailure({
    kind: safeDocumentKind(body.document_kind) || 'client_proposal',
    stage,
    permissionRefused: body.classification === 'permission',
  });
  const actor = actorEvidence({
    originatingAccountId, actingAccountId: user?.account_id, actingUserId: user?.id,
  });
  const result = await recordCollaborationIncident(client, {
    classification, component: 'document_issuance', operation: String(body.operation || 'document-issue').slice(0, 100),
    actor, projectId, versionId, stage, environment,
    groupingScope: `document_issuance:${classification.error_code}`,
    detail,
  });
  return result || { recorded: false, fail_open: true };
}