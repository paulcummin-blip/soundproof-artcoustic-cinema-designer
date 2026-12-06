// ADI-STORAGE-01 — large Stage 2 acoustic evidence lives in PRIVATE file storage.
//
// Stage2PlacementCache keeps compact metadata, canonical results and finalist
// rankings. The complete `raw_transfers` map (multi-megabyte) is stored once, as a
// lossless gzip of its JSON, in private storage and referenced by `raw_transfers_ref`.
// Nothing is reduced or resampled: the bytes that come back decompress to exactly
// the JSON that went in.
//
// Integrity: the reference binds the file to project, version, originating account,
// placement fingerprint, cache operation, format/schema and SHA-256 of the stored
// bytes. The file is uploaded AND read back and digest-verified BEFORE the cache row
// is written, so a row can never point at an unstored or unverified file. A reader
// re-verifies every binding and the digest; anything missing, corrupt, mismatched or
// incomplete is refused (the cache is simply rebuilt). The file URI is private to the
// server: it is never returned to a caller and no URL is ever stored.

export const EVIDENCE_SCHEMA_VERSION = 1;
export const EVIDENCE_FORMAT = 'json+gzip';
export const MAX_EVIDENCE_STORED_BYTES = 24 * 1024 * 1024;
export const MAX_EVIDENCE_RAW_BYTES = 96 * 1024 * 1024;

// Failure that happens strictly BEFORE any entity write is issued. `code` is a safe
// machine code; the message never carries payload or upstream detail.
export class EvidenceStorageError extends Error {
  constructor(code) { super(code); this.name = 'EvidenceStorageError'; this.code = code; }
}
// Failure of a stored file's integrity or binding when it is read back.
export class EvidenceIntegrityError extends Error {
  constructor(code) { super(code); this.name = 'EvidenceIntegrityError'; this.code = code; }
}

export function bytesToBase64(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(out);
}
export function base64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}
export async function sha256Hex(bytes) {
  const hash = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash)).map((b) => b.toString(16).padStart(2, '0')).join('');
}
const pipe = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
export const gzipBytes = (bytes) => pipe(bytes, new CompressionStream('gzip'));
export const gunzipBytes = (bytes) => pipe(bytes, new DecompressionStream('gzip'));

const isPlainObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const str = (v) => (typeof v === 'string' ? v.trim() : '');

// Server-owned fields: a caller can never supply a reference or digest.
// Mutates `data` and returns { evidence } (null when this write carries none) or
// { error } for an invalid payload. Legacy callers may still send an inline
// `raw_transfers` object: it is compressed here and moved to private storage.
export async function prepareEvidence(data) {
  delete data.raw_transfers_ref;
  delete data.raw_transfers_sha256;
  const gz = data.raw_transfers_gz;
  delete data.raw_transfers_gz;
  const inline = data.raw_transfers;

  let stored = null;
  let parsedEntries = 0;
  let rawBytes = 0;
  try {
    if (typeof gz === 'string' && gz) {
      stored = base64ToBytes(gz);
      if (stored.length > MAX_EVIDENCE_STORED_BYTES) return { error: 'EVIDENCE_TOO_LARGE' };
      const raw = await gunzipBytes(stored);
      rawBytes = raw.length;
      if (rawBytes > MAX_EVIDENCE_RAW_BYTES) return { error: 'EVIDENCE_TOO_LARGE' };
      const parsed = JSON.parse(new TextDecoder().decode(raw));
      if (!isPlainObject(parsed)) return { error: 'INVALID_EVIDENCE' };
      parsedEntries = Object.keys(parsed).length;
    } else if (isPlainObject(inline) && Object.keys(inline).length) {
      const raw = new TextEncoder().encode(JSON.stringify(inline));
      rawBytes = raw.length;
      if (rawBytes > MAX_EVIDENCE_RAW_BYTES) return { error: 'EVIDENCE_TOO_LARGE' };
      stored = await gzipBytes(raw);
      parsedEntries = Object.keys(inline).length;
    }
  } catch {
    return { error: 'INVALID_EVIDENCE' };
  }

  if (!stored) {
    // An explicit empty/null raw_transfers clears any earlier reference.
    if ('raw_transfers' in data && !(isPlainObject(inline) && Object.keys(inline).length)) {
      data.raw_transfers_ref = null;
      data.raw_transfers_sha256 = null;
    }
    return { evidence: null };
  }
  if (!parsedEntries) return { error: 'INVALID_EVIDENCE' };
  if (!str(data.placement_fingerprint)) return { error: 'INVALID_EVIDENCE' };
  const sha256 = await sha256Hex(stored);
  data.raw_transfers = null;
  data.raw_transfers_sha256 = sha256;
  return { evidence: { bytes: stored, sha256, storedBytes: stored.length, rawBytes, entryCount: parsedEntries } };
}

