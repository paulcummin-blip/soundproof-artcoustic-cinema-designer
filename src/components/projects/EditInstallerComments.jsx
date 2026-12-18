import React, { useCallback, useEffect, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { documentEditingFields } from '@/components/state/documentEditingAuthority';
import InstallerCommentsField from '@/components/projects/InstallerCommentsField';
import InstallerCommentsLoadState from '@/components/projects/InstallerCommentsLoadState';

const LOADING = { status: 'loading', saved: '', draft: '' };

/**
 * Installer's Comments of an existing project. The saved text is read once through the
 * project's own access-checked `read` action and shown in the same growing field used at
 * creation. Edits are reported to the dialog (`onState`) and saved with "Save Changes";
 * nothing is written here, and no ADI request is made. Kept apart from the Client Brief
 * and from Private Team Notes.
 *
 * Three states are told apart: loading, loaded (possibly empty) and could not be loaded.
 * The field appears only once the saved text has actually been read, and a failed read
 * offers Retry instead of an empty field, so existing comments can never be replaced blind.
 * A Retry is the only extra read, and only after a failure.
 */
export default function EditInstallerComments({ projectId, versionId, onState }) {
  const [state, setState] = useState(LOADING);
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    let live = true;
    setState(LOADING);
    if (!projectId) return undefined;
    base44.functions.invoke('manageClientBrief', {
      action: 'read',
      project_id: projectId,
      version_id: versionId || undefined,
      ...documentEditingFields(projectId),
    }).then((res) => {
      if (!live) return;
      const text = res?.data && typeof res.data.installer_comments === 'string' ? res.data.installer_comments : null;
      // A response that does not carry the comments field is a failed read, not "no comments".
      setState(text === null ? { status: 'failed', saved: '', draft: '' } : { status: 'loaded', saved: text, draft: text });
    }).catch(() => {
      if (live) setState({ status: 'failed', saved: '', draft: '' });
    });
    return () => { live = false; };
  }, [projectId, versionId, attempt]);

  // The dialog only ever sees `loaded` as true once the saved text has been read.
  useEffect(() => {
    onState?.({ loaded: state.status === 'loaded', failed: state.status === 'failed', saved: state.saved, draft: state.draft });
  }, [state, onState]);

  if (state.status !== 'loaded') {
    return <InstallerCommentsLoadState failed={state.status === 'failed'} onRetry={retry} />;
  }
  return (
    <InstallerCommentsField
      value={state.draft}
      onChange={(draft) => setState((s) => ({ ...s, draft }))}
    />
  );
}