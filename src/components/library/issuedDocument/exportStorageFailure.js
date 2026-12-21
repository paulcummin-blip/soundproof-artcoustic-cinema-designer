/**
 * exportStorageFailure.js
 * -----------------------
 * Identifies WHERE an issued-document storage attempt failed, and states the
 * real reason to the designer.
 *
 * PDF export and Project Library storage are two separate outcomes. The export
 * prints from a window the app owns; the Library copy is captured and uploaded
 * afterwards, in the background. When that second outcome fails, the designer is
 * told which step failed and what it said — never a generic "export again" that
 * cannot address the failure.
 *
 * Pure: no DOM, no network, no React. The caller supplies whatever it caught.
 */

export const EXPORT_STORAGE_STAGE = Object.freeze({
  IDENTITY: 'identity',
  COMPOSITION: 'composition',
  CAPTURE: 'capture',
  STORAGE_UPLOAD: 'storage_upload',
  // REPORT-08A. Reconciling the outcome of an earlier upload is its own step: an
  // upload whose acknowledgement was lost is NOT a rejected upload, and calling it
  // one hid the real question (did the file land?) behind the wrong answer.
  STORAGE_RECONCILE: 'storage_reconcile',
  // Reading the stored PDF back to prove it is the document that was captured.
  STORED_VERIFICATION: 'stored_verification',
  ASSET_RECORD: 'asset_record',
  UNKNOWN: 'unknown',
});

/** The step, said plainly. Used in the diagnostic log and in the toast. */
export const EXPORT_STORAGE_STAGE_LABEL = Object.freeze({
  identity: 'Export identity',
  composition: 'Print composition',
  capture: 'PDF capture',
  storage_upload: 'File upload',
  storage_reconcile: 'Upload reconciliation',
  stored_verification: 'Stored PDF verification',
  asset_record: 'Project Library record',
  unknown: 'Unknown step',
});

export const EXPORT_STORAGE_REASON = Object.freeze({
  MISSING_IDENTITY: 'Project/version id was missing.',
  COMPOSITION_UNAVAILABLE: 'The print composition was not available to capture.',
  CAPTURE_FAILED: 'The exported PDF could not be captured page-for-page.',
  UPLOAD_FAILED: 'Storage upload failed.',
  UPLOAD_TOO_LARGE: 'The exported PDF is too large to store.',
  UPLOAD_TIMEOUT: 'The upload timed out.',
  UPLOAD_UNREACHABLE: 'The storage service could not be reached.',
  UPLOAD_PERMISSION: 'Permission denied while storing the export.',
  RECORD_FAILED: 'Project Library asset record could not be created.',
  RECORD_INVALID: 'The Project Library record was rejected as invalid by storage.',
  RECORD_PERMISSION: 'Permission denied while creating the Project Library record.',
  RECORD_DUPLICATE: 'An export for this version already exists.',
  // REPORT-08A. The three outcomes that used to be reported as "upload failed"
  // even though nothing rejected the upload.
  UPLOAD_UNCONFIRMED: 'The upload could not be confirmed. The completed PDF is held and the same upload is checked on retry.',
  UPLOAD_RECONCILE_FAILED: 'The earlier upload could not be reconciled, so nothing was stored again.',
  VERIFY_FAILED: 'The stored PDF could not be verified against the captured report.',
  UNKNOWN: 'Storage failed for an unknown reason. Check the export log.',
});

/**
 * The compact notice a storage failure is reported in.
 *
 * The notice is deliberately small: one short line, the reason in plain words,
 * and the actions. The technical diagnostic is NEVER part of the notice body —
 * it lives behind the "TECHNICAL DETAIL" disclosure inside the actions, closed
 * until the reader opens it, so a failure that stays on screen until it is
 * dismissed does not take over the screen while it is read.
 */
export const STORAGE_NOTICE_CLASS = 'items-start gap-1 p-3 pr-8 text-sm bg-destructive/10 border-destructive/40 text-foreground';

