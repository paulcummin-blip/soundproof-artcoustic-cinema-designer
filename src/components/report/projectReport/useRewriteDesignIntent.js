/**
 * useRewriteDesignIntent.js
 * -------------------------
 * The deliberate "Rewrite with ADI" flow for a saved Project Report's Design
 * Intent (REPORT-07E).
 *
 * This sits BESIDE the Edit Design Intent action, it does not replace it. Edit
 * remains a pure manual edit of the finished wording, with no provider call.
 * Rewrite asks ADI for a fresh Design Intent and shows it for review before
 * anything is written.
 *
 * The generation is the existing generate-only path of the existing writer
 * (`generateReportDesignIntent` with `generate_only: true`): the same frozen
 * report evidence, the same writer input, the same validator, and the current
 * ADI Language and ADI Knowledge guidance, because the prompt is built at call
 * time. Because it is the generate-only path, the stored narrative is NEVER
 * reused: a deliberate rewrite always makes a genuine writer request. Nothing is
 * written in this mode.
 *
 * Accepting commits the reviewed record through the existing write path
 * (`commitReportDesignIntent`), which touches only `payload.design_intent`. If
 * the designer changed the proposed wording before accepting, the commit carries
 * the same evidence fingerprints with the designer's wording and is marked as a
 * manual edit — the established manual-edit record shape, not a new one.
 *
 * Cancelling writes nothing and leaves the accepted wording exactly as it was.
 */
import { useCallback, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { documentEditingFields } from '@/components/state/documentEditingAuthority';
import { buildManualEditRecord } from './designIntentManualEditRecord';

/** The shared event that tells the report to reload its saved Design Intent. */
const INTENT_UPDATED_EVENT = 'adi-design-intent-updated';

/** The minimum length a finished Design Intent paragraph must carry. */
const MIN_TEXT_LENGTH = 120;

/** What the designer is told when ADI could not write a new version. */
const FAILURE_COPY = 'ADI could not write a new Design Intent just now. Your existing wording is unchanged.';

export const REWRITE_STATUS = Object.freeze({
  IDLE: 'idle',
  GENERATING: 'generating',
  REVIEW: 'review',
  SAVING: 'saving',
  FAILED: 'failed',
});

const EMPTY = {
  status: REWRITE_STATUS.IDLE,
  proposedText: '',
  proposedRecord: null,
  draft: '',
  error: null,
};

export function useRewriteDesignIntent({ projectId = null, versionId = null } = {}) {
  const [state, setState] = useState(EMPTY);

  /**
   * One fresh writer request. Always generate-only: no reuse of the stored
   * narrative, and nothing written until the designer accepts.
   */
  const generate = useCallback(async () => {
    if (!projectId || !versionId) return;
    setState({ status: REWRITE_STATUS.GENERATING, proposedText: '', proposedRecord: null, draft: '', error: null });
    try {
      const response = await base44.functions.invoke('generateReportDesignIntent', {
        ...documentEditingFields(projectId),
        project_id: projectId,
        version_id: versionId,
        generate_only: true,
      });
      const data = response?.data || {};
      const text = typeof data.text === 'string' ? data.text.trim() : '';
      if (data.ok === true && text) {
        setState({
          status: REWRITE_STATUS.REVIEW,
          proposedText: text,
          proposedRecord: data.record || null,
          draft: text,
          error: null,
        });
      } else {
        setState({ status: REWRITE_STATUS.FAILED, proposedText: '', proposedRecord: null, draft: '', error: FAILURE_COPY });
      }
    } catch {
      setState({ status: REWRITE_STATUS.FAILED, proposedText: '', proposedRecord: null, draft: '', error: FAILURE_COPY });
    }
  }, [projectId, versionId]);

  const open = useCallback(() => { generate(); }, [generate]);

  /** Ask ADI for another version of the proposal. Nothing is written. */
  const rewriteAgain = useCallback(() => { generate(); }, [generate]);

  const setDraft = useCallback((draft) => {
    setState((prev) => (prev.status === REWRITE_STATUS.REVIEW ? { ...prev, draft } : prev));
  }, []);

  const cancel = useCallback(() => { setState(EMPTY); }, []);

  /**
   * Commit the reviewed wording through the existing write path. The designer's
   * acceptance is what writes: the previous wording is replaced only here.
   */
  const accept = useCallback(async () => {
    if (!projectId || !versionId) return;
    const text = String(state.draft || '').trim();
    if (text.length < MIN_TEXT_LENGTH) {
      setState((prev) => ({
        ...prev,
        status: REWRITE_STATUS.REVIEW,
        error: 'The Design Intent needs at least a short paragraph. Add a little more before accepting.',
      }));
      return;
    }
    if (!state.proposedRecord) {
      setState((prev) => ({ ...prev, status: REWRITE_STATUS.REVIEW, error: FAILURE_COPY }));
      return;
    }
    const unchanged = text === String(state.proposedText || '').trim();
    setState((prev) => ({ ...prev, status: REWRITE_STATUS.SAVING, error: null }));
    try {
      let record = state.proposedRecord;
      if (!unchanged) {
        // The designer edited ADI's proposal before accepting it: keep every
        // evidence fingerprint and pin the designer's own wording to them.
        let editedBy = null;
        try {
          const me = await base44.auth.me();
          editedBy = me?.full_name || me?.email || null;
        } catch { /* edited_by is best-effort */ }
        record = buildManualEditRecord(state.proposedRecord, text, {
          editedBy,
          now: new Date().toISOString(),
        });
      }
      const response = await base44.functions.invoke('commitReportDesignIntent', {
        ...documentEditingFields(projectId),
        project_id: projectId,
        version_id: versionId,
        narrative_record: record,
      });
      const data = response?.data || {};
      if (data.ok === true) {
        setState(EMPTY);
        // The report reloads the accepted wording from the same authority every
        // read uses; reopening later restores it without generating anything.
        window.dispatchEvent(new Event(INTENT_UPDATED_EVENT));
      } else {
        setState((prev) => ({
          ...prev,
          status: REWRITE_STATUS.REVIEW,
          error: 'The new Design Intent could not be saved. Your existing wording is unchanged.',
        }));
      }
    } catch {
      setState((prev) => ({
        ...prev,
        status: REWRITE_STATUS.REVIEW,
        error: 'The new Design Intent could not be saved. Your existing wording is unchanged.',
      }));
    }
  }, [projectId, versionId, state.draft, state.proposedText, state.proposedRecord]);

  return {
    ...state,
    isOpen: state.status !== REWRITE_STATUS.IDLE,
    isGenerating: state.status === REWRITE_STATUS.GENERATING,
    isReviewing: state.status === REWRITE_STATUS.REVIEW,
    isSaving: state.status === REWRITE_STATUS.SAVING,
    isFailed: state.status === REWRITE_STATUS.FAILED,
    open,
    rewriteAgain,
    setDraft,
    accept,
    cancel,
  };
}

export default useRewriteDesignIntent;