/**
 * DesignReviewTechnicalReportButton
 * ---------------------------------
 * The Technical Report action in the Design Review header, connected to the
 * ONE authoritative Technical Report workflow.
 *
 *   current registered PDF  -> retrieve that exact stored PDF (the same file
 *                              the Project Library and Documents & Assets open);
 *                              nothing is regenerated or registered again
 *   no current report       -> the normal creation workflow (Design Context
 *                              review, then the report renderer, which captures,
 *                              prepares the illustration, stores, verifies and
 *                              registers before the report is ready)
 *
 * This component never prints, captures, stores or registers anything itself.
 */

import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FileText } from 'lucide-react';
import useDocumentWorkflowStatus from '@/components/documentWorkflow/useDocumentWorkflowStatus';
import { useDocumentCreationReadiness } from '@/components/documentWorkflow/useDocumentCreationReadiness';
import { resolveSavedDesignContext } from '@/components/adi/designContext/resolveSavedDesignContext';
import { downloadIssuedDocument } from '@/components/library/issuedDocument/issuedDocumentActions';
import { isSharedProject } from '@/components/state/sharedProjectStore';
import { isSharedReadOnly } from '@/components/state/sharedEditAuthority';
import {
  TECHNICAL_REPORT_ACTION,
  buildReportRendererUrl,
  resolveTechnicalReportAction,
} from '@/components/report/technical/technicalReportIssuance';

export default function DesignReviewTechnicalReportButton({ projectId, versionId = null, priceData = null, style = {} }) {
  const navigate = useNavigate();
  const status = useDocumentWorkflowStatus({ projectId, versionId });
  const creation = useDocumentCreationReadiness({ projectId, versionId, priceData });
  const [busy, setBusy] = useState(false);

  const report = status.technicalReport || {};
  const action = resolveTechnicalReportAction({
    state: report.state,
    hasStoredFile: !!(report.record?.file_uri || report.record?.file_url),
    canCreate: creation.canCreate,
    canWrite: !isSharedReadOnly(projectId),
    loading: !!status.loading || !versionId,
  });
  const disabled = !projectId || action.disabled || busy;

  const handleClick = async () => {
    if (disabled) return;
    if (action.kind === TECHNICAL_REPORT_ACTION.RETRIEVE) {
      setBusy(true);
      try {
        await downloadIssuedDocument(report.record);
      } catch (error) {
        alert(error?.message || 'This document could not be downloaded.');
      } finally {
        setBusy(false);
      }
      return;
    }
    if (action.kind !== TECHNICAL_REPORT_ACTION.CREATE) return;
    // Report creation reads the project context already saved for this version
    // and never asks design questions.
    setBusy(true);
    let proceed;
    try {
      proceed = await resolveSavedDesignContext({ projectId, versionId });
    } catch (error) {
      alert(error?.message || 'The saved project context could not be read. Please try again.');
      return;
    } finally {
      setBusy(false);
    }
    navigate(buildReportRendererUrl({
      projectId,
      versionId,
      shared: isSharedProject(projectId),
      updateReport: true,
      autoStore: true,
      regenerateIntent: true,
      skipQuestionIds: proceed.skippedQuestionIds,
      contextRevision: proceed.contextRevision,
    }));
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        disabled={disabled}
        title={action.reason || action.label}
        style={{ ...style, opacity: disabled ? 0.5 : 1 }}
      >
        <FileText style={{ width: 16, height: 16, color: '#625143' }} />
        {action.label}
      </button>
    </>
  );
}