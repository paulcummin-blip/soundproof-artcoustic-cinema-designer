/**
 * productCommentaryRecord.js (shared, TECHNICAL REPORT ONLY)
 * ----------------------------------------------------------
 * ADI-WRITER-03B. How product explanations are stored: inside the report's existing
 * narrative record, as `design_intent.product_commentary`, so the existing access,
 * collaboration, review and save paths carry them unchanged.
 *
 * Entry states: `written` is printed, `omitted` prints no explanation, `refused` leaves
 * the report's own wording in place and stores the rule id only. `edited` marks wording
 * the dealer set or cleared. A record without this field reads exactly as it always did.
 */
import { designIntentEvidenceFingerprints } from './reportDesignIntentRecord.js';
import { productCommentarySubject } from './productCommentarySubjects.js';

const STATES = new Set(['written', 'omitted', 'refused']);
const MAX_RETAINED = 12;

const sameEvidence = (left, right) => JSON.stringify(designIntentEvidenceFingerprints(left))
  === JSON.stringify(designIntentEvidenceFingerprints(right));

/** A stored or submitted commentary reduced to known subjects and safe values, or null. */
export function cleanProductCommentary(value) {
  if (!value || typeof value !== 'object' || !value.entries || typeof value.entries !== 'object') return null;
  const entries = {};
  for (const [key, entry] of Object.entries(value.entries)) {
    const subject = productCommentarySubject(key);
    if (!subject || !STATES.has(entry?.state)) continue;
    const text = typeof entry.text === 'string' ? entry.text.replace(/\s+/g, ' ').trim() : '';
    if (text.length > subject.max) throw new Error('A product explanation is longer than its place in the report allows.');
    entries[key] = { ...entry, text, state: text ? 'written' : (entry.state === 'refused' ? 'refused' : 'omitted') };
  }
  return { ...value, entries };
}

/** The narrative record with the commentary already saved beside the one it replaces. */
export function carryProductCommentary(record, existing) {
  if (record?.product_commentary) return { ...record, product_commentary: cleanProductCommentary(record.product_commentary) };
  return existing?.product_commentary ? { ...record, product_commentary: existing.product_commentary } : record;
}

/** Whether the saved commentary already answers exactly this request. */
export function commentaryIsReusable(saved, request, sourceFingerprints) {
  return Boolean(saved) && saved.request_fingerprint === request.fingerprint
    && sameEvidence(saved.evidence_fingerprints, sourceFingerprints);
}

/**
 * The new commentary, keeping dealer wording that still describes these products and
 * results. Dealer wording that no longer does is retained for recovery and not printed.
 */
export function mergeProductCommentary({ saved = null, entries, request, sourceFingerprints, now, by, provenance }) {
  const next = { ...entries };
  const retained = [...(saved?.retained_edits || [])];
  const compatible = sameEvidence(saved?.evidence_fingerprints, sourceFingerprints);
  for (const [key, entry] of Object.entries(saved?.entries || {})) {
    if (entry.edited !== true) continue;
    const subject = request.subjects.find((row) => row.key === key);
    if (compatible && subject && subject.products === entry.products) next[key] = entry;
    else if (entry.text) retained.push({ subject: key, text: entry.text, edited_by: entry.edited_by ?? null, edited_at: entry.edited_at ?? null });
  }
  return {
    schema: 1,
    entries: next,
    request_fingerprint: request.fingerprint,
    evidence_fingerprints: designIntentEvidenceFingerprints(sourceFingerprints),
    ...(retained.length ? { retained_edits: retained.slice(-MAX_RETAINED) } : {}),
    generated_at: now,
    generated_by: by,
    provenance,
  };
}

export default mergeProductCommentary;