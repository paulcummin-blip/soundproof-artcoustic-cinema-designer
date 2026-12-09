// System Health reporting for a failed retrieval of an issued document (the Project
// Library list and download, and the shared Client Proposal read).
//
// A retrieval failure is reported only when an authorised user genuinely could not get a
// document: a service failure, or a stored document whose upload could not be verified.
// Access restrictions (401/403), rejected requests (400) and a missing document (404) are
// expected. A 404 is reported ONLY when stored evidence shows the document should exist:
// its Library record is present but carries no file reference.
//
// Fail-open and bounded: it never throws, never delays the response (the caller defers it),
// and a loop of failing requests produces at most one record per window.

import { actorEvidence, classifyDocumentRetrievalFailure } from './collaborationFailurePolicy.js';
import { recordCollaborationIncident } from './collaborationIncident.js';
import { createDiagnosticThrottle } from '../sharePilotDiagnostics.js';

const throttle = createDiagnosticThrottle();
const rows = (page) => (Array.isArray(page) ? page : page?.items);

/** Authoritative evidence for a 404: the stored Library record exists but has no file. */
export async function issuedRecordMissingFile(service, scope, recordId) {
  if (!scope?.project?.id || !recordId) return null;
  try {
    const found = rows(await service.entities.ProjectAssetExport.filter(
      { id: recordId, project_id: scope.project.id }, { limit: 2 },
    ));
    if (!Array.isArray(found)) return null;
    return found.length === 1 && !found[0].file_uri ? true : false;
  } catch {
    // Unreadable evidence never proves existence.
    return null;
  }
}

/**
 * @param client  the request's SDK client (the recorder uses its service role)
 * @param details { error, user, scope, operation, body, documentExists }
 *   `scope` is present only once the caller's access was resolved, which is what makes
 *   the caller an authorised reader. `documentExists` may be supplied by the caller.
 */
export async function reportDocumentRetrievalFailure(client, { error, user, scope = null, operation, body = {}, documentExists = null }) {
  try {
    if (!user?.id) return { recorded: false, reason: 'unidentified_caller' };
    const status = Number(error?.status) || 503;
    let exists = documentExists;
    if (status === 404 && exists === null && scope && body.record_id) {
      exists = await issuedRecordMissingFile(client.asServiceRole, scope, body.record_id);
    }
    const classification = classifyDocumentRetrievalFailure({ status, documentExists: exists, authorised: Boolean(scope) });
    if (!classification.genuine) return { recorded: false, reason: 'expected' };
    const projectId = scope?.project?.id || null;
    if (!throttle(`${operation}|${status}|${user.account_id || ''}|${projectId || ''}`)) return { recorded: false, reason: 'throttled' };
    const actor = actorEvidence({
      originatingAccountId: scope?.project?.account_id, actingAccountId: user.account_id, actingUserId: user.id,
    });
    return await recordCollaborationIncident(client, {
      classification, component: 'document_retrieval', operation, actor,
      projectId, versionId: scope?.version?.id || null, stage: `http_${status}`, httpStatus: status,
      groupingScope: `document_retrieval:${operation}:${status}`,
      detail: `status=${status}; record=${body.record_id ? 'requested' : 'list'}.`,
    }) || { recorded: false, fail_open: true };
  } catch {
    return { recorded: false, fail_open: true };
  }
}