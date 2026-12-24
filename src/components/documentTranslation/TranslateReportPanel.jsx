import React, { useState } from 'react';
import { verifyTechnicalAppendix } from '@/components/report/client/verifyTechnicalAppendix';
import { findReportPrintNode } from '@/components/report/reportPrintWindow';
import TranslationDialog from './TranslationDialog';

/**
 * The Technical Report's translation, over the report's own mounted pages. The report is
 * opened to be read: nothing is generated, saved or issued by opening it here.
 */
export default function TranslateReportPanel({ ready, message, issuedDocument, filename, onClose }) {
  const [opened, setOpened] = useState(null);
  if (!opened && ready) {
    setOpened({
      type: 'technical', projectId: issuedDocument.projectId, versionId: issuedDocument.versionId, accountId: issuedDocument.accountId,
      verify: () => verifyTechnicalAppendix(findReportPrintNode('.client-report-root'), issuedDocument),
      filename: async () => filename, resolveSource: async () => issuedDocument.resolveSource(),
    });
  }
  if (opened) return <TranslationDialog document={opened} onClose={onClose} />;
  return (
    <div className="client-report-screen-only fixed inset-0 z-40 grid place-content-center gap-4 bg-[#F1F0EE] p-6 text-center text-[#213428]">
      <p role="status">{message}</p>
      <button type="button" className="min-h-11 font-semibold underline" onClick={onClose}>Back to the report</button>
    </div>
  );
}