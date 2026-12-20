/**
 * reportFailureStage.js
 * ---------------------
 * Names WHICH step of a Technical Report export failed, from the stage the
 * storage pipeline already identified, so the same failure is described, reported
 * to System Health and retried consistently.
 *
 * Creating the PDF (identity, composition, capture) and storing it (upload, Library
 * record) are different failures with different retries: a PDF that could not be
 * created is created again from the held composition of the existing saved report;
 * a PDF that exists is stored again, never recreated.
 *
 * Pure: no DOM, no network, no React.
 */

import { describeFit } from '../../library/pageFitEvidence.js';

const PDF_CREATION_STAGES = Object.freeze(['identity', 'composition', 'capture']);

/** True when the PDF itself could not be created (as opposed to stored). */
export function isPdfCreationFailure(failure) {
  return PDF_CREATION_STAGES.includes(failure?.stage);
}

/** True when any failed document in the list failed at PDF creation. */
export function hasPdfCreationFailure(failures) {
  return Array.isArray(failures) && failures.some(isPdfCreationFailure);
}

/** The label of the one retry the failure offers. */
export function retryLabelForFailure(failure) {
  return isPdfCreationFailure(failure) ? 'Retry PDF creation' : 'Retry storage';
}

/**
 * The System Health failure the operation monitor is told about. A PDF-creation
 * failure is a generation failure; every other failure leaves the stage to be read
 * from the durable upload and record receipts, exactly as before.
 */
export function monitorFailureFor(failure, documentKind, fit = null) {
  if (isPdfCreationFailure(failure)) {
    // A page-fit refusal states which page ran over and by how much (content-free), so the
    // operation record itself says why, not only the timing summary beside it.
    const measured = describeFit(fit);
    return {
      error_code: 'EXPORT_FAILED',
      diagnostic_summary: measured ? `PDF creation failed. ${measured}` : 'PDF creation failed.',
      document_kind: documentKind,
      failure_stage: 'generation',
    };
  }
  // Named per document, so a companion failure reads as the Speaker Design's own
  // and never as the Technical Report's.
  const label = documentKind === 'speaker_design' ? 'Speaker Design' : 'Technical Report';
  return { error_code: 'STORAGE_FAILED', diagnostic_summary: `${label} storage incomplete.`, document_kind: documentKind };
}