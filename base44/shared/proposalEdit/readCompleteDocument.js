import {sourcePhotoHistory} from './sourcePhotoHistory.js';
import {digest,hasDecision,decisions} from '../proposalApproval/documentDecision.js';
import {ownedDocumentPhotos} from '../privatePhotoRead.js';
import { validateCompleteDocument } from './completeDocumentValidation.js';
import { buildOptionGuidance } from '../proposalWriter/writerOptionGuidance.js';

export async function readProposalRecords(entity, query) {
  const rows = [];
  let cursor;
  do {
    const page = await entity.filter(query, { limit: 50, cursor });
    if (Array.isArray(page)) return page;
    rows.push(...(page.items || []));
    cursor = page.has_more ? page.next_cursor : null;
  } while (cursor);
  return rows;
}

const photoRevision = eligible => digest(eligible.map(({id,updated_date,file_url})=>[id,updated_date,file_url]).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))));

/** All reads are caller-scoped. This never changes historical records. */
export async function readCompleteDocument(entities, proposal, history = {}) {
  const query = { proposal_id: proposal.id };
  const [sections, generationRecords, editRecords, assets] = await Promise.all([
    readProposalRecords(entities.ProposalSection, query), history.generationRecords || readProposalRecords(entities.ProposalGeneration, query),
    history.editRecords || readProposalRecords(entities.ProposalEdit, query), readProposalRecords(entities.ProposalAsset, { project_id: proposal.project_id, account_id: proposal.account_id }),
  ]);
  const ids = proposal.selected_version_ids?.length ? proposal.selected_version_ids : [proposal.version_id].filter(Boolean);
  const eligible = ownedDocumentPhotos(assets,proposal.project_id,proposal.account_id,ids);
  const inputs = {
    optionGuidance: buildOptionGuidance(eligible), privateNotes: eligible.map(asset => asset.comparison_note),
    publishedAssetText: eligible.filter(asset => asset.usage !== 'do_not_use' && asset.proposal_importance !== 'Do Not Use')
      .flatMap(asset => [asset.caption, asset.comparison_option_label, asset.comparison_group]) };
  // The stored rows travel with the validation. Whether a section's approval still
  // counts is judged against BOTH the wording the document publishes and the wording
  // the editor shows, and only the stored record carries the second of those — so
  // the approval authority is given it here rather than re-reading the rows.
  const image_revision=await photoRevision(eligible);
  const duplicate = !generationRecords.length && !editRecords.length &&
    proposal.status === 'draft' && proposal.parent_proposal_id && proposal.photo_layout
    ? await validatePhotoDuplicate(entities, proposal, sections, inputs, image_revision, eligible)
    : null;
  const validation = duplicate?.validation || validateCompleteDocument({ proposal, sections, generationRecords, editRecords, ...inputs });
  // Keep the original errors. Never expose another account's record details.
  if (duplicate?.reason && !validation.valid) {
    validation.blocked_reason = duplicate.reason;
  }
  return { ...validation, image_revision, sections };
}

// A photo-only duplicate has no generation of its own. Its original's writing
// evidence can be checked again, but neither its approval nor its editable
// generation is transferred. Never follow a chain of copies.
async function validatePhotoDuplicate(entities, proposal, sections, inputs, image_revision, eligible) {
  const parentId = proposal.parent_proposal_id;
  const unavailable = {reason:'The original approved proposal is unavailable. Open the original in the Project Library to check its status.'};
  if (proposal.status !== 'draft' || !proposal.photo_layout || !proposal.creation_request_id ||
      !proposal.account_id || !proposal.project_id || !parentId || parentId === proposal.id ||
      !['single','system_summary'].includes(proposal.proposal_type) ||
      (proposal.selected_version_ids?.length || 0) > 1 || !entities.Proposal?.filter) return unavailable;
  const scope = {id:parentId, project_id:proposal.project_id, account_id:proposal.account_id};
  const parents = await readProposalRecords(entities.Proposal, scope);
  const source = parents[0];
  if (parents.length !== 1 || !source || Object.keys(scope).some(k=>source[k]!==scope[k]) ||
      !source.review_receipts || source.status === 'archived') return unavailable;

  const design = p => [p.proposal_type, p.version_id || null, p.selected_version_ids || [],
    p.engineering_snapshot, p.client_brief || '', p.narrative_brief || null, p.template || null];
  if (await digest(design(source)) !== await digest(design(proposal))) {
    return {reason:'The design or brief differs from the original. Create a new revision for this design.'};
  }
  const query = {proposal_id:parentId};
  const [original, generationRecords, editRecords] = await Promise.all([
    readProposalRecords(entities.ProposalSection, query),
    readProposalRecords(entities.ProposalGeneration, query),
    readProposalRecords(entities.ProposalEdit, query)
  ]);
  if (!generationRecords.length || !sections.length ||
      [...original,...generationRecords,...editRecords].some(row=>row.proposal_id!==parentId ||
        (row.account_id && row.account_id!==proposal.account_id) ||
        (row.project_id && row.project_id!==proposal.project_id))) return unavailable;
  // Match the duplicator's removal of temporary editor fields and nulls.
  const normalise = value => Array.isArray(value) ? value.map(normalise) :
    !value || typeof value !== 'object' ? value : Object.fromEntries(Object.entries(value)
      .filter(([key,item]) => !/(autosave|dirty|pending|save_status|unsaved|in_flight)/i.test(key) && item != null)
      .map(([key,item]) => [key,normalise(item)]));
  // Bulk creation materialises these optional arrays on an empty metadata
  // object. The source can omit them entirely. Only empty top-level lists
  // are equivalent to absence. Keep every populated row and all other keys.
  const sectionMetadata = data => {
    const value = normalise(data ?? {});
    for (const key of ['highlight_rows','comparison_versions','comparison_rows']) {
      if (Array.isArray(value[key]) && value[key].length === 0) delete value[key];
    }
    return value;
  };
  const copy = rows => rows.map(s=>[s.section_type,s.section_key,s.title,s.body||'',s.dealer_notes||'',
    s.order_index,s.is_enabled!==false,sectionMetadata(s.metadata)]).sort((a,b)=>a[5]-b[5] || String(a[0]).localeCompare(String(b[0])));
  const changed = {reason:'The sections in this copy differ from the approved wording, order or table data. Review the original before continuing.'};
  if (await digest(copy(original)) !== await digest(copy(sections))) return changed;
  const validate = (p, rows) => validateCompleteDocument({...inputs, proposal:p, sections:rows, generationRecords, editRecords});
  const verified = validate(source, original);
  const receipt = decisions(source).at(-1);
  if (!receipt) return unavailable;
  if (!verified.valid) return {reason:'The original needs review. ' + verified.blocked_reason};
  if (verified.generation_id!==receipt.generation_id || (verified.edit_id||null)!==(receipt.edit_id||null)) {
    return {reason:'The original wording has changed since it was approved. Review the latest revision.'};
  }
  if (!await hasDecision(source,{...verified,image_revision})) {
    const history = await sourcePhotoHistory(entities,source,eligible,receipt.approved_at);
    if (!history || !await hasDecision(source,{...verified,image_revision:await photoRevision(history)})) {
      return {reason:'The original proposal or its image library has changed since approval. Review the original before continuing.'};
    }
  }
  const result = validate(proposal, sections);
  if (!result.valid) return {reason:result.blocked_reason};
  if (await digest(copy(result.document_sections)) !== await digest(copy(verified.document_sections))) return changed;
  return {validation:result};
}
