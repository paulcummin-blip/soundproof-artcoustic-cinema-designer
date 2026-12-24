import React from 'react';
import ProposalBriefForm from './ProposalBriefForm';
import ComparisonMessagePrompt from '@/components/proposal/wizard/ComparisonMessagePrompt';
import { useDesignContextClarifications } from '@/components/proposal/wizard/useDesignContextClarifications';
export default function ClientBriefStep({
  value,
  briefForm,previous,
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
      <ProposalBriefForm {...briefForm}/>
      {previous && previous!==value && <details className="my-4 text-sm"><summary>Previous proposal wording · for review only</summary><p className="whitespace-pre-line">{previous}</p></details>}
      <ComparisonMessagePrompt projectId={projectId} />
    </div>
  );
}
