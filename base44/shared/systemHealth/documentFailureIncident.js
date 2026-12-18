// System Health reporting for a failed document issuance (Technical Report, Speaker
// Design, Client Proposal). Reads the durable report receipts held on the
// MonitoredOperation so the failure is named by what actually happened:
// generation, upload, uncertain storage or Library registration. A document whose file
// and Library record are both stored is issued and retrievable, so it is never reported.

import {
  actorEvidence, classifyDocumentFailure, deriveDocumentStage, isDocumentIssued,
  safeDocumentKind, safeDocumentStage,
} from './collaborationFailurePolicy.js';
import { recordCollaborationIncident } from './collaborationIncident.js';
import { joinOpenDocumentIncident } from './documentClientIncident.js';
import { actingUserIdentity, ACTING_USER_SOURCE } from './actingUserIdentity.js';

/**
 * @param record   the stored MonitoredOperation (service-role read; verified evidence)
 * @param document { kind, stage, permissionRefused, actingAccountId, actingUserId } from the
 *                 authenticated caller; the kind and stage are validated against fixed lists.
 * @returns {{ issued: true } | { issued: false, reference, classification }}
 */
export async function reportDocumentOperationFailure(serviceClient, record, { errorCode = null, summary = null, document = {}, exportDiagnostics = null } = {}) {
  if (isDocumentIssued(record)) return { issued: true };
  const stage = safeDocumentStage(document.stage) || deriveDocumentStage(record, errorCode);
  const classification = await joinOpenDocumentIncident(serviceClient, record.operation_id, classifyDocumentFailure({
    kind: safeDocumentKind(document.kind) || 'technical_report',
    stage,
    permissionRefused: document.permissionRefused === true,
  }));
  const actor = actorEvidence({
    originatingAccountId: record.account_id,
    actingAccountId: document.actingAccountId,
    actingUserId: document.actingUserId || record.initiated_by,
  });
  const incident = await recordCollaborationIncident(serviceClient, {
    classification, component: 'document_issuance', operation: record.operation_type, actor,
    projectId: record.project_id, versionId: record.version_id, stage,
    operationId: record.operation_id,
    // The artifact identity stored when the operation started, carried unchanged through
    // retry, reconciliation and registration. The acting user comes from the authenticated
    // session when this runs inside one, otherwise from the initiator the backend stored.
    frontendBuildId: record.frontend_build_id || null,
    sourceRevision: record.source_revision || null,
    actingUser: document.actingUserId
      ? actingUserIdentity({ userId: document.actingUserId, accountId: document.actingAccountId, role: document.actingRole, source: ACTING_USER_SOURCE.SESSION })
      : actingUserIdentity({ userId: record.initiated_by, source: ACTING_USER_SOURCE.OPERATION_INITIATOR }),
    groupingScope: `document_issuance:${classification.error_code}`,
    detail: errorCode ? `client_code=${String(errorCode).slice(0, 60)}` : null,
    extra: summary ? `Reported: ${String(summary).slice(0, 160)}` : null,
    // REPORT-04B: whatever timing evidence the export collected before it failed.
    exportDiagnostics: exportDiagnostics || record.export_diagnostics || null,
  });
  return { issued: false, reference: incident?.reference || null, classification };
}