/** The notice options for one storage failure. Presentation only. */
export function buildStorageNotice({ title = null, reason = null, duration = null } = {}) {
  return {
    title: title || EXPORT_STORAGE_REASON.UNKNOWN,
    description: reason || EXPORT_STORAGE_REASON.UNKNOWN,
    variant: 'destructive',
    className: STORAGE_NOTICE_CLASS,
    ...(duration ? { duration } : {}),
  };
}

/** How a retry can proceed, and what the button offering it says. */
export const RETRY_LABEL = Object.freeze({
  store_blob: 'Retry storing in Project Library',
  regenerate: 'Retry export and store',
});

export const RETRY_UNAVAILABLE_REASON =
  'This export is no longer held, so it cannot be stored. Export the document again to store a copy.';

/**
 * What kind of rejection came back. Read from the status and the message the
 * backend actually returned — never assumed, and never from what the record
 * happened to contain. "Unclassified" is an honest answer.
 */
export const STORAGE_FAILURE_CLASSIFICATION = Object.freeze({
  PERMISSION: 'permission',
  SCHEMA_VALIDATION: 'schema_validation',
  DUPLICATE: 'duplicate',
  NETWORK: 'network',
  STORAGE: 'storage',
  UNKNOWN: 'unknown',
});

export const STORAGE_FAILURE_CLASSIFICATION_LABEL = Object.freeze({
  [STORAGE_FAILURE_CLASSIFICATION.PERMISSION]: 'Permission rejection',
  [STORAGE_FAILURE_CLASSIFICATION.SCHEMA_VALIDATION]: 'Schema / validation rejection',
  [STORAGE_FAILURE_CLASSIFICATION.DUPLICATE]: 'Duplicate / conflict rejection',
  [STORAGE_FAILURE_CLASSIFICATION.NETWORK]: 'Network or timeout failure',
  [STORAGE_FAILURE_CLASSIFICATION.STORAGE]: 'Storage service rejection',
  [STORAGE_FAILURE_CLASSIFICATION.UNKNOWN]: 'Unclassified backend rejection',
});

export class ExportStorageError extends Error {
  constructor({
    stage = EXPORT_STORAGE_STAGE.UNKNOWN,
    reason = EXPORT_STORAGE_REASON.UNKNOWN,
    reasonCode = 'unknown',
    detail = null,
    storagePath = null,
    partial = 'none',
    cause = null,
    exportId = null,
    // Diagnostics only. None of it decides anything about the failure, the
    // retry, or whether a Library record is written.
    operation = null,
    classification = STORAGE_FAILURE_CLASSIFICATION.UNKNOWN,
    backendCode = null,
    backendMessage = null,
    attemptKind = 'initial',
    facts = null,
    // REPORT-08A. Which request failed and what it answered, so a future failure
    // can be attributed to one endpoint instead of a whole stage. All optional:
    // an absent value is recorded as unknown, never guessed.
    httpStatus = null,
    correlationId = null,
    exportRunId = null,
  } = {}) {
    super(reason);
    this.name = 'ExportStorageError';
    this.stage = stage;
    this.reason = reason;
    this.reasonCode = reasonCode;
    this.detail = detail;
    this.storagePath = storagePath;
    this.partial = partial;
    this.exportId = exportId;
    this.cause = cause;
    this.operation = operation;
    this.classification = classification;
    // The exact rejection: the code the backend returned, and its own message
    // in full. Kept verbatim so a failure can be read back, not paraphrased.
    this.backendCode = backendCode;
    this.backendMessage = backendMessage;
    this.attemptKind = attemptKind;
    this.facts = facts && typeof facts === 'object' ? facts : null;
    this.httpStatus = Number.isFinite(Number(httpStatus)) && Number(httpStatus) > 0 ? Number(httpStatus) : null;
    this.correlationId = correlationId ? String(correlationId).slice(0, 100) : null;
    this.exportRunId = exportRunId ? String(exportRunId).slice(0, 60) : null;
  }
}

export function isExportStorageError(error) {
  return error instanceof ExportStorageError;
}

