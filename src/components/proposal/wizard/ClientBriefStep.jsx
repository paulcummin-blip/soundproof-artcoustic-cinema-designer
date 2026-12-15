import React from 'react';
import BriefEditor from '@/components/projects/ClientBrief';
import ComparisonMessagePrompt from '@/components/proposal/wizard/ComparisonMessagePrompt';
import { useDesignContextClarifications } from '@/components/proposal/wizard/useDesignContextClarifications';
export default function ClientBriefStep({
  value,
  store,omit,setOmit,dirty,onDirty,previous,
  projectId,
  selectedVersionIds,
  proposalType,
  engineeringSnapshot,
  versionSnapshots,
  versionsLoading,
  snapshotLoading,
  existingClarifications = [],
  onClarifications,
}) {
  // The clarification questions ADI asks about this design are still fetched
  // from the same evidence the suggestion chips read. The chip UI is gone; the
  // questions are preserved so the Clarify step still works.
  useDesignContextClarifications({
    projectId,
    selectedVersionIds,
    proposalType,
    engineeringSnapshot,
    versionSnapshots,
    versionsLoading,
    snapshotLoading,
    clientBrief: value,
    existingClarifications,
    onClarifications,
  });

  return (
    <div>
      {!omit && <BriefEditor key={projectId} projectId={projectId} versionId={selectedVersionIds[0]} store={store} onDirty={onDirty}/>}
      {previous && previous!==value && <details className="my-4 text-sm"><summary>Previous proposal wording · for review only</summary><p className="whitespace-pre-line">{previous}</p></details>}
      {dirty ? <p className="text-sm mt-3">Save the brief or discard changes to continue.</p>
        : <label className="flex items-center gap-2 mt-4 text-sm"><input type="checkbox" checked={omit} onChange={e=>setOmit(e.target.checked)}/>Use the design alone for this proposal</label>}
      <ComparisonMessagePrompt projectId={projectId} />
    </div>
  );
}