// Uploads, reads back and verifies; returns the reference to write on the row.
// Any failure here is thrown as EvidenceStorageError: the entity write has not begun.
export async function storeEvidence(storage, evidence, { scope, placementFingerprint, opId }) {
  if (!storage) throw new EvidenceStorageError('EVIDENCE_STORAGE_UNAVAILABLE');
  let fileUri;
  try {
    fileUri = await storage.put(evidence.bytes, `stage2-evidence-${opId}.json.gz`);
  } catch {
    throw new EvidenceStorageError('EVIDENCE_UPLOAD_FAILED');
  }
  if (typeof fileUri !== 'string' || !fileUri) throw new EvidenceStorageError('EVIDENCE_UPLOAD_FAILED');
  let back;
  try {
    back = await storage.get(fileUri);
  } catch {
    throw new EvidenceStorageError('EVIDENCE_VERIFY_FAILED');
  }
  if (!back || back.length !== evidence.storedBytes || await sha256Hex(back) !== evidence.sha256) {
    throw new EvidenceStorageError('EVIDENCE_VERIFY_FAILED');
  }
  return {
    schema_version: EVIDENCE_SCHEMA_VERSION,
    format: EVIDENCE_FORMAT,
    file_uri: fileUri,
    sha256: evidence.sha256,
    stored_bytes: evidence.storedBytes,
    raw_bytes: evidence.rawBytes,
    entry_count: evidence.entryCount,
    placement_fingerprint: placementFingerprint,
    project_id: scope.projectId,
    version_id: scope.versionId,
    account_id: scope.accountId,
    cache_op_id: opId,
    stored_at: new Date().toISOString(),
  };
}

// The caller-visible reference: never the private file URI.
export function publicRef(ref) {
  if (!isPlainObject(ref)) return null;
  const { file_uri: _private, ...rest } = ref;
  return rest;
}

// Reads the stored file for an ELIGIBLE row and proves it is exactly the evidence
// this row's write stored. Returns the verified stored bytes.
export async function loadVerifiedEvidence(storage, row, scope) {
  const ref = row?.raw_transfers_ref;
  if (!isPlainObject(ref)) throw new EvidenceIntegrityError('NO_EVIDENCE');
  const bound = ref.schema_version === EVIDENCE_SCHEMA_VERSION && ref.format === EVIDENCE_FORMAT
    && str(ref.file_uri) && str(ref.sha256) && Number.isInteger(ref.stored_bytes)
    && ref.project_id === scope.projectId && ref.version_id === scope.versionId
    && row.project_id === scope.projectId && row.version_id === scope.versionId
    && ref.account_id === scope.accountId && str(row.account_id) === scope.accountId
    && !!str(ref.placement_fingerprint) && ref.placement_fingerprint === row.placement_fingerprint
    && ref.sha256 === row.raw_transfers_sha256
    && !!str(row.cache_op_id) && ref.cache_op_id === row.cache_op_id;
  if (!bound) throw new EvidenceIntegrityError('REFERENCE_MISMATCH');
  if (!storage) throw new EvidenceStorageError('EVIDENCE_STORAGE_UNAVAILABLE');
  let bytes;
  try {
    bytes = await storage.get(ref.file_uri);
  } catch {
    throw new EvidenceIntegrityError('FILE_UNAVAILABLE');
  }
  if (!bytes || bytes.length !== ref.stored_bytes) throw new EvidenceIntegrityError('LENGTH_MISMATCH');
  if (await sha256Hex(bytes) !== ref.sha256) throw new EvidenceIntegrityError('DIGEST_MISMATCH');
  return bytes;
}

// A structured Base44 HTTP 413 `entity_record_too_large` is a definitive refusal: the
// platform documents that the record "isn't saved". Only that exact pairing counts;
// a network failure, timeout, bare status or free-text message never does.
export function isDefinitiveRecordTooLarge(error) {
  const sources = [error, error?.originalError].filter(Boolean);
  const statuses = sources.flatMap((e) => [e.status, e.response?.status]);
  if (!statuses.includes(413)) return false;
  const bodies = sources.flatMap((e) => [e.data, e.response?.data, e.body]).filter(isPlainObject);
  const codes = bodies.flatMap((b) => [b.error, b.code, b.error_code, b.type, b.detail?.error, b.detail?.code, b.error?.code]);
  return codes.includes('entity_record_too_large');
}

// The one safe classification: a code only when it is certain that the entity record
// was NOT committed. Anything else returns null and stays uncertain.
export function definitiveNotCommitted(error) {
  if (error instanceof EvidenceStorageError) return error.code;
  if (isDefinitiveRecordTooLarge(error)) return 'RECORD_TOO_LARGE';
  return null;
}