/** Whatever was thrown, read as an identified storage failure. */
export function asExportStorageError(error) {
  if (isExportStorageError(error)) return error;
  const detail = error ? String(error.message || error).slice(0, 400) : null;
  return new ExportStorageError({
    stage: EXPORT_STORAGE_STAGE.UNKNOWN,
    reasonCode: 'unknown',
    reason: EXPORT_STORAGE_REASON.UNKNOWN,
    detail,
    cause: error || null,
  });
}

/** HTTP status off whatever the SDK threw, when it carries one. */
function statusOf(error) {
  const candidate = error?.status
    ?? error?.statusCode
    ?? error?.response?.status
    ?? error?.cause?.status;
  const status = Number(candidate);
  return Number.isFinite(status) && status > 0 ? status : null;
}

function textOf(error) {
  if (!error) return '';
  return String(error.message || error).toLowerCase();
}

/**
 * The code the backend rejected with, as the SDK surfaced it: a status, or a
 * code the response carried. Never invented — null when nothing reported one.
 */
export function backendErrorCode(error) {
  const code = error?.code
    ?? error?.errorCode
    ?? error?.response?.data?.code
    ?? error?.response?.data?.error
    ?? error?.data?.code
    ?? error?.data?.error;
  if (code !== null && code !== undefined && String(code).trim() !== '') return String(code);
  const status = statusOf(error);
  return status ? String(status) : null;
}

/** The backend's own message, in full and unedited. Null when none came back. */
export function backendErrorMessage(error) {
  if (!error) return null;
  const message = error?.response?.data?.message
    ?? error?.response?.data?.error
    ?? error?.data?.message
    ?? error?.error_message
    ?? error?.message
    ?? (typeof error === 'string' ? error : null);
  if (message === null || message === undefined || String(message).trim() === '') return null;
  return String(message);
}

/** Classify a failed file upload: too large, refused, timed out, unreachable. */
export function classifyUploadFailure(error) {
  const status = statusOf(error);
  const text = textOf(error);

  if (status === 413 || /too large|payload too large|exceeds|maximum size|file size/.test(text)) {
    return {
      reasonCode: 'upload_too_large',
      reason: EXPORT_STORAGE_REASON.UPLOAD_TOO_LARGE,
      classification: STORAGE_FAILURE_CLASSIFICATION.STORAGE,
      httpStatus: status,
    };
  }
  if (status === 401 || status === 403 || /permission|denied|unauthor|forbidden/.test(text)) {
    return {
      reasonCode: 'upload_permission',
      reason: EXPORT_STORAGE_REASON.UPLOAD_PERMISSION,
      classification: STORAGE_FAILURE_CLASSIFICATION.PERMISSION,
      httpStatus: status,
    };
  }
  if (status === 408 || status === 504 || /timed?\s?out|timeout|aborted|abort/.test(text)) {
    return {
      reasonCode: 'upload_timeout',
      reason: EXPORT_STORAGE_REASON.UPLOAD_TIMEOUT,
      classification: STORAGE_FAILURE_CLASSIFICATION.NETWORK,
      httpStatus: status,
    };
  }
  if (/failed to fetch|networkerror|network error|econnreset|enotfound|offline/.test(text)) {
    return {
      reasonCode: 'upload_unreachable',
      reason: EXPORT_STORAGE_REASON.UPLOAD_UNREACHABLE,
      classification: STORAGE_FAILURE_CLASSIFICATION.NETWORK,
      httpStatus: status,
    };
  }
  // REPORT-08A. An explicit status IS a rejection by the upload endpoint, whatever
  // it says. No status and no recognisable refusal means the upload's outcome is
  // simply unconfirmed — a lost acknowledgement, not a refused file — and that is
  // reported as the different thing it is.
  if (!status) {
    return {
      reasonCode: 'upload_unconfirmed',
      reason: EXPORT_STORAGE_REASON.UPLOAD_UNCONFIRMED,
      classification: STORAGE_FAILURE_CLASSIFICATION.NETWORK,
      httpStatus: null,
    };
  }
  return {
    reasonCode: 'upload_rejected',
    reason: EXPORT_STORAGE_REASON.UPLOAD_FAILED,
    classification: STORAGE_FAILURE_CLASSIFICATION.STORAGE,
    httpStatus: status,
  };
}

