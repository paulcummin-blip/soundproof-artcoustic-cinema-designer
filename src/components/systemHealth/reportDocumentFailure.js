// Browser-side reporting of a genuine issued-document failure (Technical Report, Speaker
// Design, Client Proposal). The browser only names WHAT failed with a fixed code and a
// document kind; the server decides from stored receipts whether the document is in fact
// already issued, so a claim from here can only ever reduce reporting, never inflate it.
//
// documentFailureReport() holds the decision (ack-pending, duplicate and stored-with-a-
// Library-record are never reported); this module only forwards the result. It never
// throws and never changes the export it observes.

import { reportClientFailure } from './clientExperienceMonitor.js';
import { documentFailureDetail, documentFailureReport } from './documentFailureReport.js';

/**
 * @param failure  an identified export-storage failure ({ stage, code, classification, facts })
 * @param issued   the issued-document identity ({ documentType, projectId, versionId, uploadOperationId })
 * @returns the report that was queued, or null when nothing is reportable
 */
export function reportIssuedDocumentFailure(failure, issued = {}, { operation = 'document-issue' } = {}) {
  try {
    const report = documentFailureReport(failure, issued);
    if (!report) return null;
    // Only defined keys are forwarded so an absent id never overrides the page context.
    const scope = {};
    if (issued?.projectId) scope.projectId = issued.projectId;
    if (issued?.versionId) scope.versionId = issued.versionId;
    reportClientFailure({
      code: report.code,
      operation: `${operation}:${failure?.stage || 'unknown'}`,
      documentKind: report.documentKind,
      documentOperationId: issued?.uploadOperationId || null,
      assetRecordCreated: report.assetRecordCreated,
      failureClassification: report.failureClassification,
      // REPORT-08A. The evidence line travels with the incident, so the step, the
      // request that answered, the answer and the receipts are all readable in
      // System Health rather than only in the browser console.
      detail: documentFailureDetail(failure),
      // The status and correlation id are carried as their own fields as well, so
      // the occurrence is filterable by them and not only searchable in the text.
      http_status: Number(failure?.httpStatus) > 0 ? Number(failure.httpStatus) : null,
      correlationId: failure?.correlationId || null,
      ...scope,
    });
    return report;
  } catch {
    return null;
  }
}