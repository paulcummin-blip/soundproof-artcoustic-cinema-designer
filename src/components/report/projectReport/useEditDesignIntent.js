/**
 * useEditDesignIntent.js
 * ----------------------
 * The Edit action for a saved Project Report's commercial narrative.
 *
 * ADI-LANG-02: the report now carries SIX commercial sections, written together
 * and reviewed together. This hook holds the review state for all six, lets the
 * designer edit any one of them individually, and saves the whole set in one
 * explicit act of acceptance. No provider is called: this is a manual edit, not a
 * regeneration.
 *
 * On Save:
 *   - the edited sections are persisted against the exact Project Report snapshot
 *     and design version (only payload.design_intent is overwritten);
 *   - the Design Intent itself is always the record's `text`, so every reader
 *     written before the coordinated narrative existed reads exactly as it did;
 *   - the report refreshes immediately via the shared update event;
 *   - all engineering evidence, RP22 results, drawings and other report sections
 *     are preserved;
 *   - the original generated Design Intent is retained on the record for recovery;
 *   - existing PDF files are never modified.
 *
 * Nothing is written until Save is chosen, and Cancel discards every edit.
 *
 * A failed save retains the designer's entries and surfaces the reason.
 */
import { documentEditingFields } from '@/components/state/documentEditingAuthority';
import { useCallback, useState } from 'react';
import { base44 } from '@/api/base44Client';
import {
  COMMERCIAL_SECTION_CATALOGUE,
  DESIGN_INTENT_KEY,
  readCommercialNarrative,
} from './commercialSectionCatalogue';
import { buildManualEditRecord } from './designIntentManualEditRecord';
import { PRODUCT_COMMENTARY_CATALOGUE, editProductCommentary, editableProductSubjects } from './productCommentaryAuthority';

/** The shared event that tells the report to reload its saved narrative. */
const INTENT_UPDATED_EVENT = 'adi-design-intent-updated';

/** Hook status — the single source of truth for the control's UI. */
export const EDIT_STATUS = Object.freeze({
  IDLE: 'idle',
  EDITING: 'editing',
  SAVING: 'saving',
  ERROR: 'error',
});

const EMPTY = { status: EDIT_STATUS.IDLE, drafts: {}, activeKey: DESIGN_INTENT_KEY, error: null };

/** The minimum length a finished Design Intent paragraph must carry. */
const MIN_TEXT_LENGTH = 120;

/** Every section, in reading order, with the stored wording (empty where absent). */
function draftsFrom(record) {
  const { sections } = readCommercialNarrative(record);
  return Object.fromEntries(COMMERCIAL_SECTION_CATALOGUE
    .map((entry) => [entry.key, typeof sections[entry.key] === 'string' ? sections[entry.key] : '']));
}

/** The first section this report actually carries, so the review opens on it. */
function firstPopulatedKey(drafts) {
  const found = COMMERCIAL_SECTION_CATALOGUE.find((entry) => String(drafts[entry.key] || '').trim().length > 0);
  return found?.key || DESIGN_INTENT_KEY;
}