/**
 * Classify a failed Project Library row insert from the rejection itself: a
 * conflict, a permission rejection, an invalid record, or nothing recognisable.
 * The class is stated, never assumed — a rejection that names nothing is
 * reported as unclassified rather than blamed on a field.
 */
export function classifyRecordFailure(error) {
  const status = statusOf(error);
  const text = textOf(error);

  if (status === 409 || /duplicate|already exists|conflict/.test(text)) {
    return {
      reasonCode: 'record_duplicate',
      reason: EXPORT_STORAGE_REASON.RECORD_DUPLICATE,
      classification: STORAGE_FAILURE_CLASSIFICATION.DUPLICATE,
    };
  }
  if (status === 401 || status === 403 || /permission|denied|unauthor|forbidden|not allowed/.test(text)) {
    return {
      reasonCode: 'record_permission',
      reason: EXPORT_STORAGE_REASON.RECORD_PERMISSION,
      classification: STORAGE_FAILURE_CLASSIFICATION.PERMISSION,
    };
  }
  if (status === 400 || status === 422 || /invalid|validation|schema|required|must be|malformed|unexpected field/.test(text)) {
    return {
      reasonCode: 'record_schema',
      reason: EXPORT_STORAGE_REASON.RECORD_INVALID,
      classification: STORAGE_FAILURE_CLASSIFICATION.SCHEMA_VALIDATION,
    };
  }
  return {
    reasonCode: 'record_failed',
    reason: EXPORT_STORAGE_REASON.RECORD_FAILED,
    classification: STORAGE_FAILURE_CLASSIFICATION.UNKNOWN,
  };
}

/**
 * The failure of the Project Library record step, with everything the technical
 * detail needs to state the rejection exactly: the operation that was attempted,
 * the code and message the backend returned, the class of rejection, and what
 * the attempt had already achieved — the private upload had landed and returned
 * a path; no asset record exists.
 *
 * Pure and side-effect free: it builds the failure, and nothing else.
 */
export function buildAssetRecordFailure({ error, issued = {}, fileUri = null, attemptKind = 'initial' } = {}) {
  const classified = classifyRecordFailure(error);
  const supplied = issued?.accountId;
  const accountIdEmpty = supplied === null
    || supplied === undefined
    || String(supplied).trim() === '';
  const message = backendErrorMessage(error);

  return new ExportStorageError({
    stage: EXPORT_STORAGE_STAGE.ASSET_RECORD,
    operation: 'ProjectAssetExport.create',
    reasonCode: classified.reasonCode,
    reason: classified.reason,
    classification: classified.classification,
    detail: message ? message.slice(0, 400) : null,
    backendCode: backendErrorCode(error),
    backendMessage: message,
    httpStatus: classified.httpStatus ?? statusOf(error),
    storagePath: fileUri,
    partial: 'file_without_row',
    attemptKind,
    cause: error,
    facts: {
      account_id_supplied: accountIdEmpty ? null : String(supplied),
      account_id_empty: accountIdEmpty,
      private_upload_succeeded: !!fileUri,
      file_uri_returned: !!fileUri,
      asset_record_created: false,
    },
  });
}

/**
 * REPORT-08A. Which step inside the durable storage path threw.
 *
 * The storage path is one function, but it is four different requests: the upload,
 * the reconciliation of an earlier upload's receipt, the read-back that proves the
 * stored file is the captured report, and the Project Library row. Without this
 * marker every one of them arrived as an unnamed failure and was reported as
 * "the upload failed" — which is how a 409 during reconciliation was mistaken for
 * a refused upload.
 */
export const DURABILITY_STEP = Object.freeze({
  UPLOAD_RECONCILE: 'upload_reconcile',
  STORED_VERIFICATION: 'stored_verification',
  ASSET_LOOKUP: 'asset_lookup',
  ASSET_RECORD: 'asset_record',
});

/** Mark a failure thrown inside the durable storage path with the step it came from. */
export function markDurabilityStep(error, step, facts = null) {
  try {
    if (error && typeof error === 'object') {
      error.storageStep = step;
      if (facts && typeof facts === 'object') error.storageFacts = { ...(error.storageFacts || {}), ...facts };
    }
  } catch { /* a marker that could not be attached never replaces the real failure */ }
  return error;
}

