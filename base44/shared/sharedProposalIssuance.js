// Shared issuance of Client Proposal documents into the originating dealer's
// Project Library, through the EXISTING report operation, upload receipt and
// ProjectAssetExport record. This module only decides which document types a
// shared record may carry and whether a proposal may be issued; it stores nothing.
import {decisions,hasDecision} from './proposalApproval/documentDecision.js';
import { readCompleteDocument } from './proposalEdit/readCompleteDocument.js';
import { resolveSectionApproval } from './proposalApproval/sectionApprovalAuthority.js';

/** Proposal-derived documents, as ProposalType maps them (see documentTypeForProposalType). */
const DOCUMENT_TYPE_FOR_PROPOSAL_TYPE = { comparison: 'comparison', system_summary: 'system_design_summary' };
export const PROPOSAL_ISSUED_TYPES = Object.freeze(['proposal', 'comparison', 'system_design_summary']);
export const REPORT_ISSUED_TYPES = Object.freeze(['project', 'speaker_design']);
export const SHARED_ISSUED_TYPES = Object.freeze([...REPORT_ISSUED_TYPES, ...PROPOSAL_ISSUED_TYPES]);

const rows = value => Array.isArray(value) ? value : value?.items || [];
const refuse = (code, status = 422) => Object.assign(new Error(code), { code, status });

/**
 * Throws unless this exact proposal may be issued as `row` for the current design.
 * Reads go through the service role but are pinned to the verified project,
 * version and account, and to the one proposal named by the record.
 *
 * Keeps the rules the owner's own export enforces: the proposal belongs to this
 * version, its frozen engineering evidence is the version's current published
 * evidence, its complete document passes validation, and every generated section
 * is approved for the wording as it stands now.
 */
export async function requireIssuableProposal({ service, identity, row, fingerprint, uploadedHash, readDocument = readCompleteDocument }) {
  if (!PROPOSAL_ISSUED_TYPES.includes(row.document_type) || !row.source_record_id) {
    throw refuse('REPORT_SOURCE_MISMATCH');
  }
  const found = rows(await service.entities.Proposal.filter({ ...identity, id: row.source_record_id }, '-created_date', 2));
  if (found.length !== 1) throw refuse('PROPOSAL_NOT_FOUND', 404);
  const proposal = found[0];
  const documentType = DOCUMENT_TYPE_FOR_PROPOSAL_TYPE[proposal.proposal_type] || 'proposal';
  const ids = proposal.selected_version_ids?.length ? proposal.selected_version_ids : [proposal.version_id];
  if (documentType !== row.document_type || ids.length !== 1 || ids[0] !== identity.version_id
    || (proposal.version_id && proposal.version_id !== identity.version_id)) {
    throw refuse('REPORT_SOURCE_MISMATCH');
  }
  if (proposal.engineering_snapshot?.identity?.engineeringFingerprint !== fingerprint) {
    throw refuse('PROPOSAL_EVIDENCE_NOT_CURRENT');
  }
  const controlled = proposal.metadata?.brief_coverage_required!==undefined;
  const pinned = (entity, extra = {}) => ({
    filter: (query,options) => service.entities[entity].filter({ ...query, ...extra,
      ...(controlled && entity!=='ProposalAsset'?{...identity,proposal_id:proposal.id}:{}) }, options || { limit: 50 }),
  });
  const document = await readDocument({
    ProposalSection: pinned('ProposalSection'),
    ProposalGeneration: pinned('ProposalGeneration'),
    ProposalEdit: pinned('ProposalEdit'),
    ProposalAsset: pinned('ProposalAsset', { account_id: identity.account_id }),
  }, proposal);
  if (!document.valid) throw refuse('PROPOSAL_NOT_VALID');
  const approval = resolveSectionApproval({
    sections: document.sections || [], publishedSections: document.document_sections || [],
  });
  if ((controlled || proposal.review_receipts || proposal.photo_layout) ? !await hasDecision(proposal,document) : !approval.all_approved) throw refuse('PROPOSAL_SECTIONS_NOT_APPROVED');
  if(controlled || proposal.review_receipts){
    const approved=decisions(proposal).at(-1);
    if(!/^[a-f0-9]{64}$/.test(uploadedHash || '') || approved?.pdf_sha256!==uploadedHash)throw refuse('PROPOSAL_PDF_MISMATCH');
    const prior=rows(await service.entities.ProjectAssetExport.filter({...identity,source_record_id:proposal.id},'-created_date',1));
    if(!Array.isArray(prior)||prior.length)throw refuse('PROPOSAL_ALREADY_ISSUED');
  }
  return proposal;
}