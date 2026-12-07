import { hasStage2ConfirmationCoverage } from '../../src/components/room/bass/stage2/stage2ConfirmationCoverage.js';
import { EvidenceIntegrityError, gunzipBytes, publicRef } from './stage2EvidenceStorage.js';

const identityFields = [
  'id', 'project_id', 'version_id', 'updated_date', 'stage2_cache_version',
  'stage2_ranking_version', 'stage2_canonical_version', 'current_fingerprint',
  'placement_fingerprint', 'status',
];
const quantityFields = ['one_sub_result', 'two_sub_result', 'three_sub_result', 'four_sub_result'];

const confirmFields = [
  'canonical_jobs_run', 'total_runtime_ms', 'b_eligible', 'b_evaluated',
  'b_eligibility_reason', 'b_failed_candidates',
];

const pick = (row, fields) => Object.fromEntries(fields.filter(field => Object.hasOwn(row, field)).map(field => [field, row[field]]));

// A restored shortlist uses the exact scores, metrics, geometry, rejection
// reasons and receipts. Per-finalist post-EQ curves are consumed by the fresh
// coordinated-candidate calculation, outside this saved Stage 2 read path.
function withoutFinalResponse(finalist) {
  if (!finalist || typeof finalist !== 'object') return finalist;
  const { finalOptimisedBassResponse: response, ...summary } = finalist;
  return summary;
}

function quantitySummary(bucket) {
  if (!bucket) return bucket;
  return {
    ...bucket,
    bestFinalist: withoutFinalResponse(bucket.bestFinalist),
    evaluatedFinalists: Array.isArray(bucket.evaluatedFinalists) ? bucket.evaluatedFinalists.map(withoutFinalResponse) : undefined,
    rejectedCandidates: Array.isArray(bucket.rejectedCandidates) ? bucket.rejectedCandidates.map(withoutFinalResponse) : undefined,
  };
}

export async function canonicalStage2Payload(row, bytes) {
  let rawTransfers = row.raw_transfers;
  if (bytes) {
    try {
      const raw = await gunzipBytes(bytes);
      const ref = row.raw_transfers_ref;
      if (raw.length !== ref.raw_bytes) throw new Error('length');
      rawTransfers = JSON.parse(new TextDecoder().decode(raw));
      if (!rawTransfers || typeof rawTransfers !== 'object' || Array.isArray(rawTransfers)
          || Object.keys(rawTransfers).length !== ref.entry_count) throw new Error('entries');
    } catch {
      throw new EvidenceIntegrityError('EVIDENCE_INCOMPLETE');
    }
  }
  return {
    record: {
      ...pick(row, [...identityFields, ...confirmFields]),
      ...Object.fromEntries(quantityFields.filter(field => Object.hasOwn(row, field)).map(field => [field, quantitySummary(row[field])])),
      b_result: withoutFinalResponse(row.b_result),
    },
    confirmation_coverage: hasStage2ConfirmationCoverage({ ...row, raw_transfers: rawTransfers }),
  };
}

export function rawStage2Record(row) {
  return {
    ...pick(row, identityFields),
    raw_transfers: row.raw_transfers || null,
    raw_transfers_ref: publicRef(row.raw_transfers_ref),
  };
}