/**
 * Read whatever the durable storage path threw as an identified storage failure,
 * naming the step, the request and the receipt state it failed with.
 *
 * Pure: it classifies, and nothing else. An already-identified failure is passed
 * through unchanged, so the upload's own richer classification is never flattened.
 */
export function translateDurabilityFailure(error, { issued = {}, fileUri = null, receipts = null, attemptKind = 'initial' } = {}) {
  if (isExportStorageError(error)) return error;
  // A pending acknowledgement is not a failure: the retry reconciles the same
  // operation. Its typed code is what says so, so it is passed through untouched
  // rather than flattened into an unidentified failure.
  if (/ACK_PENDING$/.test(String(error?.code || ''))) return error;
  const step = error?.storageStep || null;
  const status = statusOf(error);
  const message = backendErrorMessage(error);
  const facts = { ...(receipts && typeof receipts === 'object' ? receipts : {}), ...(error?.storageFacts || {}) };
  const base = {
    cause: error,
    backendCode: backendErrorCode(error),
    backendMessage: message,
    httpStatus: status,
    correlationId: error?.correlationId || null,
    attemptKind,
    facts,
    detail: message ? message.slice(0, 400) : null,
    storagePath: fileUri || null,
  };

  if (step === DURABILITY_STEP.UPLOAD_RECONCILE) {
    return new ExportStorageError({
      ...base,
      stage: EXPORT_STORAGE_STAGE.STORAGE_RECONCILE,
      operation: 'UploadPrivateFile receipt',
      reasonCode: 'upload_reconcile_failed',
      reason: EXPORT_STORAGE_REASON.UPLOAD_RECONCILE_FAILED,
      classification: STORAGE_FAILURE_CLASSIFICATION.NETWORK,
      partial: 'unknown',
    });
  }
  if (step === DURABILITY_STEP.STORED_VERIFICATION) {
    return new ExportStorageError({
      ...base,
      stage: EXPORT_STORAGE_STAGE.STORED_VERIFICATION,
      operation: 'CreateFileSignedUrl + stored PDF read',
      reasonCode: 'stored_verify_failed',
      reason: EXPORT_STORAGE_REASON.VERIFY_FAILED,
      classification: STORAGE_FAILURE_CLASSIFICATION.STORAGE,
      partial: 'file_unverified',
    });
  }
  if (step === DURABILITY_STEP.ASSET_LOOKUP) {
    return new ExportStorageError({
      ...base,
      stage: EXPORT_STORAGE_STAGE.ASSET_RECORD,
      operation: 'ProjectAssetExport.filter',
      reasonCode: 'asset_lookup_failed',
      reason: EXPORT_STORAGE_REASON.RECORD_FAILED,
      classification: STORAGE_FAILURE_CLASSIFICATION.NETWORK,
      partial: 'file_without_row',
    });
  }
  if (step === DURABILITY_STEP.ASSET_RECORD) {
    const classified = classifyRecordFailure(error);
    return new ExportStorageError({
      ...base,
      stage: EXPORT_STORAGE_STAGE.ASSET_RECORD,
      operation: 'ProjectAssetExport.create',
      reasonCode: classified.reasonCode,
      reason: classified.reason,
      classification: classified.classification,
      partial: 'file_without_row',
    });
  }
  return asExportStorageError(error);
}

/**
 * The line the designer reads under "storage failed".
 * A capture failure states its own precise sentence ("Page 3 does not fit the
 * printed page area."); everything else states the classified reason.
 */
export function exportStorageReason(failure) {
  const identified = asExportStorageError(failure);
  if (identified.stage === EXPORT_STORAGE_STAGE.CAPTURE && identified.detail) {
    return identified.detail;
  }
  return identified.reason || EXPORT_STORAGE_REASON.UNKNOWN;
}

/**
 * Which retry can actually address this failure.
 * - store_blob: the captured PDF is still held — store that exact file, no
 *   regeneration and no second download.
 * - regenerate: nothing is held, but the export can be run again.
 * - none: there is no way to retry from here.
 */
