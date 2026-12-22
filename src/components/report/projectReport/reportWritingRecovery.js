// A refused draft is never a source of report text. Only these completed
// writing outcomes allow the report's own summary after a fresh snapshot read.
const writingFailures = new Set([
  'validation_failed', 'incomplete_response', 'unreadable_response', 'accepted_text_missing',
]);

export function writingReceipt(data) {
  if (data?.ok !== false || data.fallback !== 'deterministic' || !writingFailures.has(data.reason)
      || !data.snapshot_id || !data.engineering_fingerprint) return null;
  return { id:data.snapshot_id, fingerprint:data.engineering_fingerprint, reason:data.reason };
}

export function verifiedWritingFallback(receipt, snapshot, generation) {
  if (!receipt?.id || !receipt.fingerprint || !writingFailures.has(receipt.reason)
      || !generation || (snapshot?.generated_at || snapshot?.id) !== generation
      || snapshot?.id !== receipt.id || snapshot.payload?.design_intent?.status === 'accepted'
      || snapshot.source_fingerprints?.engineeringFingerprint !== receipt.fingerprint) return null;
  return receipt.fingerprint;
}

export function canIssueDeterministicSummary(page, verifiedFingerprint, currentFingerprint) {
  return !!verifiedFingerprint && currentFingerprint === verifiedFingerprint
    && page?.intentSource === 'deterministic' && page.printData?.type === 'design-summary'
    && typeof page.printData.summaryOpening === 'string' && !!page.printData.summaryOpening.trim();
}
