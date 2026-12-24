import React, { useMemo, useState } from 'react';
import { buildProposalReportTitle } from '@/components/report/reportPdfTitle';
import { resolveProposalExportSource } from '@/components/library/issuedDocument/proposalExportSource';
import TranslationDialog from './TranslationDialog';

/**
 * Translate, beside the Client Proposal's own document actions. The server decides whether
 * the English is approved. The proposal's print composition must be mounted.
 */
export default function TranslateProposalButton({ proposal, identity, projectName, versionNames, photoLayout = '', className, disabled = false }) {
  const [open, setOpen] = useState(false);
  const document = useMemo(() => ({
    type: 'proposal', projectId: proposal?.project_id, versionId: proposal?.version_id || null, proposalId: proposal?.id,
    accountId: proposal?.account_id || null, photoLayout,
    filename: async () => {
      const who = await identity();
      return buildProposalReportTitle(who?.projectName || projectName, proposal.proposal_type, {
        dealerName: who?.dealerName, clientName: who?.clientName, projectReference: who?.projectReference, versionNames: who?.versionNames || versionNames,
      });
    },
    resolveSource: () => resolveProposalExportSource(proposal),
  }), [open]); // eslint-disable-line react-hooks/exhaustive-deps -- fixed for one visit, so a re-render never restarts it
  return (
    <>
      <button type="button" className={className} disabled={disabled} onClick={() => setOpen(true)}>Translate</button>
      {open && <TranslationDialog document={document} onClose={() => setOpen(false)} />}
    </>
  );
}