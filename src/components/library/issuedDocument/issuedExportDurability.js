import { buildIssuedDocumentRow } from './issuedDocumentRowPayload.js';
import { DURABILITY_STEP, markDurabilityStep } from './exportStorageFailure.js';

// A deadline ends the UI wait, not the request. Retain the original promise:
// retry must observe/reconcile it, never issue a second uncertain write.
export async function awaitExportOperation(entry, key, start, timeoutMs = 45000) {
  const previous = entry[key];
  const rejectedStatus = previous?.error?.response?.status || previous?.error?.status || previous?.error?.cause?.response?.status || previous?.error?.cause?.status;
  if (previous?.state === 'rejected' && [400, 401, 403, 404, 422].includes(rejectedStatus)) entry[key] = null;
  if (!entry[key]) {
    const operation = { state: 'pending' };
    entry[key] = operation;
    operation.promise = Promise.resolve().then(start).then(
      value => { operation.state = 'fulfilled'; operation.value = value; return value; },
      error => { operation.state = 'rejected'; operation.error = error; throw error; },
    );
  }
  let timer;
  try {
    return await Promise.race([
      entry[key].promise,
      new Promise((_, reject) => { timer = setTimeout(() => reject(Object.assign(new Error(
        key === 'uploadOperation'
          ? 'PDF upload acknowledgement is still pending. Retry checks this same upload; do not start another export.'
          : 'Asset save acknowledgement is still pending. Retry checks the existing save before continuing.'
      ), { code: key === 'uploadOperation' ? 'UPLOAD_ACK_PENDING' : 'RECORD_ACK_PENDING' })), timeoutMs); }),
    ]);
  } catch (error) {
    const status = Number(error?.response?.status || error?.status || error?.cause?.response?.status || error?.cause?.status || 0);
    if (key === 'uploadOperation' && !entry.fileUri && entry[key]?.state === 'rejected' && ![400, 401, 403, 404, 422].includes(status)) {
      const uncertain = new Error(entry.uploadReceiptRecovery ? 'The upload response was interrupted. The completed PDF is retained. Retry storage to check the original upload receipt before continuing.' : 'The upload failed without a confirmed file path. A second upload cannot safely be started until its storage outcome is reconciled. Return to the project to use your previous completed documents; administrator recovery is required.');
      uncertain.cause = error;
      throw uncertain;
    }
    throw error;
  } finally { clearTimeout(timer); }
}

export async function boundedExportRead(start, label, timeoutMs = 45000) {
  let timer;
  try {
    return await Promise.race([
      Promise.resolve().then(start),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(
        label + ' could not be verified. Retry to check again; no duplicate was created.'
      )), timeoutMs); }),
    ]);
  } finally { clearTimeout(timer); }
}

/**
 * REPORT-08A. A bounded read that names the step it belongs to, so a failure in
 * the storage path arrives already identified instead of being reported as
 * whichever step the caller happened to assume.
 */
function stepRead(start, label, timeoutMs, step) {
  return boundedExportRead(start, label, timeoutMs).catch((error) => {
    throw markDurabilityStep(error, step);
  });
}

/** Report a failure that this module states in its own words, against its own step. */
function stepFailure(message, step, cause = null) {
  const error = new Error(message);
  if (cause) error.cause = cause;
  throw markDurabilityStep(error, step);
}

function stable(value) {
  if (Array.isArray(value)) return JSON.stringify(value.map(v => JSON.parse(stable(v))));
  if (value && typeof value === 'object') return JSON.stringify(Object.fromEntries(
    Object.keys(value).sort().map(k => [k, JSON.parse(stable(value[k]))])
  ));
  return JSON.stringify(value ?? null);
}

export function matchesIssuedRow(row, expected) {
  return !!row?.id && ['project_id', 'document_type', 'version_id', 'filename',
    'file_uri', 'source_record_id', 'page_count', 'selected_version_ids', 'source_fingerprints']
    .every(key => stable(row[key]) === stable(expected[key]));
}

