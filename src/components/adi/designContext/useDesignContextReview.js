import { readWithRecovery } from './contextReadRecovery';
import { getSharedReadContext } from '@/components/state/sharedProjectStore';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { getEditingControlState } from '@/components/state/editingControlStore';
import DesignContextDialog from './DesignContextDialog';
import { saveAndVerifyDesignContext } from './saveAndVerifyDesignContext';

/** One review promise: it resolves true only after save acknowledgement AND read-back. */
export function useDesignContextReview({ projectId = null, versionId = null } = {}) {
  const [status, setStatus] = useState('idle');
  const [questions, setQuestions] = useState([]);
  const [savedItems, setSavedItems] = useState([]);
  const [draftRows, setDraftRows] = useState(null);
  const [projectContext, setProjectContext] = useState('');
  const [error, setError] = useState(null);
  const resolverRef = useRef(null);
  const pendingRef = useRef(null);
  const savingRef = useRef(false);
  const discoveredRef = useRef(false);
  const sharedContextRef = useRef(false);
  const discoverRef = useRef(null);
  const skippedQuestionIdsRef = useRef([]);
  const deferredIdsRef = useRef([]);
  const confirmedRevisionRef = useRef(null);
  const baseline = useRef(null);
  const identity = getSharedReadContext().identity;
  const draftKey = 'soundproof-design-context-draft:' + JSON.stringify([identity, projectId, versionId]);
  const readDraft = () => { if (!identity) return null; try { return JSON.parse(window.sessionStorage.getItem(draftKey) || 'null'); } catch { return null; } };
  const rememberDraft = (rows, note) => { if (!identity) return; try { window.sessionStorage.setItem(draftKey, JSON.stringify({rows, note, revision: baseline.current?.context_revision, design: baseline.current?.design_revision})); } catch { /* answers remain in the open dialog */ } };
  const clearDraft = () => { try { window.sessionStorage.removeItem(draftKey); } catch { /* no authority lives here */ } };
  const finish = value => {
    const resolve = resolverRef.current;
    resolverRef.current = null;
    pendingRef.current = null;
    if (resolve) resolve(value);
  };

  const review = useCallback(() => {
    if (pendingRef.current) return pendingRef.current;
    if (!projectId || !versionId) return Promise.resolve(false);
    confirmedRevisionRef.current = null;
    skippedQuestionIdsRef.current = [];
    deferredIdsRef.current = [];
    setError(null);
    setDraftRows(null);
    baseline.current = null;
    setQuestions([]);
    setSavedItems([]);
    setProjectContext('');
    setStatus('discovering');
    const pending = new Promise(resolve => { resolverRef.current = resolve; });
    pendingRef.current = pending;
    discoveredRef.current = false;
    const discover = async () => {
      setStatus('discovering');
      setError(null);
      try {
        const active = () => pendingRef.current === pending && getSharedReadContext().identity === identity;
        const response = await readWithRecovery(() => base44.functions.invoke('discoverDesignContextQuestions', {
          project_id: projectId, version_id: versionId,
        }), active);
        if (!active()) return;
        const data = response?.data;
        if (data?.ok !== true) throw new Error('Design Context could not be loaded. Please retry.');
        baseline.current = data;
        const draft = readDraft();
        const restore = draft && !!data.context_revision && !!data.design_revision && draft.revision === data.context_revision && draft.design === data.design_revision;
        if (restore) setDraftRows(draft.rows);
        discoveredRef.current = true;
        sharedContextRef.current = data.shared_context === true;
        deferredIdsRef.current = Array.isArray(data.deferred_question_ids) ? data.deferred_question_ids : [];
        setQuestions(data.questions || []);
        setSavedItems(data.saved_items || []);
        setProjectContext(restore ? draft.note || '' : (typeof data.project_context === 'string' ? data.project_context : ''));
        if (!(data.questions || []).length) {
          // No meaningful unanswered question: report creation proceeds without a dialogue.
          // There is no user input and no mutation to verify.
          const revision = data.context_revision || await saveAndVerifyDesignContext({ base44, projectId, versionId, shared: sharedContextRef.current });
          if (!resolverRef.current) return;
          confirmedRevisionRef.current = revision;
          setStatus('idle');
          finish({ contextRevision: revision, skippedQuestionIds: [] });
          return;
        }
        setStatus('reviewing');
      } catch (err) {
        // No successful review is manufactured after a read or save failure.
        if (pendingRef.current !== pending) return;
        discoveredRef.current = false;
        setError('We couldn’t load the questions.');
        setStatus('reviewing');
      }
    };
    discoverRef.current = discover;
    void discover();
    return pending;
  }, [projectId, versionId, identity]);

  const proceed = useCallback(async (rows, projectContextText = null) => {
    if (savingRef.current || !resolverRef.current) return;
    if (!discoveredRef.current) { void discoverRef.current?.(); return; }
    savingRef.current = true;
    setStatus('saving');
    setError(null);
    const pending = pendingRef.current;
    rememberDraft(rows, projectContextText);
    const skippedIds = [...(rows || []).filter(row => row.status === 'skipped' || row.status === 'unanswered').map(row => row.question_id).filter(Boolean),
      ...deferredIdsRef.current];
    // Clearing notes that were saved earlier is a change that must be written and verified.
    const asNote = value => (typeof value === 'string' && value.trim()) || null;
    const clearsSavedNote = asNote(projectContextText) === null && asNote(baseline.current?.project_context) !== null;
    const items = (rows || []).filter(row => row.status === 'answered' || row.status === 'no_reason')
      .map(row => ({ question_id: row.question_id, question: row.question, area: row.area,
        status: row.status, answer: row.status === 'answered' ? (row.answer || '').trim() : null,
        decision_fingerprint: row.decision_fingerprint }));
    try {
      const revision = await saveAndVerifyDesignContext({
        base44, projectId, versionId, items, projectContext: projectContextText, forceSave: clearsSavedNote,
        shared: sharedContextRef.current, editingControl: getEditingControlState(),
        expectedRevision: baseline.current?.context_revision, designRevision: baseline.current?.design_revision,
        current: () => pendingRef.current === pending && getSharedReadContext().identity === identity,
      });
      if (pendingRef.current !== pending) return;
      confirmedRevisionRef.current = revision;
      skippedQuestionIdsRef.current = skippedIds;
      setProjectContext(typeof projectContextText === 'string' ? projectContextText.trim() : (projectContext || ''));
      clearDraft();
      setStatus('idle');
      finish({ contextRevision: revision, skippedQuestionIds: skippedIds });
    } catch (err) {
      if (pendingRef.current !== pending) return;
      const code = err?.response?.status ?? err?.status;
      setError(code === 409 ? 'Check the latest design and answers before continuing.'
        : [401,403,404].includes(code) ? 'Check your access before continuing.'
        : 'We couldn’t confirm your answers were saved.');
      setStatus('reviewing');
      // Keep both the dialog instance and its current answer rows intact.
    } finally {
      savingRef.current = false;
    }
  }, [projectId, versionId, projectContext, identity]);

  // Skip continues report creation without writing anything: no answer is recorded and no
  // saved answer or note is touched. The current saved revision is what generation verifies.
  const skip = useCallback(async () => {
    if (savingRef.current || !resolverRef.current) return;
    if (!discoveredRef.current) { void discoverRef.current?.(); return; }
    const pending = pendingRef.current;
    const skippedIds = [...questions.map(q => q.question_id).filter(Boolean), ...deferredIdsRef.current];
    const revision = baseline.current?.context_revision
      || await saveAndVerifyDesignContext({ base44, projectId, versionId, shared: sharedContextRef.current });
    if (pendingRef.current !== pending) return;
    confirmedRevisionRef.current = revision;
    skippedQuestionIdsRef.current = skippedIds;
    clearDraft();
    setStatus('idle');
    finish({ contextRevision: revision, skippedQuestionIds: skippedIds });
  }, [projectId, versionId, questions, identity]);

  const cancel = useCallback(() => {
    if (savingRef.current) return;
    setStatus('idle');
    skippedQuestionIdsRef.current = [];
    confirmedRevisionRef.current = null;
    finish(false);
  }, []);

  useEffect(() => () => { finish(false); }, [projectId, versionId, identity]);

  // Stable component identity: a saving/error transition must not remount the
  // textareas and replace unsaved edits with the previously stored answers.
  const dialogPropsRef = useRef(null);
  dialogPropsRef.current = {
    open: status !== 'idle', isDiscovering: status === 'discovering', isSaving: status === 'saving',
    questions, savedItems, draftRows, projectContext, error, onProceed: proceed, onSkip: skip, onCancel: cancel,
  };
  const Dialog = React.useMemo(() => function DesignContextDialogBound() {
    return React.createElement(DesignContextDialog, dialogPropsRef.current);
  }, []);
  const getSkippedQuestionIds = useCallback(() => [...skippedQuestionIdsRef.current], []);
  const getConfirmedRevision = useCallback(() => confirmedRevisionRef.current, []);
  return { review, proceed, skip, cancel, Dialog, error, getSkippedQuestionIds, getConfirmedRevision,
    isReviewing: status !== 'idle' };
}
export default useDesignContextReview;