import { documentEditingFields } from '@/components/state/documentEditingAuthority';
/**
 * useClientReportPdfExport
 * ------------------------
 * Export lifecycle hook for the Visual Report PDF.
 *
 * The export prints from a top-level window the app owns (see
 * `@/components/report/reportPrintWindow`), opened on the shared report
 * filename. That is what names the saved PDF after the report —
 * "Sound Proof Project Report - [Project] - [Version]" — instead of the host
 * tab the app happens to be running in. When the browser refuses the window
 * (a pop-up blocker), the export falls back to printing in place with the
 * report title applied to the app and host documents.
 *
 * The SVG scales via CSS to fill the drawing region — no JS transform, no
 * html2canvas, no jsPDF, no raster screenshots.
 */

import { useState, useCallback, useRef, useEffect, useSyncExternalStore } from "react";
import { buildProjectReportTitle } from "@/components/report/reportPdfTitle";
import {
  applyPrintDocumentTitle,
  restorePrintDocumentTitle,
} from "@/components/report/printDocumentTitle";
import {
  findReportPrintNode,
  openReportPrintWindow,
  printReportInWindow,
  closeReportPrintWindow,
} from "@/components/report/reportPrintWindow";
import { applyPrintHeaderLogoSizing } from "@/components/report/printHeaderLogoSizing";
import {
  PRINT_NOT_READY_MESSAGE,
  describePrintReadinessFailure,
  preparePrintDocument,
} from "@/components/report/printReadiness";
import {
  snapshotIssuedComposition,
} from "@/components/library/issuedDocument/recordIssuedExport";
import {
  storeProjectReportPublication,
  retryPublicationDocument,
  PUBLICATION_DOCUMENT,
} from "@/components/report/projectReport/storeProjectReportPublication";
import { ensureReportRegistration } from './reportOperationRegistration';
import { reportExportFailure } from './reportExportFailure';
import { base44 } from "@/api/base44Client";

// Version metadata is optional — only present when the project has a saved
// named design version. The filename helper appends it when meaningful.

const PRINT_TIMEOUT_MS = 60000;
/** The report's own root, printed into the app-owned window. */
const PRINT_NODE_SELECTOR = ".client-report-root";
/** Print mode class the Visual Report stylesheet is written against. */
const PRINT_BODY_CLASS = "client-report-printing";
/** The report root paints a light page backdrop on screen; print on white. */
const PRINT_WINDOW_CSS = "@media print {\n    .client-report-root { background: #FFFFFF !important; min-height: 0 !important; }\n  }";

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

function decodeLogo(url) {
  return new Promise((resolve) => {
    if (!url || typeof Image === "undefined") {
      resolve(false);
      return;
    }
    const img = new Image();
    img.onload = () => {
      if (typeof img.decode === "function") {
        img
          .decode()
          .then(() => resolve(true))
          .catch(() => resolve(true));
      } else {
        resolve(true);
      }
    };
    img.onerror = () => resolve(false);
    img.src = url;
  });
}

