// REPORT-08A — the durable storage path names the request that failed.
//
// The storage path is one function but four requests: the private upload, the
// reconciliation of an earlier upload's receipt, the read-back that proves the
// stored PDF is the captured report, and the Project Library row. Before this
// correction every one of them arrived as an unnamed failure and was reported as
// "the upload failed" — which is how an HTTP 409 during reconciliation could not
// be told apart from a refused upload after the fact.
//
// These tests drive the real storage path with fake transports, and assert what
// each outcome is named, what the designer is told, and what System Health is
// given. The translation into an identified failure is exercised at the same
// boundary recordIssuedExport.js calls it on.
import test from 'node:test';
import assert from 'node:assert/strict';

import { saveIssuedArtifact } from '../src/components/library/issuedDocument/issuedExportDurability.js';
import { buildIssuedDocumentRow } from '../src/components/library/issuedDocument/issuedDocumentRowPayload.js';
import {
  DURABILITY_STEP,
  EXPORT_STORAGE_STAGE,
  buildExportStorageDiagnostic,
  translateDurabilityFailure,
} from '../src/components/library/issuedDocument/exportStorageFailure.js';
import {
  documentFailureDetail,
  documentFailureReport,
} from '../src/components/systemHealth/documentFailureReport.js';

const EXPORTED_AT = new Date('2026-12-21T09:00:00.000Z');

function entryFor(overrides = {}) {
  return {
    issued: {
      projectId: 'project-1',
      documentType: 'project',
      versionId: 'version-1',
      accountId: 'account-1',
      title: 'Technical Report',
      sourceRecordId: 'source-1',
      sourceFingerprints: { engineering: 'abc' },
    },
    filename: 'technical-report.pdf',
    blob: { size: 2048 },
    pageCount: 47,
    attemptStartedAt: EXPORTED_AT,
    ...overrides,
  };
}

/** The exact row the storage path expects to find and to create. */
function rowFor(entry) {
  return {
    id: 'asset-1',
    ...buildIssuedDocumentRow({
    issued: entry.issued,
    filename: entry.filename,
    pageCount: entry.pageCount,
    fileUri: entry.fileUri,
    previewStatus: entry.previewStatus,
      rendering: entry.rendering,
      exportedAt: entry.attemptStartedAt,
    }),
  };
}

/** Run the storage path and hand back the failure it produced, translated. */
async function storageFailure(entry, api, { verifyFile = async () => {} } = {}) {
  try {
    await saveIssuedArtifact({ entry, api, verifyFile, timeoutMs: 5 });
    return null;
  } catch (error) {
    return translateDurabilityFailure(error, {
      issued: entry.issued,
      fileUri: entry.fileUri || null,
      receipts: {
        upload_receipt_state: entry.fileUri ? 'stored' : (entry.uploadStarted ? 'pending' : 'not_started'),
        registration_receipt_state: entry.recordStarted ? 'pending' : 'not_started',
        pdf_available_for_recovery: !!entry.blob,
        frontend_build_id: 'build-report08a',
      },
    });
  }
}

test('an HTTP 409 while reconciling an earlier upload is named as reconciliation, not as a refused upload', async () => {
  const entry = entryFor({ uploadStarted: true });
  let uploads = 0;
  const api = {
    upload: async () => { uploads += 1; return { file_uri: 'file-1' }; },
    reconcileUpload: async () => { throw Object.assign(new Error('Conflict'), { status: 409 }); },
    find: async () => ({ items: [] }),
    create: async (row) => row,
  };

  const failure = await storageFailure(entry, api);

  assert.ok(failure, 'the attempt failed');
  assert.equal(failure.stage, EXPORT_STORAGE_STAGE.STORAGE_RECONCILE);
  assert.equal(failure.reasonCode, 'upload_reconcile_failed');
  assert.equal(failure.httpStatus, 409, 'the status the endpoint answered is kept');
  assert.equal(uploads, 0, 'no second upload is started while the first is unreconciled');

  // System Health: the stored-file outcome is open, so it is reported as
  // uncertain — never as a document that could not be uploaded.
  assert.equal(documentFailureReport(failure, entry.issued).code, 'DOCUMENT_STORAGE_UNCERTAIN');

  const detail = documentFailureDetail(failure);
  assert.match(detail, /Stage storage_reconcile/);
  assert.match(detail, /HTTP 409/);
  assert.match(detail, /endpoint UploadPrivateFile receipt/);
});

