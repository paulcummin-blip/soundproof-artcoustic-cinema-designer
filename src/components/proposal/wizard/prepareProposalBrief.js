import { approvedSummary, extractInput } from '../../../../shared/clientBrief.js';
import { mergeBriefAdditions } from '../../projects/create/briefPreparationMerge.js';

// This is a proposal draft. Only the filtered additions are passed to generation.
// Neither the correspondence nor the files belong to the project or session draft.
export async function prepareProposalBrief({ input, saved, invoke, withDocuments }) {
  const existing = approvedSummary(saved.summary || {});
  let additions = approvedSummary(input.details || {});
  let review = '';
  if (input.source?.trim()) {
    const source = extractInput(input.source);
    if (!source || source.length > 32000) throw Error('NOTES');
    const result = await invoke({
      action: 'interpret', source, existing: mergeBriefAdditions(existing, additions),
    });
    const safe = approvedSummary(result.additions);
    additions = approvedSummary(mergeBriefAdditions(additions, safe));
    review = result.review || '';
    if (!review && !Object.keys(safe).length && !Object.keys(additions).length && !input.files?.length) {
      throw Error('EMPTY');
    }
  }
  if (input.files?.length) {
    const combined = approvedSummary(mergeBriefAdditions(existing, additions));
    const read = await withDocuments(input.files, saved.installer_comments || '', combined, invoke);
    const extra = (read.considerations || '').slice((combined.considerations || '').length).trim();
    if (extra) additions = approvedSummary(mergeBriefAdditions(additions, { considerations: extra }));
  }
  approvedSummary(mergeBriefAdditions(existing, additions));
  return { additions, review };
}
