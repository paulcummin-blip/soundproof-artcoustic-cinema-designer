/**
 * designContextEditModel.js
 * -------------------------
 * BRIEF-04B.1. The pure editing model behind Edit Project's Design Context section.
 *
 * A draft is the saved context of ONE design version plus the dealer's staged edits:
 * corrected answers, no-reason confirmations, answers marked for removal and the
 * optional Design Note. Nothing here reads or writes storage; the save sends only what
 * actually changed (`draftChanges`), so every unrelated answer and note is preserved.
 */

export const ANSWER_MAX = 2000;
export const NOTE_MAX = 5000;

const text = (value) => (typeof value === 'string' ? value.trim() : '');

/** The editable draft of a saved record (null record = nothing saved). */
export function loadDraft(record) {
  const saved = Array.isArray(record?.context_items) ? record.context_items : [];
  return {
    items: saved
      .filter((item) => item?.question_id)
      .map((item) => ({
        question_id: item.question_id,
        question: item.question || null,
        area: item.area || null,
        status: item.status === 'no_reason' ? 'no_reason' : 'answered',
        answer: typeof item.answer === 'string' ? item.answer : '',
        decision_fingerprint: item.decision_fingerprint || null,
        answered_at: item.answered_at || null,
        answered_by: item.answered_by || null,
        removed: false,
      })),
    note: typeof record?.project_context === 'string' ? record.project_context : '',
  };
}

const mapItem = (draft, id, change) => ({
  ...draft,
  items: draft.items.map((item) => (item.question_id === id ? { ...item, ...change } : item)),
});

/** Correct an answer's wording. Keeps it an answered item. */
export const setAnswer = (draft, id, answer) => mapItem(draft, id, { status: 'answered', answer });

/** Record the explicit confirmation that there is no particular reason. */
export const setNoReason = (draft, id) => mapItem(draft, id, { status: 'no_reason', answer: '' });

/** Mark an item for removal; it is deleted when the dealer saves. */
export const markRemoved = (draft, id, removed = true) => mapItem(draft, id, { removed });

export const setNote = (draft, note) => ({ ...draft, note });

/** Put one item back exactly as it was saved. */
export function revertItem(draft, baseline, id) {
  const original = baseline.items.find((item) => item.question_id === id);
  return original ? mapItem(draft, id, { ...original }) : draft;
}

const sameItem = (a, b) => a.status === b.status
  && (a.status === 'answered' ? text(a.answer) === text(b.answer) : true);

/**
 * What a save would send.
 *   incoming   corrected or newly confirmed items only
 *   removedIds items deleted outright
 *   invalidIds answered items left with no wording (cannot be saved)
 */
export function draftChanges(baseline, draft) {
  const incoming = [];
  const removedIds = [];
  const invalidIds = [];
  for (const item of draft.items) {
    const original = baseline.items.find((entry) => entry.question_id === item.question_id);
    if (!original) continue;
    if (item.removed) { removedIds.push(item.question_id); continue; }
    if (item.status === 'answered' && !text(item.answer)) { invalidIds.push(item.question_id); continue; }
    if (sameItem(item, original)) continue;
    incoming.push({
      question_id: item.question_id,
      question: item.question,
      area: item.area,
      status: item.status,
      answer: item.status === 'answered' ? text(item.answer) : null,
      decision_fingerprint: item.decision_fingerprint,
    });
  }
  const noteChanged = text(draft.note) !== text(baseline.note);
  return {
    incoming,
    removedIds,
    invalidIds,
    noteChanged,
    dirty: incoming.length > 0 || removedIds.length > 0 || noteChanged || invalidIds.length > 0,
    savable: invalidIds.length === 0 && (incoming.length > 0 || removedIds.length > 0 || noteChanged),
  };
}

/** A short count line for the collapsed header, e.g. "2 answers · design note". */
export function summariseDraft(baseline) {
  const answers = baseline.items.length;
  const parts = [];
  if (answers) parts.push(`${answers} ${answers === 1 ? 'answer' : 'answers'}`);
  if (text(baseline.note)) parts.push('design note');
  return parts.length ? parts.join(' · ') : 'Nothing saved';
}

/** The dealer-facing reason a save did not complete. */
export function saveFailureMessage(error) {
  const status = error?.response?.status ?? error?.status;
  if (status === 403) return 'Editing control is required to change this version\u2019s Design Context. Open the design to take editing control, then try again.';
  if (status === 409) return 'This version\u2019s Design Context was changed by someone else, or the change could not be confirmed. Reload it to see the latest, then make your change again.';
  if (error?.response?.data?.rate_limited || status === 429) return 'The service is busy. Please wait a moment and try again.';
  return 'The Design Context could not be saved and confirmed. Your changes are still here; please try again.';
}