test('an HTTP 409 on the Library record means the document is already registered', async () => {
  const entry = entryFor();
  const api = {
    upload: async () => ({ file_uri: 'file-1' }),
    find: async () => ({ items: [] }),
    create: async () => { throw Object.assign(new Error('Conflict'), { status: 409 }); },
  };

  const failure = await storageFailure(entry, api);

  assert.equal(failure.stage, EXPORT_STORAGE_STAGE.ASSET_RECORD);
  assert.equal(failure.reasonCode, 'record_duplicate');
  assert.equal(failure.classification, 'duplicate');
  assert.equal(failure.httpStatus, 409);
  assert.equal(failure.partial, 'file_without_row', 'the stored file is stated, not inferred');

  // A duplicate Library record is not a failure: the document is registered and
  // retrievable, so nothing is reported.
  assert.equal(documentFailureReport(failure, entry.issued), null);
});

test('a missing upload acknowledgement is a pending state, not a failure, and starts no second upload', async () => {
  const entry = entryFor();
  let uploads = 0;
  const api = {
    upload: () => { uploads += 1; return new Promise(() => {}); }, // acknowledgement never arrives
    find: async () => ({ items: [] }),
    create: async (row) => row,
  };

  let caught = null;
  try {
    await saveIssuedArtifact({ entry, api, verifyFile: async () => {}, timeoutMs: 5 });
  } catch (error) {
    caught = error;
  }

  assert.equal(caught?.code, 'UPLOAD_ACK_PENDING');
  assert.equal(uploads, 1, 'the uncertain upload is never repeated');
  // The retry reconciles the same receipt; nothing is reported while it is pending.
  assert.equal(documentFailureReport(caught, entry.issued), null);
});

test('a missing acknowledgement whose receipt says stored resumes the same upload', async () => {
  const entry = entryFor();
  let uploads = 0;
  let creates = 0;
  let receipts = 0;
  const api = {
    upload: () => { uploads += 1; return new Promise(() => {}); }, // acknowledgement never arrives
    // The receipt says the earlier request is ready to claim, and only once the
    // upload has run does it say the file is stored.
    reconcileUpload: async () => {
      receipts += 1;
      return receipts === 1 ? { state: 'ready' } : { state: 'stored', file_uri: 'file-1' };
    },
    find: async () => ({ items: [] }),
    create: async (row) => { creates += 1; return { id: 'asset-1', ...row }; },
  };

  const record = await saveIssuedArtifact({ entry, api, verifyFile: async () => {}, timeoutMs: 5 });

  assert.equal(record?.file_uri, 'file-1');
  assert.equal(uploads, 1, 'the original upload is the only one');
  assert.equal(receipts, 2, 'the receipt is read before the upload and again to recover it');
  assert.equal(creates, 1, 'one Library record is created');
});

test('an already stored copy is reconciled and never stored twice', async () => {
  const entry = entryFor({ fileUri: 'file-1', uploadStarted: true });
  const stored = rowFor(entry);
  let creates = 0;
  const api = {
    upload: async () => { throw new Error('no upload may be attempted'); },
    reconcileUpload: async () => ({ state: 'stored', file_uri: 'file-1' }),
    find: async () => ({ items: [stored] }),
    create: async () => { creates += 1; return stored; },
  };

  const record = await saveIssuedArtifact({ entry, api, verifyFile: async () => {}, timeoutMs: 50 });

  assert.equal(record, stored, 'the stored copy is what is returned');
  assert.equal(creates, 0, 'a stored copy is never stored again');
});

test('a stored file that cannot be verified is reported as unverified, not as a failed upload', async () => {
  const entry = entryFor({ fileUri: 'file-1', uploadStarted: true });
  const api = {
    upload: async () => ({ file_uri: 'file-1' }),
    reconcileUpload: async () => ({ state: 'stored', file_uri: 'file-1' }),
    find: async () => ({ items: [] }),
    create: async (row) => row,
  };
  const verifyFile = async () => { throw new Error('The stored PDF size differs from the captured report.'); };

  const failure = await storageFailure(entry, api, { verifyFile });

  assert.equal(failure.stage, EXPORT_STORAGE_STAGE.STORED_VERIFICATION);
  assert.equal(failure.reasonCode, 'stored_verify_failed');
  assert.equal(failure.partial, 'file_unverified');
  assert.equal(documentFailureReport(failure, entry.issued).code, 'DOCUMENT_STORAGE_UNCERTAIN');
  assert.match(documentFailureDetail(failure), /Stored PDF verification|stored_verification/);
});

