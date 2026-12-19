import { verifyTechnicalAppendix } from './verifyTechnicalAppendix';
import { documentEditingFields } from '@/components/state/documentEditingAuthority';
/**
 * useClientReportPdfExport
 * ------------------------
 * Issuance lifecycle for the Technical Report PDF.
 *
 * There is ONE authoritative PDF. It is captured from the report's own print
 * composition, assembled, uploaded to private storage, verified byte for byte,
 * and registered in the Project Library. Only after all of that has been
 * confirmed does the publication read "complete" (Report ready).
 *
 * This hook never renders a second copy of the report for the browser. It opens
 * no print window and no print dialogue, and it offers no download: once the
 * document is registered the dealer retrieves that exact stored PDF from the
 * Project Library (StoredTechnicalReport / Documents & Assets), and any later
 * printing uses that same file.
 *
 * Recovery (REPORT-03B) is unchanged and never regenerates or duplicates:
 *   - PDF creation failed      → retry creates the PDF from the held snapshot
 *   - storage failed           → retry stores the held PDF
 *   - outcome uncertain        → retry reconciles the existing upload / record
 *   - registered               → the existing stored PDF is retrieved
 */

import { useState, useCallback, useRef, useSyncExternalStore } from "react";
import { buildProjectReportTitle } from "@/components/report/reportPdfTitle";
import { findReportPrintNode } from "@/components/report/reportPrintWindow";
import {
  snapshotIssuedComposition,
} from "@/components/library/issuedDocument/recordIssuedExport";
import {
  storeProjectReportPublication,
  retryPublicationDocument,
  PUBLICATION_DOCUMENT,
} from "@/components/report/projectReport/storeProjectReportPublication";
import { ensureReportRegistration } from './reportOperationRegistration';
import { monitorFailureFor } from './reportFailureStage';
import { base44 } from "@/api/base44Client";
import { beginExportDiagnostics, diag } from "@/components/library/exportDiagnostics";
import { isometricReportReady } from "@/components/report/isometric/isometricReportReadinessStore";

/**
 * REPORT-04B. Ends the recorder for this export and returns its final compact summary,
 * or undefined. Never throws: diagnostics cannot affect how an export ends.
 */
function finishDiagnostics(ref, outcome) {
  try {
    const summary = ref.current?.finish(outcome);
    ref.current = null;
    return summary || undefined;
  } catch {
    ref.current = null;
    return undefined;
  }
}

// Version metadata is optional — only present when the project has a saved
// named design version. The filename helper appends it when meaningful.

/** Names the failing document for System Health: fixed kinds only, never document content. */
const documentKindFor = (key) => (key === PUBLICATION_DOCUMENT.SPEAKER_DESIGN ? 'speaker_design' : 'technical_report');

/** The report's own root: the composition the capture pipeline takes the PDF from. */
const PRINT_NODE_SELECTOR = ".client-report-root";

/**
 * Lightweight diagnostic timings for one export. Records elapsed milliseconds
 * for each stage without logging any project content — only stage names and
 * messages the pipeline already reports.
 */
function createExportTimings() {
  const start = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
  const marks = [];
  return {
    mark(stage, message) {
      const now = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
      marks.push({ stage, message: String(message || '').slice(0, 120), elapsed_ms: Math.round(now - start) });
    },
    report() {
      if (marks.length === 0) return;
      const now = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
      console.info('[ReportExport] timings summary', { total_ms: Math.round(now - start), stages: marks });
    },
  };
}

