import { WRITER_SECTIONS } from './writerContractSchema.js';

// Show a recognised section only. Details and unsuccessful copy stay in the audit.
export function draftReviewMessage(violations, single) {
  const row = WRITER_SECTIONS.find(s => s.section === violations?.[0]?.section);
  if (!row) return null;
  const label = (single && row.title_single) || row.title;
  return 'We couldn’t verify the wording in ' + label + '. Your brief and design are unchanged. No new proposal was saved.';
}
