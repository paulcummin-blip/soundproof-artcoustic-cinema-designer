import React, { useEffect, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { documentEditingFields } from '@/components/state/documentEditingAuthority';

/**
 * Installer's Comments as saved with the project, shown read-only when the project is
 * reopened. Kept apart from the Client Brief (the client's requirements) and from
 * Private Team Notes. Nothing is shown when the project has none.
 */
export default function SavedInstallerComments({ projectId, versionId }) {
  const [text, setText] = useState('');

  useEffect(() => {
    let live = true;
    setText('');
    if (!projectId) return undefined;
    base44.functions.invoke('manageClientBrief', {
      action: 'read',
      project_id: projectId,
      version_id: versionId || undefined,
      ...documentEditingFields(projectId),
    }).then((res) => {
      if (live && typeof res?.data?.installer_comments === 'string') setText(res.data.installer_comments);
    }).catch(() => {});
    return () => { live = false; };
  }, [projectId, versionId]);

  if (!text.trim()) return null;
  return (
    <section aria-label="Installer's Comments" className="rounded-lg border border-[#deddd6] bg-[#faf9f6] p-3 text-sm">
      <h4 className="font-semibold text-[#1B1A1A]">Installer's Comments</h4>
      <p className="mt-2 whitespace-pre-wrap break-words leading-relaxed text-[#1B1A1A]">{text}</p>
      <p className="mt-2 text-xs text-[#545953]">
        Your professional design direction. A recommendation here is not recorded as agreed by the client.
      </p>
    </section>
  );
}