export function useClientReportPdfExport({
  activePageCount,
  projectName,
  versionNumber,
  versionName,
  // Dealer, client name and project reference are optional filename segments:
  // the shared helper omits them when they are unavailable.
  dealerName = null,
  clientName = null,
  projectReference = null,
  // The issued PDF is stored, verified and registered before the report is
  // treated as ready. A browser download alone is not document creation.
  issuedDocument = null,
  // The version's Current Speaker Design, when this report carries one. Exporting
  // the report exports the schedule with it, against the SAME version, so the
  // Library holds both without the designer pressing a second button.
  speakerDesignCompanion = null,
}) {
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState(null);
  // The publication state: both the Project Report PDF and the companion
  // Speaker Design PDF must land before the publication is treated as complete.
  //   idle            — no export has run yet
  //   storing         — capture, upload, verification and registration in flight
  //   storage_pending — an acknowledgement is still outstanding (recoverable)
  //   complete        — both documents are stored, verified and registered
  //   incomplete      — one or both documents failed; retry resumes only that one
  // reportStored is the Technical Report's OWN verified outcome. It becomes true
  // the moment the report PDF is stored, verified and registered, so the report
  // is available immediately and never waits on the companion Speaker Design.
  const [publication, setPublication] = useState({
    status: "idle",
    failed: [],
    reportStored: false,
  });
  // Progress subscribers repaint only the small label, never all report pages.
  const progressStoreRef = useRef(null);
  if (!progressStoreRef.current) {
    let current = null;
    const listeners = new Set();
    progressStoreRef.current = {
      getSnapshot: () => current,
      subscribe: listener => { listeners.add(listener); return () => listeners.delete(listener); },
      set: value => { current = value; listeners.forEach(listener => listener()); },
    };
  }
  const exportTimingsRef = useRef(null);
  // Monitored operation ID for the current export, so progress is reported to
  // the backend watchdog. Null when no export is in flight.
  const operationIdRef = useRef(null);
  const registrationRef = useRef(null);
  const reportOperation = useCallback((action, payload = {}) => {
    if (!operationIdRef.current) return;
    base44.functions.invoke('manageMonitoredOperation', {
      action,
      operation_id: operationIdRef.current,
      ...payload,
    }).catch(() => {});
  }, []);
  const lastMonitorProgress = useRef({ stage: null, at: 0 });
  // REPORT-04B: compact timing recorder for the export in flight. Its summary travels with the
  // existing progress / complete / fail reports; it adds no writes of its own.
  const diagnosticsRef = useRef(null);
  const startDiagnostics = useCallback((options = {}) => {
    diagnosticsRef.current = beginExportDiagnostics({
      send: (snapshot) => reportOperation('progress', {
        stage: lastMonitorProgress.current.stage || 'readiness',
        diagnostics: snapshot,
      }),
      documentKind: 'technical_report',
      ...options,
    });
  }, [reportOperation]);
  const updateProgress = useCallback((progress) => {
    progressStoreRef.current.set(progress);
    if (exportTimingsRef.current) exportTimingsRef.current.mark(progress.stage, progress.message);
    console.info('[ReportExport]', progress.stage, progress.message);
    // Report stage change to the backend watchdog (fire-and-forget).
    const now = Date.now();
    if (progress.stage !== lastMonitorProgress.current.stage || now - lastMonitorProgress.current.at >= 10000) {
      lastMonitorProgress.current = { stage: progress.stage, at: now };
      reportOperation('progress', { stage: progress.stage, diagnostics: diagnosticsRef.current?.attach() || undefined });
    }
  }, [reportOperation]);
  const busyRef = useRef(false);
  // The export action itself, held stably so a failed Library storage can offer
  // "Retry export and store" against this very export.
  const retryExportRef = useRef(null);
  // The last export's stored parameters, held so a targeted retry can re-store
  // only the document that failed — from the SAME saved authority, without
  // regenerating the one that succeeded or re-running the whole export.
  const lastExportRef = useRef(null);
  // Documents already stored, verified and registered in THIS export. A verified
  // document is never captured, uploaded or registered a second time.
  const storedRef = useRef(new Set());
  const cleanup = useCallback(() => {
    if (busyRef.current) {
      busyRef.current = false;
      setExporting(false);
    }
  }, []);

  const handleExport = useCallback(async () => {
    if (exporting || busyRef.current || publication.status === 'storing') return;
    if (activePageCount === 0) return;

    const registrationKey = [issuedDocument?.projectId, issuedDocument?.versionId].join('|');
    if (!registrationRef.current || registrationRef.current.key !== registrationKey || registrationRef.current.confirmed) {
      registrationRef.current = { key: registrationKey, operationId: crypto.randomUUID() };
    }
    operationIdRef.current = registrationRef.current.operationId;
    lastExportRef.current = null;
    storedRef.current = new Set();

    const title = buildProjectReportTitle(
      projectName,
      { number: versionNumber, name: versionName },
      { dealerName, clientName, projectReference }
    );

    exportTimingsRef.current = createExportTimings();
    exportTimingsRef.current.mark('start', 'Export started');
    // Designer waiting time starts here: anything prepared before the click (the illustration) is
    // reported separately and is never counted as waiting.
    startDiagnostics({
      isometricReadyAtStart: issuedDocument?.projectId && issuedDocument?.versionId
        ? isometricReportReady(`${issuedDocument.projectId}::${issuedDocument.versionId}`)
        : null,
    });

    busyRef.current = true;
    setExporting(true);
    setError(null);

    // The Project Report PDF and the companion Speaker Design PDF are stored
    // together, from the SAME saved project/version authority and engineering
    // fingerprint, through the existing storage pipeline. Both are awaited
    // before the publication is treated as complete: if either fails, the
    // publication reads incomplete and a targeted retry re-stores only the
    // document that failed — never the one that succeeded.
    try {
      if (issuedDocument?.documentType === 'project') {
        updateProgress({ stage: 'registration', message: 'Confirming report storage registration…' });
        await diag.span('registration', () => ensureReportRegistration({ attempt: registrationRef.current,
          invoke: body => base44.functions.invoke('manageMonitoredOperation', { ...body, ...documentEditingFields(issuedDocument.projectId) }),
          projectId: issuedDocument.projectId, versionId: issuedDocument.versionId,
        }));
      } else {
        reportOperation('start', { operation_type: 'report_export',
          account_id: issuedDocument?.accountId || null, project_id: issuedDocument?.projectId || null,
          version_id: issuedDocument?.versionId || null, initial_stage: 'readiness' });
      }
      updateProgress({ stage: 'readiness', message: 'Preparing the completed report pages…' });
      if (issuedDocument?.documentType === 'project') {
        diag.spanSync('content_verify', () => verifyTechnicalAppendix(findReportPrintNode(PRINT_NODE_SELECTOR), issuedDocument));
      }
      // The first heavy synchronous step (cloning the composition): its start is checkpointed so
      // a pause inside it is still located by the stored evidence.
      const reportSnapshot = issuedDocument?.documentType
        ? await diag.span('content_snapshot', async () => snapshotIssuedComposition(issuedDocument.documentType), 'primary', { checkpoint: true })
        : null;
      const reportIdentity = issuedDocument?.documentType
        ? {
            ...issuedDocument,
            uploadOperationId: operationIdRef.current,
            recordRecoveryVersion: 1,
            filename: title,
            // A storage failure that could not be retried from the held PDF can
            // re-run this export, and says so on the button that does it.
            retryExport: () => retryExportRef.current?.(),
          }
        : null;
      const speakerDesignParams = (speakerDesignCompanion?.groups?.length > 0 && issuedDocument?.projectId)
        ? {
            groups: speakerDesignCompanion.groups,
            layout: speakerDesignCompanion.layout || null,
            projectName,
            // The dealer segment is the same one the report itself is named with, so
            // the schedule's own download and this stored copy cannot disagree.
            dealerName,
            clientName,
            projectReference,
            versionName,
            versionNumber,
            projectId: issuedDocument.projectId,
            versionId: issuedDocument.versionId || null,
            accountId: issuedDocument.accountId || null,
            resolveSource: issuedDocument.resolveSource || null,
            exportedBy: issuedDocument.exportedBy || null,
          }
        : null;

      lastExportRef.current = { reportIdentity, reportSnapshot, speakerDesignParams };
      setPublication({ status: "storing", failed: [], reportStored: false });

      // The report is ready only when the PDF has been created, stored, verified
      // and registered. Nothing is printed or offered for download before then.
      const outcome = await storeProjectReportPublication({
        reportIdentity,
        reportSnapshot,
        speakerDesignParams,
        onProgress: updateProgress,
        projectId: issuedDocument?.projectId || null,
        versionId: issuedDocument?.versionId || null,
      }).catch((storeError) => ({
        stored: [],
        failed: [{ key: PUBLICATION_DOCUMENT.PROJECT_REPORT, error: storeError?.message || 'The Technical Report could not be stored.' }],
        complete: false,
      }));

      exportTimingsRef.current?.mark('storage_result', outcome.complete ? 'complete' : outcome.storagePending ? 'storage_pending' : 'incomplete');
      // Each document's own verified outcome, tracked independently.
      (outcome.stored || []).forEach((key) => storedRef.current.add(key));
      const reportStored = storedRef.current.has(PUBLICATION_DOCUMENT.PROJECT_REPORT);
      const reportUnconfirmed = [...(outcome.failed || []), ...(outcome.pending || [])]
        .some((item) => item.key === PUBLICATION_DOCUMENT.PROJECT_REPORT);
      if (outcome.complete) {
        setPublication({ status: "complete", failed: [], reportStored: true });
        reportOperation('complete', { diagnostics: finishDiagnostics(diagnosticsRef, 'completed') });
      } else if (outcome.storagePending) {
        // A typed pending outcome (upload or record acknowledgement still
        // pending) is recoverable, not a terminal failure. The same receipt is
        // checked on retry — never a second upload or duplicate asset. The
        // monitor stays non-terminal: a later verified retry reconciles to
        // success through the existing complete action.
        setPublication({ status: "storage_pending", failed: outcome.pending, reportStored });
        setError(reportUnconfirmed
          ? 'The Technical Report is still being confirmed. Retry checks the same operation.'
          : null);
        reportOperation('progress', { stage: 'storage_pending', diagnostics: finishDiagnostics(diagnosticsRef, 'pending') });
      } else if (outcome.failed.length > 0) {
        setPublication({ status: "incomplete", failed: outcome.failed, reportStored });
        // A stored, verified Technical Report is available now: only a failure of
        // the report itself reads as a report failure. A companion failure is
        // named on its own card and recovered on its own.
        setError(reportUnconfirmed
          ? (outcome.failed.map(item => item.error).join(' ') || 'Document storage is incomplete. Retry storage.')
          : null);
        // A PDF that could not be created is a generation failure, not a storage one.
        const failedDiagnostics = finishDiagnostics(diagnosticsRef, 'failed');
        reportOperation('fail', { ...monitorFailureFor(outcome.failed[0], documentKindFor(outcome.failed[0]?.key), failedDiagnostics?.fit), diagnostics: failedDiagnostics });
      } else {
        setPublication({ status: "incomplete", failed: [{ key: PUBLICATION_DOCUMENT.PROJECT_REPORT, error: 'The Technical Report was not stored.' }] });
        setError('The Technical Report was not stored. Retry storage.');
        reportOperation('fail', { error_code: 'STORAGE_FAILED', diagnostic_summary: 'Technical Report not stored.', document_kind: 'technical_report', diagnostics: finishDiagnostics(diagnosticsRef, 'failed') });
      }
      exportTimingsRef.current?.report();
      cleanup();
    } catch (failure) {
      const message = failure?.message || 'Report preparation failed. Retry storage.';
      setError(message);
      setPublication({ status: 'incomplete', failed: [{ key: PUBLICATION_DOCUMENT.PROJECT_REPORT, error: message }] });
      reportOperation('fail', { error_code: 'EXPORT_FAILED', diagnostic_summary: 'Report preparation failed.', document_kind: 'technical_report', failure_stage: 'generation', diagnostics: finishDiagnostics(diagnosticsRef, 'failed') });
      exportTimingsRef.current?.mark('export_error', message);
      exportTimingsRef.current?.report();
      cleanup();
    }
  }, [exporting, publication.status, activePageCount, projectName, dealerName, clientName, projectReference, versionNumber, versionName, issuedDocument, speakerDesignCompanion, cleanup, startDiagnostics]);

  retryExportRef.current = handleExport;

  // A targeted retry that re-stores only the document that failed — from the
  // SAME saved authority, without regenerating the one that succeeded or
  // re-running the whole export.
  const retryMissing = useCallback(async (documentKey) => {
    if (busyRef.current) return;
    // A document already verified, uploaded and registered is never re-stored:
    // its recovery is already complete.
    if (storedRef.current.has(documentKey)) return;
    const last = lastExportRef.current;
    if (!last) return retryExportRef.current?.();
    if (!activePageCount || !issuedDocument?.issueFingerprint ||
        last.reportIdentity?.projectId !== issuedDocument.projectId ||
        last.reportIdentity?.versionId !== issuedDocument.versionId ||
        last.reportIdentity?.issueFingerprint !== issuedDocument.issueFingerprint) {
      // One message: the failure card states it, beside its single retry.
      const reopen = 'Reopen the matching saved report before retrying storage.';
      setError(reopen);
      setPublication((prev) => ({ ...prev, failed: prev.failed.map((entry) => entry.key === documentKey ? { ...entry, error: reopen } : entry) }));
      return;
    }
    busyRef.current = true;
    setExporting(true);
    operationIdRef.current = last.reportIdentity?.uploadOperationId || operationIdRef.current;
    exportTimingsRef.current = createExportTimings();
    startDiagnostics({ retry: true });
    reportOperation('progress', { stage: 'reconcile', diagnostics: diagnosticsRef.current?.attach() || undefined });
    setPublication((prev) => ({
      ...prev,
      status: "storing",
      failed: prev.failed.filter((entry) => entry.key !== documentKey),
    }));
    setError(null);
    const result = await diag.span('retry_storage', () => retryPublicationDocument({
      key: documentKey,
      reportIdentity: last.reportIdentity,
      reportSnapshot: last.reportSnapshot,
      speakerDesignParams: last.speakerDesignParams,
      onProgress: updateProgress,
    })).catch(error => ({ ok: false, error: error?.message || 'Storage recovery failed. Retry storage.' }));
    if (result.ok) {
      storedRef.current.add(documentKey);
      // The verified recovery is recorded in System Health: the existing complete
      // action resolves the current failure state, while the historical
      // occurrences of the failure are preserved.
      reportOperation('complete', { diagnostics: finishDiagnostics(diagnosticsRef, 'completed') });
      // Re-evaluate the remaining failures: if none remain, the publication is
      // complete; otherwise the incomplete state persists for the other document.
      setPublication((prev) => {
        const remaining = prev.failed.filter((entry) => entry.key !== documentKey);
        const reportStored = storedRef.current.has(PUBLICATION_DOCUMENT.PROJECT_REPORT);
        return remaining.length > 0
          ? { status: "incomplete", failed: remaining, reportStored }
          : { status: "complete", failed: [], reportStored: true };
      });
    } else if (result.pending) {
      // A pending retry outcome is recoverable, not a terminal failure. The
      // monitor stays non-terminal so a later verified retry reconciles to
      // success through the existing complete action.
      setError(null);
      reportOperation('progress', { stage: 'storage_pending', diagnostics: finishDiagnostics(diagnosticsRef, 'pending') });
      setPublication((prev) => ({
        status: "storage_pending",
        reportStored: prev.reportStored === true,
        failed: prev.failed.some((entry) => entry.key === documentKey)
          ? prev.failed.map((entry) => entry.key === documentKey
            ? { key: documentKey, error: result.error }
            : entry)
          : [...prev.failed, { key: documentKey, error: result.error }],
      }));
    } else {
      setError(result.error || 'Report recovery failed. Retry the incomplete document.');
      const retryDiagnostics = finishDiagnostics(diagnosticsRef, 'failed');
      const generation = monitorFailureFor({ stage: result.stage }, documentKindFor(documentKey), retryDiagnostics?.fit);
      reportOperation('fail', {
        ...(generation.failure_stage
          ? generation
          : { error_code: 'EXPORT_RECOVERY_FAILED', diagnostic_summary: result.error || 'Report recovery failed.', document_kind: documentKindFor(documentKey) }),
        diagnostics: retryDiagnostics,
      });
      setPublication((prev) => ({
        status: "incomplete",
        reportStored: prev.reportStored === true,
        failed: prev.failed.some((entry) => entry.key === documentKey)
          ? prev.failed.map((entry) => entry.key === documentKey
            ? { key: documentKey, error: result.error, stage: result.stage || null }
            : entry)
          : [...prev.failed, { key: documentKey, error: result.error, stage: result.stage || null }],
      }));
    }
    exportTimingsRef.current?.report();
    cleanup();
  }, [cleanup, reportOperation, updateProgress, startDiagnostics, activePageCount, issuedDocument]);

  return { exporting, error, progressStore: progressStoreRef.current, handleExport, publication, retryMissing, PUBLICATION_DOCUMENT };
}

export function ReportExportProgress({ store }) {
  const progress = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  return progress?.message || 'Preparing report storage…';
}