export function useEditDesignIntent({ projectId = null, versionId = null, savedDesignIntentRecord = null, hasAcceptedNarrative = false, productsSelected = null } = {}) {
  const [state, setState] = useState(EMPTY);

  const open = useCallback(() => {
    if (!projectId || !versionId || !hasAcceptedNarrative) return;
    const drafts = draftsFrom(savedDesignIntentRecord);
    const explanations = Object.fromEntries(editableProductSubjects(savedDesignIntentRecord, productsSelected)
      .map(({ key }) => [key, savedDesignIntentRecord.product_commentary.entries[key].text || '']));
    setState({ status: EDIT_STATUS.EDITING, drafts: { ...drafts, ...explanations }, activeKey: firstPopulatedKey(drafts), error: null });
  }, [projectId, versionId, hasAcceptedNarrative, savedDesignIntentRecord, productsSelected]);

  /** Which section the editor is showing. Never discards an unsaved edit. */
  const setActiveSection = useCallback((activeKey) => {
    setState((prev) => (prev.status === EDIT_STATUS.IDLE ? prev : { ...prev, activeKey }));
  }, []);

  /** Edit one section's wording. Each section is edited on its own. */
  const setSectionDraft = useCallback((key, value) => {
    setState((prev) => (prev.status === EDIT_STATUS.IDLE
      ? prev
      : { ...prev, drafts: { ...prev.drafts, [key]: value } }));
  }, []);

  /** Edit the section currently shown. */
  const setDraft = useCallback((value) => {
    setState((prev) => (prev.status === EDIT_STATUS.IDLE
      ? prev
      : { ...prev, drafts: { ...prev.drafts, [prev.activeKey]: value } }));
  }, []);

  const cancel = useCallback(() => {
    setState(EMPTY);
  }, []);

  const save = useCallback(async () => {
    if (!projectId || !versionId) return;
    const drafts = state.drafts || {};
    const editedText = String(drafts[DESIGN_INTENT_KEY] || '').trim();
    if (editedText.length < MIN_TEXT_LENGTH) {
      setState((prev) => ({
        ...prev,
        status: EDIT_STATUS.EDITING,
        activeKey: DESIGN_INTENT_KEY,
        error: 'The Design Intent needs at least a short paragraph. Add a little more before saving.',
      }));
      return;
    }
    const tooLong = PRODUCT_COMMENTARY_CATALOGUE.find(({ key, max }) => String(drafts[key] || '').trim().length > max);
    if (tooLong) {
      setState((prev) => ({
        ...prev,
        status: EDIT_STATUS.EDITING,
        activeKey: tooLong.key,
        error: `${tooLong.label} is longer than its place in the report. Shorten it to ${tooLong.max} characters or fewer.`,
      }));
      return;
    }
    setState((prev) => ({ ...prev, status: EDIT_STATUS.SAVING, error: null }));
    try {
      let editedBy = null;
      try {
        const me = await base44.auth.me();
        editedBy = me?.full_name || me?.email || null;
      } catch { /* edited_by is best-effort */ }
      const now = new Date().toISOString();
      const stored = draftsFrom(savedDesignIntentRecord);
      const sections = Object.fromEntries(Object.keys(stored).map((key) => [key, drafts[key]]));
      // Editing a product explanation alone leaves the narrative exactly as it was.
      const sectionsEdited = Object.keys(stored).some((key) => String(sections[key] || '').trim() !== stored[key].trim());
      const edited = sectionsEdited
        ? buildManualEditRecord(savedDesignIntentRecord, editedText, { editedBy, now, sections })
        : savedDesignIntentRecord;
      const commentary = editProductCommentary(savedDesignIntentRecord?.product_commentary, drafts, { editedBy, now });
      const record = commentary ? { ...edited, product_commentary: commentary } : edited;
      const response = await base44.functions.invoke('commitReportDesignIntent', {
        ...documentEditingFields(projectId),
        project_id: projectId,
        version_id: versionId,
        narrative_record: record,
      });
      const data = response?.data || {};
      if (data.ok === true) {
        setState(EMPTY);
        // Tell the report to reload its saved narrative so the edited sections
        // are displayed immediately, from the same authority every read uses.
        window.dispatchEvent(new Event(INTENT_UPDATED_EVENT));
      } else {
        setState((prev) => ({
          ...prev,
          status: EDIT_STATUS.EDITING,
          error: data.error || data.reason || 'The edited narrative could not be saved. Your text is unchanged here; please retry.',
        }));
      }
    } catch (err) {
      setState((prev) => ({
        ...prev,
        status: EDIT_STATUS.EDITING,
        error: err?.message || 'The edited narrative could not be saved. Your text is unchanged here; please retry.',
      }));
    }
  }, [projectId, versionId, state.drafts, savedDesignIntentRecord]);

  const dismissError = useCallback(() => {
    setState((prev) => (prev.status === EDIT_STATUS.ERROR ? EMPTY : prev));
  }, []);

  const activeKey = state.activeKey || DESIGN_INTENT_KEY;

  return {
    ...state,
    activeKey,
    productSubjects: editableProductSubjects(savedDesignIntentRecord, productsSelected),
    // The wording of the section currently shown, for a control that edits one
    // section at a time.
    draft: String(state.drafts?.[activeKey] || ''),
    hasAcceptedNarrative,
    canEdit: hasAcceptedNarrative,
    isBusy: state.status === EDIT_STATUS.SAVING,
    isEditing: state.status === EDIT_STATUS.EDITING || state.status === EDIT_STATUS.SAVING,
    open,
    setDraft,
    setSectionDraft,
    setActiveSection,
    save,
    cancel,
    dismissError,
  };
}

export default useEditDesignIntent;