import { useCallback, useEffect, useRef, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { readWithRecovery } from '@/components/adi/designContext/contextReadRecovery';
import { contextRevision } from '@/components/adi/designContext/designContextPersistence';
import { saveAndVerifyDesignContext } from '@/components/adi/designContext/saveAndVerifyDesignContext';
import { getEditingControlState } from '@/components/state/editingControlStore';
import { isSharedProject } from '@/components/state/sharedProjectStore';
import { documentEditingFields } from '@/components/state/documentEditingAuthority';
import { loadDraft, saveFailureMessage } from './designContextEditModel';

const IDLE = { status: 'idle', record: null, baseline: loadDraft(null) };

/**
 * The saved Design Context of ONE design version of a project.
 *
 * Reading is the existing read-only request: it asks no question, calls no AI and
 * recalculates nothing. It only runs once the section is opened (`enabled`) and again
 * when the version changes. Saving goes through the existing save function, which
 * verifies the write by reading the record back; it names only that version, so another
 * version's context can never be touched.
 */
export default function useVersionDesignContext({ projectId, versionId, enabled }) {
  const [state, setState] = useState(IDLE);
  const [attempt, setAttempt] = useState(0);
  const live = useRef(0);

  useEffect(() => {
    if (!enabled || !projectId || !versionId) { setState(IDLE); return undefined; }
    const token = ++live.current;
    const current = () => live.current === token;
    setState({ ...IDLE, status: 'loading' });
    readWithRecovery(() => base44.functions.invoke('discoverDesignContextQuestions', {
      project_id: projectId, version_id: versionId, read_only: true,
    }), current).then((res) => {
      if (!current()) return;
      if (res?.data?.ok !== true) { setState({ ...IDLE, status: 'failed' }); return; }
      const record = res.data.record || null;
      setState({ status: 'loaded', record, baseline: loadDraft(record) });
    }).catch(() => { if (current()) setState({ ...IDLE, status: 'failed' }); });
    return () => { live.current += 1; };
  }, [projectId, versionId, enabled, attempt]);

  const reload = useCallback(() => setAttempt((n) => n + 1), []);

  /** Save the staged changes for this version and confirm them by reading them back. */
  const save = useCallback(async ({ incoming, removedIds, note }) => {
    const editing = documentEditingFields(projectId).editing_session ? getEditingControlState() : undefined;
    try {
      await saveAndVerifyDesignContext({
        base44, projectId, versionId,
        items: incoming, removedQuestionIds: removedIds, projectContext: note, forceSave: true,
        shared: Boolean(editing) || isSharedProject(projectId),
        editingControl: editing,
        expectedRevision: contextRevision(state.record),
      });
    } catch (error) {
      return { ok: false, message: saveFailureMessage(error) };
    }
    reload();
    return { ok: true };
  }, [projectId, versionId, state.record, reload]);

  return { ...state, reload, save };
}