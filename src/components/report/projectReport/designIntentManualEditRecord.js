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
export function buildManualEditRecord(existingRecord, editedText, { editedBy = null, now = null, sections = null } = {}) {
  const base = (existingRecord && typeof existingRecord === 'object' && !Array.isArray(existingRecord))
    ? existingRecord : {};
  const originalGenerated = typeof base.original_generated_text === 'string' && base.original_generated_text.trim()
    ? base.original_generated_text
    : (typeof base.text === 'string' ? base.text : null);
  // ADI-LANG-02: the SAME edit may change any of the six commercial sections. A
  // section map supplied here replaces the stored one section by section, and a
  // section the designer cleared is removed rather than left behind — an empty
  // section is a legitimate editorial decision to omit that observation. The
  // Design Intent itself is always the record's `text`, so every reader written
  // before this existed still reads exactly what it read.
  const cleanSections = sections && typeof sections === 'object' && !Array.isArray(sections)
    ? Object.fromEntries(Object.entries(sections)
      .map(([key, value]) => [key, typeof value === 'string' ? value.trim() : ''])
      .filter(([, value]) => value.length > 0))
    : null;
  const nextText = String(editedText || '').trim() || cleanSections?.design_intent || '';
  return {
    ...base,
    status: 'accepted',
    text: nextText,
    ...(cleanSections ? { sections: cleanSections } : {}),
    // Retain the original generated text for recovery. Set once from the first
    // generated text and preserved across later manual edits.
    original_generated_text: originalGenerated,
    edit_source: 'manual',
    edited_at: now,
    edited_by: editedBy || null,
  };
}

export default buildManualEditRecord;