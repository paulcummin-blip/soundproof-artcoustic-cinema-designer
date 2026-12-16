// A stored export is evidence of the edition issued, never a substitute for
// a current engineering publication. Rebuild the exact claim made at issue.
// Storage adds metadata (including document_operation_id) after that claim.
import { storedReportHash } from './reportRecordRecovery.js';

const types = new Set(['project', 'speaker_design', 'proposal', 'system_design_summary']);
const rows = page => Array.isArray(page) ? page : page?.items;

export async function verifyIssuedHistory(service, scope, items) {
  const { project, version } = scope;
  const current = version.published_fingerprint;
  if (!current || !project.account_id || version.project_id !== project.id ||
      version.account_id !== project.account_id) return [];
  const candidates = new Map();
  for (const row of items) {
    if (row.project_id !== project.id || row.account_id !== project.account_id ||
        row.version_id !== version.id || !types.has(row.document_type) || !row.file_uri ||
        row.preview_status !== 'available' || row.rendering !== 'page_raster') continue;
    const type = row.document_type === 'system_design_summary' ? 'proposal' : row.document_type;
    if (!candidates.has(type)) candidates.set(type, row);
  }
  const prior = [...candidates.values()].filter(row => {
    const fingerprint = row.source_fingerprints?.engineeringFingerprint;
    return row.id && row.document_operation_id && row.source_record_id &&
      row.source_status_at_export === 'current' && row.selected_version_ids?.length === 1 &&
      row.selected_version_ids[0] === version.id && /^eng:v1:[a-f0-9]{16}$/.test(fingerprint) &&
      fingerprint !== current;
  });
  if (!prior.length) return [];
  const query = { operation_type:'report_export', project_id:project.id, version_id:version.id,
    account_id:project.account_id, 'report_record.state':'stored', 'report_upload.state':'stored',
    'report_record.asset_id':{ $in:prior.map(row => row.id) } };
  const receipts = rows(await service.entities.MonitoredOperation.filter(query, '-updated_date', prior.length + 1));
  if (!Array.isArray(receipts) || receipts.length > prior.length) return [];
  const verified = [];
  for (const row of prior) {
    const matches = receipts.filter(op => op.report_record?.asset_id === row.id);
    if (matches.length !== 1) continue;
    const { report_record: claim, report_upload: upload } = matches[0];
    if (claim.state !== 'stored' || upload?.state !== 'stored' || upload.file_uri !== row.file_uri ||
        !/^[a-f0-9]{64}$/.test(upload.sha256) || !Number.isSafeInteger(upload.size) || upload.size < 5) continue;
    if (claim.identity_hash !== await storedReportHash(row)) continue;
    verified.push({ id:row.id, document_type:row.document_type, source_record_id:row.source_record_id,
      engineering_fingerprint:row.source_fingerprints.engineeringFingerprint, exported_at:row.exported_at,
      sha256:upload.sha256, size:upload.size });
  }
  return verified;
}
