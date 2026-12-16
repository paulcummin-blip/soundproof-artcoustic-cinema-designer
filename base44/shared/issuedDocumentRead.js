import { documentError } from './controlledDocumentWrite.js';
import { SHARED_ISSUED_TYPES } from './sharedProposalIssuance.js';

const records = page => Array.isArray(page) ? page : page?.items;

export async function readIssuedDocumentRecords(scope, recordId) {
  const { project, version, entities } = scope;
  const query = { project_id: project.id, version_id: version.id,
    ...(project.account_id ? { account_id: project.account_id } : {}),
    document_type: { $in: [...SHARED_ISSUED_TYPES] },
    ...(recordId ? { id: recordId } : {}),
  };
  const items = records(await entities.ProjectAssetExport.filter(query, { sort: '-exported_at', limit: recordId ? 2 : 200 }));
  if (!Array.isArray(items)) throw documentError(503, 'Document retrieval unavailable.');
  return items;
}

export async function signIssuedDocumentRecord(service, scope, recordId, { withReceipt = false } = {}) {
  const items = await readIssuedDocumentRecords(scope, recordId);
  if (items.length !== 1 || !items[0].file_uri) throw documentError(404, 'Document file not found.');
  const record = items[0];
  // A user-scoped entity row alone cannot authorise a privileged file signature.
  // The service-owned receipt binds this exact row to its verified private upload.
  const receipts = records(await service.entities.MonitoredOperation.filter({
    operation_type: 'report_export', project_id: scope.project.id,
    version_id: scope.version.id, account_id: scope.project.account_id,
    'report_record.asset_id': record.id, 'report_record.state': 'stored',
    'report_upload.state': 'stored', 'report_upload.file_uri': record.file_uri,
  }, '-updated_date', 2));
  if (!Array.isArray(receipts) || receipts.length !== 1) {
    throw documentError(409, 'The stored document upload could not be verified.');
  }
  const url = await service.integrations.Core.CreateFileSignedUrl({ file_uri: record.file_uri, expires_in: 60 });
  if (!withReceipt) return url.signed_url;
  const receipt = receipts[0].report_upload;
  return {signed_url:url.signed_url, sha256:receipt.sha256 || null, size:receipt.size ?? null};
}