import { proposalEvidenceFingerprint } from '../proposalEvidence/proposalEvidenceBuilder.js';
import { readAcceptedDesignIntent } from './reportDesignIntentRecord.js';

// Earlier validator identities whose validation rules are unchanged. The source
// manifest also hashes the product guidance (productSheetContext.js), which
// ADI-WRITER-03A corrected without touching a rule, so a narrative accepted under
// the previous identity stays reusable. Its input fingerprint must still match, so a
// design whose own guidance changed is never restored from the older wording.
// ADI-WRITER-03B added the MIKRO Ci specification on the same terms, and
// ADI-WRITER-03B.1 and 03B.2 the Spitfire Cloud and ARCHITECT 4-2 Mk II knowledge.
// REPORT-06A changed only report input selection in installerDirection.
// Reuse still requires the full rebuilt writer input to match.
const SAME_RULES = new Set(['vr4-39e3d183', 'vr4-eaebf2f2', 'vr4-79a856b0', 'vr4-6163680b', 'vr4-65ab906b']);

// Called only after the authorised current evidence, scope, brief and context
// have been rebuilt. The pack's issuance time is the only volatile input.
export function canRestoreReportIntent(saved, input, source, geometry, visual, validator) {
  if (!saved?.generated_at || !validator ||
      (saved.validator_fingerprint !== validator && !SAME_RULES.has(saved.validator_fingerprint)) ||
      !source?.engineeringFingerprint || !source.calculationFingerprint ||
      !input?.evidence_pack?.pack_fingerprint || saved.evidence_pack_fingerprint !== input.evidence_pack.pack_fingerprint ||
      saved.geometry_fingerprint !== geometry || saved.visual_fingerprint !== visual ||
      saved.prompt_version !== input.prompt_version || saved.contract_version !== input.contract_version ||
      !readAcceptedDesignIntent(saved, source).displayable) return false;
  for (const key of ['engineeringFingerprint','calculationFingerprint','seatPriorityFingerprint']) {
    if (saved.evidence_fingerprints?.[key] !== source[key]) return false;
  }
  const { input_fingerprint, ...contract } = input;
  return !!input_fingerprint && saved.input_fingerprint === proposalEvidenceFingerprint({
    ...contract, evidence_pack: { ...input.evidence_pack, generated_at: saved.generated_at },
  });
}