/** Uses only the existing private-file and ProjectAssetExport authorities. */
export async function saveIssuedArtifact({ entry, api, verifyFile, onProgress = () => {}, update = () => {}, timeoutMs = 45000, telemetry = null }) {
  const progress = (stage, message) => { try { onProgress({ stage, message }); } catch { /* UI cannot change durability */ } };
  entry.uploadReceiptRecovery = Boolean(api.reconcileUpload);
  if (!entry.fileUri && api.reconcileUpload) {
    progress('reconcile_upload', 'Checking the previous PDF upload…');
    const receipt = await stepRead(() => api.reconcileUpload(), 'Upload receipt', timeoutMs, DURABILITY_STEP.UPLOAD_RECONCILE);
    if (receipt.state === 'stored') {
      entry.fileUri = receipt.file_uri;
      update({ fileUri: entry.fileUri });
    } else if (['ready', 'refused'].includes(receipt.state)) {
      // A fresh request is safe only behind the server's atomic claim. Even a
      // delayed earlier request cannot claim this same operation a second time.
      entry.uploadOperation = null;
    } else stepFailure('Upload outcome remains uncertain. No second upload was started.', DURABILITY_STEP.UPLOAD_RECONCILE);
  }
  // STEP-5: true only when THIS attempt's own upload returned an acknowledged storage
  // reference (and, for a receipt upload, a stored receipt matching the PDF's digest and
  // size). A reference recovered or reloaded after an uncertain outcome is never marked.
  let uploadAcknowledged = false;
  if (!entry.fileUri) {
    if (!api.reconcileUpload && entry.uploadStarted && !entry.uploadOperation) stepFailure('The previous upload has no confirmed file path after reload. Its outcome must be reconciled before another upload.', DURABILITY_STEP.UPLOAD_RECONCILE);
    if (!entry.blob) throw new Error('The captured PDF is unavailable. No new export was started.');
    progress('upload', 'Uploading PDF to private storage…');
    entry.uploadStarted = true;
    update({ uploadStarted: true });
    telemetry?.beginUpload(entry.blob.size);
    let uploaded;
    try {
      uploaded = await awaitExportOperation(entry, 'uploadOperation', async () => {
        const result = await api.upload(entry.blob, entry.filename);
        if (!result?.file_uri) throw new Error('Storage returned no file path. The upload outcome is uncertain; no automatic duplicate upload will be attempted.');
        entry.fileUri = result.file_uri;
        update({ fileUri: entry.fileUri });
        return result;
      }, timeoutMs * 2);
      uploadAcknowledged = true;
    } catch (error) {
      // The wait expiring is not an upload failure. Ask the durable receipt of
      // the SAME operation; only a confirmed 'stored' receipt resumes. Anything
      // else stays pending and never starts a second upload.
      if (error?.code !== 'UPLOAD_ACK_PENDING' || !api.reconcileUpload) throw error;
      const receipt = entry.fileUri
        ? { state: 'stored', file_uri: entry.fileUri }
        : await boundedExportRead(() => api.reconcileUpload(), 'Upload receipt', timeoutMs).catch(() => null);
      if (receipt?.state !== 'stored' || !receipt.file_uri) throw error;
      entry.fileUri = receipt.file_uri;
      update({ fileUri: entry.fileUri });
      uploaded = receipt;
    }
    entry.fileUri = uploaded.file_uri;
    telemetry?.endUpload();
  }
  const expected = buildIssuedDocumentRow({
    issued: entry.issued, filename: entry.filename, pageCount: entry.pageCount,
    fileUri: entry.fileUri, previewStatus: entry.previewStatus, rendering: entry.rendering,
    exportedAt: entry.attemptStartedAt,
  });
  const read = async () => {
    progress('reconcile', 'Checking the saved asset record…');
    const result = await stepRead(() => api.find({
      project_id: expected.project_id, document_type: expected.document_type,
      version_id: expected.version_id, file_uri: entry.fileUri,
    }), 'Asset record readback', timeoutMs, DURABILITY_STEP.ASSET_LOOKUP);
    const rows = Array.isArray(result) ? result : result?.items || [];
    if (rows.length > 1) stepFailure('Multiple records reference this PDF. Storage was stopped for reconciliation.', DURABILITY_STEP.ASSET_LOOKUP);
    if (rows.length && !matchesIssuedRow(rows[0], expected)) stepFailure('The saved PDF record does not match this report/version. No replacement was created.', DURABILITY_STEP.ASSET_LOOKUP);
    return rows[0] || null;
  };
  // STEP-5: a PDF this attempt has just uploaded has a storage reference no record can
  // yet carry, and its bytes were acknowledged (for a receipt upload, hashed by the
  // server before storage). Searching for an existing record and downloading the file
  // back to compare it prove nothing new, so a fresh acknowledged attempt goes straight
  // to creating its record. Every retry, reload or recovered reference keeps both checks.
  const freshAcknowledged = uploadAcknowledged && !entry.recordStarted;
  const existing = freshAcknowledged ? null : await read(); // A failed read is NEVER permission to write.
  if (!freshAcknowledged) {
    progress('verify_file', 'Verifying the stored PDF…');
    telemetry?.beginVerify();
    await stepRead(() => verifyFile(entry.fileUri, entry.blob), 'Stored PDF', timeoutMs, DURABILITY_STEP.STORED_VERIFICATION);
    telemetry?.endVerify();
  }
  if (existing) {
    progress('complete', 'PDF and asset record verified.');
    return existing;
  }
  if (api.reconcileRecord && !freshAcknowledged) {
    const result = await stepRead(() => api.reconcileRecord(expected), 'Document save receipt', timeoutMs, DURABILITY_STEP.ASSET_RECORD);
    if (result.state === 'stored') {
      const recovered = await read();
      if (!recovered) stepFailure('The saved document is not yet readable. Retry checks the same record.', DURABILITY_STEP.ASSET_LOOKUP);
      progress('complete', 'PDF and asset record verified.');
      return recovered;
    }
    if (!['ready', 'refused'].includes(result.state)) stepFailure('The document save outcome is uncertain; no new record was created.', DURABILITY_STEP.ASSET_RECORD);
    // A fresh request is safe behind the existing operation's server-side claim.
    // A delayed previous request cannot acquire the same claim concurrently.
    entry.recordOperation = null;
    entry.recordStarted = false;
    update({ recordStarted: false });
  }
  if (entry.recordStarted && !entry.recordOperation) stepFailure('The previous asset save is not visible yet after reload. Retry checks for that record without creating another.', DURABILITY_STEP.ASSET_RECORD);
  entry.recordStarted = true;
  update({ recordStarted: true });
  progress('record', 'Saving the Documents & Assets record…');
  let created;
  telemetry?.beginRegister?.();
  try {
    created = await awaitExportOperation(entry, 'recordOperation', () => api.create(expected)
      .catch((error) => { throw markDurabilityStep(error, DURABILITY_STEP.ASSET_RECORD); }), timeoutMs);
    telemetry?.endRegister?.();
  } catch (error) {
    // Create can commit even when its acknowledgement is lost.
    const reconciled = await read();
    if (reconciled) { telemetry?.endRegister?.(); progress('complete', 'Saved PDF recovered and verified.'); return reconciled; }
    const status = error?.response?.status || error?.status;
    // Explicit validation/permission rejection proves the write was refused.
    if ([400, 401, 403, 404, 422].includes(status)) {
      entry.recordOperation = null; entry.recordStarted = false; update({ recordStarted: false });
    }
    throw error;
  }
  // STEP-5: the record the save returned, when it is exactly the intended one, is the
  // acknowledgement. Only an absent or different response is read back.
  const acknowledged = created?.record || created;
  if (acknowledged && matchesIssuedRow(acknowledged, expected)) {
    progress('complete', 'PDF stored and asset record saved.');
    return acknowledged;
  }
  const record = await read();
  if (!record) stepFailure('Asset save was acknowledged but durable readback is not available yet. Retry checks the same save.', DURABILITY_STEP.ASSET_LOOKUP);
  progress('complete', 'PDF and asset record verified.');
  return record;
}