import React, { useEffect, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { documentEditingFields } from '@/components/state/documentEditingAuthority';
import InstallerCommentsField from '@/components/projects/InstallerCommentsField';

/**
 * Installer's Comments of an existing project. The saved text is read once through the
 * project's own access-checked `read` action and shown in the same growing field used at
 * creation. Edits are reported to the dialog (`onState`) and saved with "Save Changes";
 * nothing is written here, and no ADI request is made. Kept apart from the Client Brief
 * and from Private Team Notes.
 */
export default function EditInstallerComments({ projectId, versionId, onState }) {
  const [state, setState] = useState({ loaded: false, saved: '', draft: '' });

  useEffect(() => {
    let live = true;
    setState({ loaded: false, saved: '', draft: '' });
    if (!projectId) return undefined;
    base44.functions.invoke('manageClientBrief', {
      action: 'read',
      project_id: projectId,
      version_id: versionId || undefined,
      ...documentEditingFields(projectId),
    }).then((res) => {
      const text = typeof res?.data?.installer_comments === 'string' ? res.data.installer_comments : '';
      if (live) setState({ loaded: true, saved: text, draft: text });
    }).catch(() => {});
    return () => { live = false; };
  }, [projectId, versionId]);

  useEffect(() => { onState?.(state); }, [state, onState]);

  // Until the saved text has been read the field is not shown, so existing comments can never be replaced blind.
  if (!state.loaded) return null;
  return (
    <InstallerCommentsField
      value={state.draft}
      onChange={(draft) => setState((s) => ({ ...s, draft }))}
    />
  );
}