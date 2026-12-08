// SHARE-02Q4A — outcome evidence for an admitted engineering cache write.
// An admitted write registers a small plan on the grant (entity, op, exact
// project/version scope, the fields written and a digest of their values). The
// outcome is established only by reading the persisted records and comparing
// that digest. A request, a timeout or an exception is never evidence. Untouched
// records prove nothing (an in-flight request may still commit), so anything not
// verifiably present is 'uncertain' and editing stays protected.

export const DOCUMENT_WRITE = 'ControlledDocumentWrite';
export const DOCUMENT_WRITE_ENTITIES = ['ReportSnapshot', 'ProjectAssetExport', 'Proposal', 'ProposalSection', 'ProposalGeneration'];
export const ENGINEERING_WRITE = 'EngineeringCacheWrite';
export const ENGINEERING_WRITE_ENTITIES = ['ProjectAnalysisCache', 'Stage1PlacementCache', 'Stage2PlacementCache', 'OptimiserRunHistory'];

// null and undefined are the same "absent" so a stored default cannot hide a landed write.
function canon(value) {
  if (Array.isArray(value)) return value.map(canon);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value)
      .filter(([, v]) => v !== null && v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([k, v]) => [k, canon(v)]));
  }
  return value;
}

export async function digestOf(value) {
  const bytes = new TextEncoder().encode(JSON.stringify(canon(value) ?? null));
  const hash = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

export const pickFields = (record, fields) => Object.fromEntries(fields.map((f) => [f, record?.[f]]));
// Mongo $set semantics: a dotted key addresses nested properties.
export const readPath = (record, path) => String(path).split('.').reduce((o, k) => (o == null ? undefined : o[k]), record);
export const pickPaths = (record, paths) => Object.fromEntries(paths.map((p) => [p, readPath(record, p)]));

export async function evaluateEngineeringWrite(write, readers) {
  const document = write?.entity === DOCUMENT_WRITE;
  const allowed = document ? DOCUMENT_WRITE_ENTITIES.includes(write.cacheEntity) && !!write.accountId && readers.operationId
    : ENGINEERING_WRITE_ENTITIES.includes(write?.cacheEntity);
  if (typeof readers?.readEngineeringRecords !== 'function' || !allowed) return 'uncertain';
  const scope = { project_id: write.projectId, version_id: write.versionId, ...(document && {
    account_id: write.accountId, document_operation_id: readers.operationId,
  }) };
  if (write.op === 'delete_many') {
    const ids = Array.isArray(write.ids) ? write.ids : [];
    const left = (await readers.readEngineeringRecords(write.cacheEntity, { ...scope, id: { $in: ids } })) || [];
    return ids.length > 0 && left.length === 0 ? 'landed' : 'uncertain';
  }
  const rows = (await readers.readEngineeringRecords(write.cacheEntity, write.op === 'create' ? scope : { ...scope, id: write.recordId })) || [];
  const scoped = rows.filter((r) => r.project_id === write.projectId && r.version_id === write.versionId);
  const fieldsOf = (r) => (write.op === 'update_many' ? pickPaths(r, write.fields) : pickFields(r, write.fields));
  for (const row of scoped) {
    // SHARE-02R2: a write that stamped its operation id is landed only by a row
    // carrying that same id; another operation's identical content is not proof.
    if (write.stamped === true && readers.operationId && row.cache_op_id !== readers.operationId) continue;
    if (document && (row.account_id !== write.accountId || row.document_operation_id !== readers.operationId)) continue;
    if (await digestOf(fieldsOf(row)) === write.digest) return 'landed';
  }
  return 'uncertain';
}

// STEP-4: an authoritative write whose own acknowledgement already establishes the
// complete intended outcome needs no readback. The acknowledgement is the record the
// platform returned for this exact create/update (the targeted record, in the exact
// project/version scope, carrying the planned fields with the planned digest) or a
// single-row conditional update count of exactly one. Anything a response cannot
// establish (a delete, a partial or different record, a count other than one) is not
// acknowledged here and keeps the targeted readback.
export async function acknowledgesEngineeringWrite(write, acknowledgement) {
  if (!acknowledgement || write?.entity !== ENGINEERING_WRITE) return false;
  if (write.op === 'update_many') return acknowledgement.updated === 1;
  if (write.op !== 'create' && write.op !== 'update') return false;
  const record = acknowledgement.record;
  if (!record || typeof record !== 'object' || !record.id) return false;
  if (write.op === 'update' && record.id !== write.recordId) return false;
  if (record.project_id !== write.projectId || record.version_id !== write.versionId) return false;
  return (await digestOf(pickFields(record, write.fields))) === write.digest;
}