test('a lost record acknowledgement is reconciled against the same operation, never re-created', async () => {
  const entry = entryFor();
  const stored = rowFor({ ...entry, fileUri: 'file-1' });
  let creates = 0;
  const api = {
    upload: async () => ({ file_uri: 'file-1' }),
    find: async () => ({ items: [stored] }),
    create: () => { creates += 1; return new Promise(() => {}); }, // committed, acknowledgement lost
  };

  const record = await saveIssuedArtifact({ entry, api, verifyFile: async () => {}, timeoutMs: 5 });

  assert.equal(record, stored, 'the committed record is read back and returned');
  assert.equal(creates, 1, 'the save is not issued a second time');
});

test('two records claiming the same PDF stop storage rather than choosing one', async () => {
  const entry = entryFor({ fileUri: 'file-1', uploadStarted: true });
  const stored = rowFor(entry);
  let creates = 0;
  const api = {
    upload: async () => ({ file_uri: 'file-1' }),
    reconcileUpload: async () => ({ state: 'stored', file_uri: 'file-1' }),
    find: async () => ({ items: [stored, { ...stored, id: 'second' }] }),
    create: async () => { creates += 1; return stored; },
  };

  const failure = await storageFailure(entry, api);

  assert.equal(failure.stage, EXPORT_STORAGE_STAGE.ASSET_RECORD);
  assert.match(failure.reason, /could not be created|not created/i);
  assert.equal(creates, 0, 'nothing is created while two records disagree');
});

test('the evidence line System Health receives is bounded, unquoted and identifies the request', () => {
  const failure = translateDurabilityFailure(
    Object.assign(new Error('Conflict'), { status: 409 }),
    {
      issued: {},
      receipts: {
        upload_receipt_state: 'stored',
        registration_receipt_state: 'pending',
        existing_asset_found: false,
        pdf_available_for_recovery: true,
        frontend_build_id: 'build-report08a',
      },
    },
  );
  // A failure the storage path marked as coming from the reconciliation step.
  const marked = translateDurabilityFailure(
    Object.assign(new Error('Conflict'), { status: 409, storageStep: DURABILITY_STEP.UPLOAD_RECONCILE }),
    { receipts: { upload_receipt_state: 'pending', pdf_available_for_recovery: true, frontend_build_id: 'build-report08a' } },
  );

  assert.equal(marked.stage, EXPORT_STORAGE_STAGE.STORAGE_RECONCILE);

  const detail = documentFailureDetail(marked);
  assert.ok(detail.length <= 300, `the stored evidence is bounded (${detail.length} characters)`);
  assert.doesNotMatch(detail, /["'`]/, 'no quoted value is carried into the incident');
  assert.doesNotMatch(detail, /https?:\/\//, 'no URL is carried into the incident');
  assert.match(detail, /upload pending/);
  assert.match(detail, /PDF held yes/);
  assert.match(detail, /build build-report08a/);

  // The same evidence is what the in-session diagnostic record keeps.
  const diagnostic = buildExportStorageDiagnostic({ failure: marked, identity: { projectId: 'project-1' } });
  assert.equal(diagnostic.stage_failed, EXPORT_STORAGE_STAGE.STORAGE_RECONCILE);
  assert.equal(diagnostic.http_status, 409);
  assert.equal(diagnostic.endpoint, 'UploadPrivateFile receipt');
  assert.equal(diagnostic.upload_receipt_state, 'pending');
  assert.equal(diagnostic.pdf_available_for_recovery, true);
  assert.equal(diagnostic.frontend_build_id, 'build-report08a');

  // An unmarked failure is still reported honestly rather than blamed on a step.
  assert.equal(failure.stage, EXPORT_STORAGE_STAGE.UNKNOWN);
});