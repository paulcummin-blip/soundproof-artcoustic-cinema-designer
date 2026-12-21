// Maps one identified issued-document storage failure to the System Health code that
// names what actually failed. Pure: no network, no DOM.
//
// A failure is reported only when it is a genuine terminal failure:
//   - A typed acknowledgement-pending outcome is a recoverable state that the retry
//     reconciles against the same receipt. It is not reported here; a pending upload that
//     never resolves is caught by the operation watchdog.
//   - A duplicate Library record means the document is already registered and
//     retrievable, so nothing failed.
//   - A stored file with a created Library record is issued.

const STAGE = {
  identity: 'DOCUMENT_GENERATION_FAILED',
  composition: 'DOCUMENT_GENERATION_FAILED',
  capture: 'DOCUMENT_GENERATION_FAILED',
  storage_upload: 'DOCUMENT_UPLOAD_FAILED',
  // REPORT-08A. Reconciling an earlier upload's receipt and reading the stored
  // PDF back to prove it is the captured report are two further steps. Neither
  // one is an upload rejection, and neither proves the file was not stored: what
  // they establish is that storage could not be confirmed.
  storage_reconcile: 'DOCUMENT_STORAGE_UNCERTAIN',
  stored_verification: 'DOCUMENT_STORAGE_UNCERTAIN',
  asset_record: 'LIBRARY_REGISTRATION_FAILED',
};

/** The stages whose failure leaves the stored-file outcome open. */
const UNCERTAIN_STAGES = ['storage_upload', 'storage_reconcile', 'stored_verification', 'asset_record'];

export function documentKindForType(documentType) {
  const type = String(documentType || '');
  if (type === 'proposal' || type === 'comparison') return 'client_proposal';
  if (type === 'speaker_design') return 'speaker_design';
  return 'technical_report';
}

export function documentFailureReport(failure, issued = {}) {
  const code = String(failure?.code || failure?.cause?.code || '');
  if (/ACK_PENDING$/.test(code)) return null;
  const classification = failure?.classification || 'unknown';
  if (classification === 'duplicate') return null;
  if (failure?.facts?.asset_record_created === true) return null;
  let reported = STAGE[failure?.stage] || 'DOCUMENT_STORAGE_UNCERTAIN';
  // A timeout or a lost connection does not prove the write did not land.
  if (classification === 'network' && UNCERTAIN_STAGES.includes(failure?.stage)) {
    reported = 'DOCUMENT_STORAGE_UNCERTAIN';
  }
  return {
    code: reported,
    documentKind: documentKindForType(issued?.documentType),
    assetRecordCreated: false,
    failureClassification: classification,
  };
}

/** One bounded, unquoted field of the evidence line. Never a URL, token or document content. */
function field(value, max = 60) {
  const text = String(value ?? '').replace(/["'`\r\n<>]/g, '').trim().slice(0, max);
  return text || 'unknown';
}

/** A stated yes/no, or "unknown" when the attempt never reported it. */
function state(value) {
  return value === true ? 'yes' : value === false ? 'no' : 'unknown';
}

/**
 * REPORT-08A. The compact evidence line recorded with the incident.
 *
 * System Health keeps 300 characters of this, so it states only what identifies
 * the failure and what the attempt had already achieved: the step, the request
 * that answered, the answer, the receipts and the build. It replaces the previous
 * line, which named the stage and nothing else — which is why an HTTP 409 during
 * reconciliation could not be told apart from a refused upload after the fact.
 */
export function documentFailureDetail(failure) {
  const facts = failure?.facts || {};
  const status = Number(failure?.httpStatus);
  return [
    `Stage ${field(failure?.stage)} (${field(failure?.reasonCode)});`,
    `endpoint ${field(failure?.operation || 'unrecorded')};`,
    `HTTP ${Number.isFinite(status) && status > 0 ? status : 'none'};`,
    `upload ${field(facts.upload_receipt_state || 'unknown')};`,
    `registration ${field(facts.registration_receipt_state || 'unknown')};`,
    `existing asset ${state(facts.existing_asset_found)};`,
    `PDF held ${state(facts.pdf_available_for_recovery)};`,
    `build ${field(facts.frontend_build_id || 'unknown', 40)}.`,
  ].join(' ');
}