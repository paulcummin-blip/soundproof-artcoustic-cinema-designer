import { WRITER_SECTIONS } from './writerContractSchema.js';

// Only approved UI labels can leave the validation audit.
export function draftReviewMessage(violations, single) {
  const issue = violations?.[0];
  const row = WRITER_SECTIONS.find(s => s.section === issue?.section);
  const label = (single && row?.title_single) || row?.title || 'the draft';
  if (issue?.code === 'design_stage_commentary')
    return 'In ' + label + ', ADI suggested the design still needed work. Choose Rewrite with ADI to describe the proposed design again. Your design has not changed.';
  if (issue?.code === 'invented_benefit')
    return 'In ' + label + ', ADI described a benefit the report could not confirm. Choose Rewrite with ADI to try again with the saved evidence.';
  if (issue?.code === 'scope_mismatch')
    return 'In ' + label + ', a claim did not match the seats or results in the report. Choose Rewrite with ADI to try again using the saved evidence.';
  return row ? 'The wording in ' + label + ' did not pass review. Choose Rewrite with ADI to try again with the same design.' : null;
}