export function resolveRetryMode({ blobAvailable, canRegenerate }) {
  if (blobAvailable) return 'store_blob';
  if (canRegenerate) return 'regenerate';
  return 'none';
}

export function retryLabelFor(mode) {
  return mode === 'regenerate' ? RETRY_LABEL.regenerate : RETRY_LABEL.store_blob;
}

/**
 * The structured record of one failed storage attempt. Never carries file
 * contents, and never anything the designer did not already know.
 */
export function buildExportStorageDiagnostic({
  failure,
  identity = {},
  filename = null,
  storagePath = null,
  // Left unstated, the failure's own partial state is what gets reported. The
  // default must be empty for that fallback to work: a non-empty default here
  // would overwrite the real state with a value that says nothing was achieved.
  partial = null,
  exportId = null,
  // What the capture itself had to sanitise (a degenerate gradient, a
  // non-finite colour stop), when it had anything to sanitise.
  captureDiagnostics = null,
  occurredAt = new Date(),
} = {}) {
  const identified = asExportStorageError(failure);
  const facts = identified.facts || {};
  const flag = (value, fallback = null) => (typeof value === 'boolean' ? value : fallback);
  return {
    event: 'issued_export_storage_failed',
    project_id: identity.projectId || null,
    version_id: identity.versionId || null,
    selected_version_ids: Array.isArray(identity.selectedVersionIds) ? identity.selectedVersionIds : [],
    report_type: identity.documentType || null,
    filename: filename || identity.filename || null,
    export_id: exportId || identified.exportId || null,
    storage_path: storagePath || identified.storagePath || null,
    stage_failed: identified.stage,
    stage_label: EXPORT_STORAGE_STAGE_LABEL[identified.stage] || EXPORT_STORAGE_STAGE_LABEL.unknown,
    // The technical detail of the rejection. Recorded so the failure can be read
    // back exactly instead of reproduced; nothing here is used to decide whether
    // the attempt is retried, stored or reported again.
    operation: identified.operation || null,
    classification: identified.classification || STORAGE_FAILURE_CLASSIFICATION.UNKNOWN,
    classification_label: STORAGE_FAILURE_CLASSIFICATION_LABEL[identified.classification]
      || STORAGE_FAILURE_CLASSIFICATION_LABEL[STORAGE_FAILURE_CLASSIFICATION.UNKNOWN],
    backend_error_code: identified.backendCode || null,
    backend_error_message: identified.backendMessage || identified.cause?.message || null,
    // REPORT-08A. Which request failed and what it answered, so the next failure
    // can be attributed to one endpoint instead of a whole stage. Never a signed
    // URL, a token or any document content.
    endpoint: identified.operation || null,
    http_status: identified.httpStatus ?? null,
    correlation_id: identified.correlationId || null,
    export_run_id: identified.exportRunId || null,
    // What the attempt had already achieved, stated rather than inferred.
    upload_receipt_state: facts.upload_receipt_state ?? null,
    registration_receipt_state: facts.registration_receipt_state ?? null,
    authority_state: facts.authority_state ?? null,
    existing_asset_found: flag(facts.existing_asset_found),
    pdf_available_for_recovery: flag(facts.pdf_available_for_recovery),
    frontend_build_id: facts.frontend_build_id ?? null,
    source_revision: facts.source_revision ?? null,
    account_id_supplied: facts.account_id_supplied ?? null,
    account_id_empty: flag(facts.account_id_empty),
    private_upload_succeeded: flag(facts.private_upload_succeeded),
    file_uri_returned: flag(facts.file_uri_returned),
    asset_record_created: flag(facts.asset_record_created, false),
    attempt_kind: identified.attemptKind || 'initial',
    reason_code: identified.reasonCode,
    reason: exportStorageReason(identified),
    error_message: identified.detail || identified.cause?.message || null,
    capture_diagnostics: captureDiagnostics || identified.cause?.captureDiagnostics || null,
    partial: partial || identified.partial || 'none',
    occurred_at: (occurredAt instanceof Date ? occurredAt : new Date(occurredAt)).toISOString(),
  };
}

export default exportStorageReason;