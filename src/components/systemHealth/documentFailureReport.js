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
  asset_record: 'LIBRARY_REGISTRATION_FAILED',
};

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
  if (classification === 'network' && ['storage_upload', 'asset_record'].includes(failure?.stage)) {
    reported = 'DOCUMENT_STORAGE_UNCERTAIN';
  }
  return {
    code: reported,
    documentKind: documentKindForType(issued?.documentType),
    assetRecordCreated: false,
    failureClassification: classification,
  };
}