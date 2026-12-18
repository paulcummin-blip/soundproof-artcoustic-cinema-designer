import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { documentEditingFields } from '@/components/state/documentEditingAuthority';

const link = 'text-sm text-[#213428] underline underline-offset-4';

/**
 * Original Correspondence ▸ — read-only. The saved text is fetched only when the
 * dealer deliberately opens it (one call to the project's own access-checked
 * `read_correspondence` action), so full email chains are never loaded with project
 * lists, calculations or documents. No AI request is involved.
 */
export default function OriginalCorrespondence({ projectId, versionId }) {
  const [state, setState] = useState({ status: 'idle', records: [] });

  const load = async () => {
    setState({ status: 'loading', records: [] });
    try {
      const res = (await base44.functions.invoke('manageClientBrief', {
        action: 'read_correspondence',
        project_id: projectId,
        version_id: versionId || undefined,
        ...documentEditingFields(projectId),
      })).data;
      setState({ status: 'ready', records: Array.isArray(res?.records) ? res.records : [] });
    } catch {
      setState({ status: 'error', records: [] });
    }
  };

  return (
    <details
      className="rounded-lg border border-[#deddd6] bg-[#faf9f6] p-3"
      onToggle={(e) => { if (e.currentTarget.open && state.status === 'idle') load(); }}
    >
      <summary className="cursor-pointer text-sm font-medium text-[#213428]">Original Correspondence</summary>
      <div className="mt-3 text-sm text-[#1B1A1A]">
        {state.status === 'loading' && <p role="status" className="text-[#545953]">Opening…</p>}
        {state.status === 'error' && (
          <p role="alert" className="text-[#8b4025]">
            The original correspondence could not be opened. <button type="button" className={link} onClick={load}>Try again</button>
          </p>
        )}
        {state.status === 'ready' && !state.records.some((r) => r.text) && (
          <p className="text-[#545953]">No original correspondence was saved with this project.</p>
        )}
        {state.status === 'ready' && state.records.filter((r) => r.text).map((r) => (
          <div key={r.id} className="max-h-96 overflow-y-auto whitespace-pre-wrap break-words rounded-md border border-[#e6e4dd] bg-white p-3 leading-relaxed">
            {r.text}
          </div>
        ))}
        <p className="mt-2 text-xs text-[#545953]">
          Kept for reference only. It is not part of the Client Brief and is not used in client documents.
        </p>
      </div>
    </details>
  );
}