export function useClientReportPdfExport({
  activePageCount,
  projectName,
  logoUrl,
  versionNumber,
  versionName,
  // Dealer, client name and project reference are optional filename segments:
  // the shared helper omits them when they are unavailable.
  dealerName = null,
  clientName = null,
  projectReference = null,
  // The issued PDF must be stored and registered before the print/download
  // workflow proceeds. A browser download alone is not document creation.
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
  //   idle       — no export has run yet
  //   storing    — capture, upload and record creation are in flight
  //   complete   — both documents are stored
  //   incomplete — one or both documents failed; retry stores only the missing one
  const [publication, setPublication] = useState({
    status: "idle",
    failed: [],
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
  const reportOperation = useCallback((action, payload = {}, operationId = operationIdRef.current) => {
    if (!operationId) return;
    base44.functions.invoke('manageMonitoredOperation', {
      action,
      operation_id: operationId,
      ...payload,
    }).catch(() => {});
  }, []);
  const lastMonitorProgress = useRef({ stage: null, at: 0 });
  const updateProgress = useCallback((progress) => {
    progressStoreRef.current.set(progress);
    if (exportTimingsRef.current) exportTimingsRef.current.mark(progress.stage, progress.message);
    console.info('[ReportExport]', progress.stage, progress.message);
    // Report stage change to the backend watchdog (fire-and-forget).
    const now = Date.now();
    if (progress.stage !== lastMonitorProgress.current.stage || now - lastMonitorProgress.current.at >= 10000) {
      lastMonitorProgress.current = { stage: progress.stage, at: now };
      reportOperation('progress', { stage: progress.stage });
    }
  }, [reportOperation]);
  const printingRef = useRef(false);
  const cleanupTimeoutRef = useRef(null);
  // The last export's store-only flag, held so a targeted retry re-stores without
  // opening a browser print dialogue when the original export was store-only.
  const storeOnlyRef = useRef(false);
  // The app-owned window the report is printed from, when one could be opened.
  const printWindowRef = useRef(null);
  // The export action itself, held stably so a failed Library storage can offer
  // "Retry export and store" against this very export.
  const retryExportRef = useRef(null);
  // The last export's stored parameters, held so a targeted retry can re-store
  // only the document that failed — from the SAME saved authority, without
  // regenerating the one that succeeded or re-running the whole export.
  const lastExportRef = useRef(null);
  const cleanup = useCallback(() => {
    if (printingRef.current) {
      printingRef.current = false;
      setExporting(false);
    }
    if (typeof document !== "undefined") {
      document.body.classList.remove(PRINT_BODY_CLASS);
    }
    restorePrintDocumentTitle();
    if (cleanupTimeoutRef.current) {
      clearTimeout(cleanupTimeoutRef.current);
      cleanupTimeoutRef.current = null;
    }
  }, []);

  useEffect(() => {
    const handler = () => cleanup();
    window.addEventListener("afterprint", handler);
    return () => {
      window.removeEventListener("afterprint", handler);
      if (cleanupTimeoutRef.current) clearTimeout(cleanupTimeoutRef.current);
      closeReportPrintWindow(printWindowRef.current);
      printWindowRef.current = null;
    };
  }, [cleanup]);

  const handleExport = useCallback(async ({ storeOnly = false } = {}) => {
    if (exporting || printingRef.current || publication.status === 'storing') return;
    if (activePageCount === 0) return;

    storeOnlyRef.current = storeOnly;

    const registrationKey = [issuedDocument?.projectId, issuedDocument?.versionId].join('|');
    if (!registrationRef.current || registrationRef.current.key !== registrationKey || registrationRef.current.confirmed) {
      registrationRef.current = { key: registrationKey, operationId: crypto.randomUUID() };
    }
    const operationId = registrationRef.current.operationId;
    operationIdRef.current = operationId;
    lastMonitorProgress.current = { stage: null, at: 0 };
    lastExportRef.current = null;

    const title = buildProjectReportTitle(
      projectName,
      { number: versionNumber, name: versionName },
      { dealerName, clientName, projectReference }
    );

    exportTimingsRef.current = createExportTimings();
    exportTimingsRef.current.mark('start', 'Export started');

    // Open the app-owned print window FIRST, synchronously, while the browser
    // still treats this as a user gesture. The window is opened on the report
    // filename, so the saved PDF is named by the report itself.
    // In store-only mode the browser print dialogue is never opened: the PDF
    // is captured, validated and stored through the issued-document pipeline
    // without invoking window.print().
    if (!storeOnly) {
      printWindowRef.current = openReportPrintWindow(title);
      exportTimingsRef.current.mark(
        printWindowRef.current ? 'print_window_opened' : 'print_window_blocked',
        printWindowRef.current ? 'App-owned print window opened' : 'Print window blocked — in-place fallback',
      );
    }

    printingRef.current = true;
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
      await ensureReportRegistration({ attempt: registrationRef.current,
        invoke: body => base44.functions.invoke('manageMonitoredOperation', { ...body, ...documentEditingFields(issuedDocument.projectId) }),
        projectId: issuedDocument.projectId, versionId: issuedDocument.versionId,
      });
    } else {
      reportOperation('start', { operation_type: 'report_export',
        account_id: issuedDocument?.accountId || null, project_id: issuedDocument?.projectId || null,
        version_id: issuedDocument?.versionId || null, initial_stage: 'readiness' });
    }
    updateProgress({ stage: 'readiness', message: 'Preparing the completed report pages…' });
    const reportSnapshot = issuedDocument?.documentType
      ? snapshotIssuedComposition(issuedDocument.documentType)
      : null;
    const reportIdentity = issuedDocument?.documentType
      ? {
          ...issuedDocument,
          uploadOperationId: operationIdRef.current,
          recordRecoveryVersion: 1,
          filename: title,
          // A storage failure that could not be retried from the held PDF can
          // re-run this export, and says so on the button that does it.
          // A store-only export's retry also stays store-only, so a failed
          // automatic store never opens a browser print dialogue on retry.
          retryExport: () => retryExportRef.current?.({ storeOnly: storeOnlyRef.current }),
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
    setPublication({ status: "storing", failed: [] });

    // Store both documents before opening the print dialog. The shell was opened
    // synchronously above to retain the user's gesture, but a browser download
    // must never get ahead of durable creation and asset registration.
    const publicationPromise = storeProjectReportPublication({
      reportIdentity,
      reportSnapshot,
      speakerDesignParams,
      onProgress: updateProgress,
      projectId: issuedDocument?.projectId || null,
      versionId: issuedDocument?.versionId || null,
    }).catch((error) => ({
      stored: [],
      failed: [{ key: PUBLICATION_DOCUMENT.PROJECT_REPORT, error: error?.message || 'The Technical Report could not be stored.' }],
      complete: false,
    }));

    // Handle the storage outcome — for store-only exports this is awaited; for
    // browser-print exports it runs in parallel so the print dialog opens
    // without waiting for page rasterisation, upload and verification.
    const handleStorageOutcome = (outcome) => {
      exportTimingsRef.current?.mark('storage_result', outcome.complete ? 'complete' : outcome.storagePending ? 'storage_pending' : 'incomplete');
      if (outcome.complete) {
        setPublication({ status: "complete", failed: [] });
        reportOperation('complete', {}, operationId);
      } else if (outcome.storagePending) {
        // A typed pending outcome (upload or record acknowledgement still
        // pending) is recoverable, not a terminal failure. The same receipt is
        // checked on retry — never a second upload or duplicate asset. The
        // monitor stays non-terminal: a later verified retry reconciles to
        // success through the existing complete action.
        setPublication({ status: "storage_pending", failed: outcome.pending });
        setError(null);
        reportOperation('progress', { stage: 'storage_pending' }, operationId);
      } else if (outcome.failed.length > 0) {
        setPublication({ status: "incomplete", failed: outcome.failed });
        setError(outcome.failed.map(item => item.error).join(' ') || 'Document storage is incomplete. Retry storage.');
        const failure = outcome.failed.find(item => item.key === PUBLICATION_DOCUMENT.PROJECT_REPORT)?.failure
          || reportExportFailure(outcome.failed.every(item => item.key === PUBLICATION_DOCUMENT.SPEAKER_DESIGN) ? 'speaker_design' : 'readiness');
        lastExportRef.current.failure = failure;
        reportOperation('fail', failure, operationId);
      } else {
        setPublication({ status: "incomplete", failed: [{ key: PUBLICATION_DOCUMENT.PROJECT_REPORT, error: 'The Technical Report was not stored.' }] });
        setError('The Technical Report was not stored. Retry storage.');
        reportOperation('fail', reportExportFailure('readiness'), operationId);
      }
    };

    // Store-only mode: await storage completion; no browser print dialogue.
    if (storeOnly) {
      const outcome = await publicationPromise;
      handleStorageOutcome(outcome);
      exportTimingsRef.current?.report();
      cleanup();
      return;
    }

    // Non-store-only: handle the storage outcome asynchronously while the
    // browser print proceeds in parallel. The print is never delayed by
    // storage, and a storage failure is reported without aborting the print.
    publicationPromise.then((outcome) => {
      handleStorageOutcome(outcome);
      exportTimingsRef.current?.report();
    });

    try {
      // 1. Wait for fonts
      if (document.fonts && document.fonts.ready) {
        await document.fonts.ready;
      }
      exportTimingsRef.current?.mark('fonts_ready', 'Fonts ready');

      // 2. Wait for logo to decode — abort if the required logo fails to load
      const logoReady = await decodeLogo(logoUrl);
      if (!logoReady) {
        setError("PDF preparation failed because the Sound Proof logo could not be loaded. Please try again.");
        closeReportPrintWindow(printWindowRef.current);
        printWindowRef.current = null;
        cleanup();
        return;
      }

      // 3. Print from the app-owned window. Nothing about the report's layout
      // changes: the same stylesheets and the same print composition are used.
      if (printWindowRef.current) {
        // The window's own document is prepared by the shared readiness
        // authority, and the print dialogue opens only when it reports ready.
        const result = await printReportInWindow(printWindowRef.current, {
          title,
          node: findReportPrintNode(PRINT_NODE_SELECTOR),
          bodyClass: PRINT_BODY_CLASS,
          extraCss: PRINT_WINDOW_CSS,
          // Size the Sound Proof logo to the ADI strapline in the print window's
          // own document, after fonts load, so the logo and strapline are 1:1 in
          // the downloaded PDF. No-op when the composition has no print header.
          prepareComposition: applyPrintHeaderLogoSizing,
          onDone: cleanup,
        });
        if (result.printed) {
          exportTimingsRef.current?.mark('print_dialog', 'Print dialog opened (app-owned window)');
          printWindowRef.current = null;
          return;
        }
        closeReportPrintWindow(printWindowRef.current);
        printWindowRef.current = null;
        if (result.reason !== 'window_unavailable') {
          // The report did not become ready: nothing was printed.
          setError(result.message || PRINT_NOT_READY_MESSAGE);
          cleanup();
          return;
        }
      }

      // 4. Fallback: print in place, with the report title applied to the app
      // document and the host tab alike — prepared by the SAME readiness
      // authority, never after a bare animation-frame delay.
      document.body.classList.add(PRINT_BODY_CLASS);
      applyPrintDocumentTitle(title);

      const readiness = await preparePrintDocument({
        doc: document,
        root: findReportPrintNode(PRINT_NODE_SELECTOR),
      });
      if (!readiness.ready) {
        document.body.classList.remove(PRINT_BODY_CLASS);
        setError(describePrintReadinessFailure(readiness));
        cleanup();
        return;
      }

      // 5. Set timeout fallback (in case afterprint doesn't fire)
      cleanupTimeoutRef.current = setTimeout(() => {
        cleanup();
      }, PRINT_TIMEOUT_MS);

      // 6. Trigger print
      exportTimingsRef.current?.mark('print_dialog', 'Print dialog opened (in-place fallback)');
      window.print();
    } catch (err) {
      setError("PDF preparation failed. Please try again.");
      closeReportPrintWindow(printWindowRef.current);
      printWindowRef.current = null;
      exportTimingsRef.current?.mark('print_error', 'Print preparation failed');
      exportTimingsRef.current?.report();
      cleanup();
    }
    } catch (failure) {
      const message = failure?.message || 'Report preparation failed. Retry storage.';
      setError(message);
      setPublication({ status: 'incomplete', failed: [{ key: PUBLICATION_DOCUMENT.PROJECT_REPORT, error: message }] });
      reportOperation('fail', { error_code: 'EXPORT_FAILED', diagnostic_summary: 'Report preparation failed.' });
      closeReportPrintWindow(printWindowRef.current);
      printWindowRef.current = null;
      exportTimingsRef.current?.mark('export_error', message);
      exportTimingsRef.current?.report();
      cleanup();
    }
  }, [exporting, publication.status, activePageCount, projectName, logoUrl, dealerName, clientName, projectReference, versionNumber, versionName, issuedDocument, speakerDesignCompanion, cleanup]);

  retryExportRef.current = handleExport;

  // A targeted retry that re-stores only the document that failed — from the
  // SAME saved authority, without regenerating the one that succeeded or
  // re-running the whole export.
  const retryMissing = useCallback(async (documentKey) => {
    if (printingRef.current) return;
    const last = lastExportRef.current;
    if (!last) return retryExportRef.current?.({ storeOnly: storeOnlyRef.current });
    printingRef.current = true;
    setExporting(true);
    operationIdRef.current = last.reportIdentity?.uploadOperationId || operationIdRef.current;
    exportTimingsRef.current = createExportTimings();
    const retryRegistration = documentKey === PUBLICATION_DOCUMENT.PROJECT_REPORT && last.failure?.before_upload;
    lastMonitorProgress.current = { stage: null, at: 0 };
    setPublication((prev) => ({
      ...prev,
      status: "storing",
      failed: prev.failed.filter((entry) => entry.key !== documentKey),
    }));
    setError(null);
    let stage = 'reconcile';
    let result;
    try {
      if (retryRegistration) {
        // A capture failure never prepared an upload. Keep that terminal
        // attempt intact and give a new capture its own registered operation.
        last.retryRegistration ??= { operationId: crypto.randomUUID() };
        const { projectId, versionId } = last.reportIdentity;
        progressStoreRef.current.set({ stage: 'registration', message: 'Confirming report storage registration…' });
        await ensureReportRegistration({ attempt: last.retryRegistration,
          invoke: body => base44.functions.invoke('manageMonitoredOperation', { ...body, ...documentEditingFields(projectId) }),
          projectId, versionId,
        });
        operationIdRef.current = last.retryRegistration.operationId;
        last.reportIdentity = { ...last.reportIdentity, uploadOperationId: operationIdRef.current };
        last.retryRegistration = null;
        last.failure = null;
      }
      result = await retryPublicationDocument({
        key: documentKey,
        reportIdentity: last.reportIdentity,
        reportSnapshot: last.reportSnapshot,
        speakerDesignParams: last.speakerDesignParams,
        onProgress: progress => { stage = progress.stage; updateProgress(progress); },
      });
    } catch (error) {
      result = { ok: false, error: error?.message || 'Storage recovery failed. Retry storage.' };
    }
    if (result.ok) {
      if (!publication.failed.some(entry => entry.key !== documentKey)) reportOperation('complete');
      // Re-evaluate the remaining failures: if none remain, the publication is
      // complete; otherwise the incomplete state persists for the other document.
      setPublication((prev) => {
        const remaining = prev.failed.filter((entry) => entry.key !== documentKey);
        return remaining.length > 0
          ? { status: "incomplete", failed: remaining }
          : { status: "complete", failed: [] };
      });
    } else if (result.pending) {
      // A pending retry outcome is recoverable, not a terminal failure. The
      // monitor stays non-terminal so a later verified retry reconciles to
      // success through the existing complete action.
      setError(null);
      reportOperation('progress', { stage: 'storage_pending' });
      setPublication((prev) => ({
        status: "storage_pending",
        failed: prev.failed.some((entry) => entry.key === documentKey)
          ? prev.failed.map((entry) => entry.key === documentKey
            ? { key: documentKey, error: result.error }
            : entry)
          : [...prev.failed, { key: documentKey, error: result.error }],
      }));
    } else {
      setError(result.error || 'Report recovery failed. Retry the incomplete document.');
      // A registration with an unknown outcome retains its ID for reconciliation.
      if (!last.retryRegistration) {
        const failure = result.failure || reportExportFailure(documentKey === PUBLICATION_DOCUMENT.SPEAKER_DESIGN ? 'speaker_design' : stage);
        if (documentKey === PUBLICATION_DOCUMENT.PROJECT_REPORT) last.failure = failure;
        reportOperation('fail', failure);
      }
      setPublication((prev) => ({
        status: "incomplete",
        failed: prev.failed.some((entry) => entry.key === documentKey)
          ? prev.failed.map((entry) => entry.key === documentKey
            ? { key: documentKey, error: result.error }
            : entry)
          : [...prev.failed, { key: documentKey, error: result.error }],
      }));
    }
    exportTimingsRef.current?.report();
    cleanup();
  }, [cleanup, publication.failed, reportOperation, updateProgress]);

  return { exporting, error, progressStore: progressStoreRef.current, handleExport, publication, retryMissing, PUBLICATION_DOCUMENT };
}

export function ReportExportProgress({ store }) {
  const progress = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  return progress?.message || 'Preparing report storage…';
}