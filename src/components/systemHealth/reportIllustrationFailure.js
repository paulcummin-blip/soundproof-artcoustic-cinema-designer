// System Health reporting for a TERMINAL report-illustration failure: the 3D
// illustration could not be prepared, so the Technical Report export never began.
//
// It is named as its own stage (report illustration preparation), never as PDF
// capture, upload or storage. A temporary failure that recovers is never passed
// here, and one failed preparation is reported at most once.
//
// The reporter is injected so this stays pure and testable; the report page passes
// the shared client-experience reporter, which carries the build identity and the
// existing System Health occurrence pathway.

export const ILLUSTRATION_FAILURE_CODE = 'DOCUMENT_ILLUSTRATION_FAILED';
export const ILLUSTRATION_FAILURE_OPERATION = 'document-illustration';

const reported = new Set();

/** The signature that identifies one failed preparation attempt. */
export const illustrationFailureSignature = ({ projectId, versionId, preparationId, failureSeq }) =>
  [projectId, versionId, preparationId, failureSeq].join('::');

/**
 * @returns {boolean} true when an occurrence was sent; false for a duplicate or missing identity.
 */
export function reportIllustrationFailure(
  { projectId, versionId, preparationId, failureSeq = 1, kind = null, attempts = 0, message = null },
  report,
) {
  if (!projectId || !versionId || typeof report !== 'function') return false;
  const signature = illustrationFailureSignature({ projectId, versionId, preparationId, failureSeq });
  if (reported.has(signature)) return false;
  reported.add(signature);
  report({
    code: ILLUSTRATION_FAILURE_CODE,
    operation: `${ILLUSTRATION_FAILURE_OPERATION}:preparation`,
    documentKind: 'technical_report',
    documentOperationId: preparationId || null,
    failureClassification: kind || 'capture_failed',
    projectId,
    versionId,
    reportType: 'project',
    detail: `Report illustration preparation failed (${kind || 'capture_failed'}) after ${attempts} attempt(s). ${message ? String(message).slice(0, 200) : ''}`.trim(),
  });
  return true;
}

/** Test support: forget what was reported. */
export function resetReportedIllustrationFailures() {
  reported.clear();
}