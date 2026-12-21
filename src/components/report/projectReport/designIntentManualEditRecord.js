/**
 * designIntentManualEditRecord.js
 * ------------------------------
 * Build the manual-edit narrative record from an existing accepted record.
 *
 * The edited text becomes the record's `text`; the original generated text is
 * retained on the record as `original_generated_text` for recovery (set once,
 * from the first generated text, and never overwritten by a later edit). Every
 * evidence fingerprint, the geometry and visual identity, the provider metadata
 * and the generation identity are carried across unchanged, so the edited
 * narrative is pinned to exactly the report the narrative it replaces was pinned
 * to. `edit_source: 'manual'` marks that this wording was set by the designer,
 * not by ADI.
 *
 * Used by both Design Intent actions: the manual Edit (the designer changes the
 * accepted wording) and a Rewrite with ADI the designer then edits before
 * accepting. One record shape, so a designer-edited narrative is always stored
 * the same way.
 *
 * Pure: no React, no SDK, no runtime-specific APIs.
 */
export function buildManualEditRecord(existingRecord, editedText, { editedBy = null, now = null } = {}) {
  const base = (existingRecord && typeof existingRecord === 'object' && !Array.isArray(existingRecord))
    ? existingRecord : {};
  const originalGenerated = typeof base.original_generated_text === 'string' && base.original_generated_text.trim()
    ? base.original_generated_text
    : (typeof base.text === 'string' ? base.text : null);
  return {
    ...base,
    status: 'accepted',
    text: String(editedText || '').trim(),
    // Retain the original generated text for recovery. Set once from the first
    // generated text and preserved across later manual edits.
    original_generated_text: originalGenerated,
    edit_source: 'manual',
    edited_at: now,
    edited_by: editedBy || null,
  };
}

export default buildManualEditRecord;