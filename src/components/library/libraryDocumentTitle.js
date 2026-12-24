/**
 * libraryDocumentTitle.js
 * -----------------------
 * The short title an issued document is listed under in Project Assets.
 *
 * Standard documents are listed by their plain name — the app, project and design
 * version are already established by the page around them. A meaningful custom
 * title (a proposal the dealer has named) is kept. The stored filename is never
 * touched: it stays on the record for downloading and identification.
 */

import { ISSUED_DOCUMENT_TYPE } from '@/components/library/issuedDocument/issuedDocumentTypes';

export const SHORT_DOCUMENT_TITLE = Object.freeze({
  [ISSUED_DOCUMENT_TYPE.PROJECT]: 'Technical Report',
  [ISSUED_DOCUMENT_TYPE.VISUAL]: 'Technical Report',
  [ISSUED_DOCUMENT_TYPE.TECHNICAL]: 'Technical Report',
  [ISSUED_DOCUMENT_TYPE.SPEAKER_DESIGN]: 'Speaker Design',
  [ISSUED_DOCUMENT_TYPE.SYSTEM_DESIGN_SUMMARY]: 'System Design Summary',
  [ISSUED_DOCUMENT_TYPE.PROPOSAL]: 'Client Proposal',
  [ISSUED_DOCUMENT_TYPE.COMPARISON]: 'System Design Comparison',
});

/** Document types a dealer may have named themselves. */
const CUSTOMISABLE = new Set([ISSUED_DOCUMENT_TYPE.PROPOSAL, ISSUED_DOCUMENT_TYPE.COMPARISON]);

const GENERIC_TITLE = /^(untitled\s+)?(client\s+)?(proposal|comparison|system design (summary|comparison))(\s+\d+)?$/i;

function isCustomTitle(record) {
  const title = String(record?.title || '').trim();
  if (!title) return false;
  if (GENERIC_TITLE.test(title)) return false;
  if (/sound\s*proof/i.test(title)) return false;
  const filename = String(record?.filename || '').replace(/\.pdf$/i, '').trim();
  if (filename && title.toLowerCase() === filename.toLowerCase()) return false;
  return true;
}

/** The title one issued document is listed under. */
export function shortDocumentTitle(record) {
  const type = record?.document_type;
  // A translation is listed by its document and language, as it was saved.
  if (record?.translation && record.title) return record.title;
  if (CUSTOMISABLE.has(type) && isCustomTitle(record)) return String(record.title).trim();
  return SHORT_DOCUMENT_TITLE[type] || 'Document';
}